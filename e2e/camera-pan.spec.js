import { test, expect } from '@playwright/test';
import { initialState, applyAction, replay } from '../shared/model.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER,ACTION_ACK_SHAPE_HEADER} from '../server/workspace-json-publication.js';

async function fixture(page) {
  const user = {guest:false, id: 'camera-tester', name: 'Camera tester', color: '#66dfb1' };
  const gene = { name: 'Camera fixture gene', start: 4800, end: 6200, strand: '+', exons: [{ start: 4800, end: 5100 }, { start: 5800, end: 6200 }] };
  const initial = { ...initialState(), genome: 'custom', chrom: 'camera-fixture', start: 0, end: 12000,
    sequence: 'ACGT'.repeat(3000), reference: 'ACGT'.repeat(3000), source: 'SIMULATED',
    tracks: [{ id: 'fixture-genes', kind: 'genes', features: [gene] }] };
  initial.view = { ...initial.view, center: 6000, span: 4000, sceneLevel: 'sequence', geneView: true, dockOpen: false, camera: null };
  const work = { id: 'camera-fixture', owner:user.id,roles:{[user.id]:'owner'},name: 'Camera fixture', initial, state: replay(initial, []), revision: 0, events: [], members: [user] };
  let pending, release, armed = false;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let data;
    if (path === '/api/auth/me') data = { user };
    else if (path === '/api/organisms') data = [{ id: 'hg38', name: 'Human' }];
    else if (path === '/api/workspaces') data = [work];
    else if (path.endsWith('/chromosomes')) data = [];
    else if (path.endsWith('/models')) data = [];
    else if (path.endsWith('/computation-policies')) data={policies:[],runs:[]};
    else if (/\/alphafold\/(?:jobs|similarity)$/.test(path)) data=[];
    else if (path.endsWith('/events')) {
      const body = route.request().postDataJSON();
      if (armed && body.type === 'view') {
        armed = false;
        pending = body;
        await new Promise(resolve => { release = resolve; });
      }
      const event = { ...body, revision: ++work.revision, time: Date.now(), userId: user.id };
      work.events.push(event); work.state = applyAction(work.state, event);
      data = { workspace: work, event };
    } else data = work;
    const body=JSON.stringify(data),headers=data===work||data?.workspace===work?{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(body)),[ACTION_ACK_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(body))}:{};
    await route.fulfill({body,contentType:'application/json',headers});
  });
  await page.goto('/');
  const modelButton = page.getByRole('button', { name: /^Camera fixture gene/ }).first();
  await expect(modelButton).toBeVisible();
  // The adaptive transcript panel may move outside the viewport and replace
  // its model button with a selector. Measure the existing world-space gene
  // span label, whose projected position follows the camera itself.
  const label=page.getByText(/^Gene span 4,801–6,200 bp/).first();await expect(label).toBeVisible();
  const geneAccessible=async()=>await modelButton.isVisible()||await page.getByRole('combobox',{name:/^Inspect current transcript models/}).filter({has:page.locator('option').filter({hasText:'Camera fixture gene'})}).isVisible();
  // HTTP-only fixture intentionally has no collaboration websocket.
  await expect(page.locator('.save-state')).not.toContainText('Syncing');
  return { work, label, geneAccessible, errors, arm: () => { armed = true; }, pending: () => pending,
    release: () => {
      // Simulate optional evidence arriving with a delayed workspace acknowledgement.
      // Six rows change CameraFraming's content extent without changing the locus.
      for (let i = 0; i < 6; i++) {const event={id:`late-event-${i}`,revision:++work.revision,userId:user.id,time:Date.now(),type: 'track', payload: {
        id: `late-${i}`, kind: 'custom', label: `Late evidence ${i}`, features: [{ start: 5600, end: 5700, name: `Late interval ${i}` }],
      }};work.events.push(event);work.state=applyAction(work.state,event);}
      release();
    } };
}

test('right-held gene pan does not snap on late evidence and stale view acknowledgement', async ({ page }) => {
  const f = await fixture(page), box = await page.locator('.scene canvas').boundingBox();
  const x = box.x + box.width * .68, y = box.y + box.height * .62;
  f.arm();
  await page.mouse.move(x, y); await page.mouse.down({ button: 'right' });
  await page.mouse.move(x + 12, y + 35, { steps: 8 });
  await expect.poll(f.pending).toBeTruthy();
  // Continue moving after the acknowledgement snapshot was captured.
  await page.mouse.move(x + 30, y + 125, { steps: 16 });
  // Vertical-only pan changes the live camera without a genomic x shift.
  // Previously the React camera snapshot stayed at the last diagonal position.
  await page.mouse.move(x + 30, y + 175, { steps: 10 });
  await page.waitForTimeout(200);
  const before = await f.label.boundingBox();
  await expect.poll(f.geneAccessible).toBe(true);
  f.release();
  const positions = [];
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(40);
    positions.push((await f.label.boundingBox()).y);
  }
  expect(Math.max(...positions.map(position => Math.abs(position - before.y))), 'Stationary held pan must retain its live pose when metadata or an older view arrives').toBeLessThan(3);
  const moved = [positions.at(-1)];
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(x + 30 + i * 2, y + 175 + i * 5);
    await page.waitForTimeout(40);
    moved.push((await f.label.boundingBox()).y);
  }
  await page.mouse.up({ button: 'right' });
  expect(moved.at(-1) - moved[0]).toBeGreaterThan(15);
  expect(moved.slice(1).every((position, i) => position >= moved[i] - 1), 'Downward diagonal pan must not jump upward between frames').toBe(true);
  await expect(page.locator('.save-state')).not.toContainText('Syncing');
  expect(f.work.state.view.camera.target.every(Number.isFinite)).toBe(true);
  const savedPosition = await f.label.boundingBox();
  await page.reload();
  await expect(f.label).toBeVisible();
  await expect.poll(f.geneAccessible).toBe(true);
  await expect.poll(async () => Math.abs((await f.label.boundingBox()).y - savedPosition.y), {
    message: 'Releasing the gesture must save its final vertical pose for reload',
  }).toBeLessThan(3);
  expect(f.errors).toEqual([]);
});
