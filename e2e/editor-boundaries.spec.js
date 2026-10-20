import { test, expect } from '@playwright/test';
import { initialState, applyAction, replay } from '../shared/model.js';

async function fixture(page, { custom = false, center = 1010 } = {}) {
  const user = {guest:false, id: 'boundary-tester', name: 'Boundary tester', color: '#66dfb1' };
  const sequence = custom ? '' : 'ACGT'.repeat(100);
  const initial = { ...initialState(), genome: custom ? 'custom' : 'hg38', chrom: custom ? 'empty' : 'chr11',
    start: custom ? 0 : 1000, end: custom ? 0 : 1400, sequence, reference: sequence, source: 'SIMULATED' };
  initial.view = { ...initial.view, center: custom ? 0 : center, span: 200, sceneLevel: 'sequence', dockOpen: true, camera: null };
  // An already-created empty custom project must not trigger first-use demo setup.
  const event = { id: 'created-empty', revision: 1, type: 'view', payload: initial.view, userId: user.id, time: 1 };
  const work = { id: 'boundary-fixture', name: 'Boundary fixture', initial, state: replay(initial, [event]), revision: 1, events: [event], members: [user] };
  await page.addInitScript(() => localStorage.setItem('biolens:hints-dismissed', '1'));
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url()), path = url.pathname;
    let data;
    if (path === '/api/auth/me') data = { user };
    else if (path === '/api/organisms') data = [{ id: 'hg38', name: 'Human' }];
    else if (path === '/api/workspaces') data = [work];
    else if (path.endsWith('/chromosomes')) data = [{ name: 'chr11', size: 135086622 }];
    else if (path.endsWith('/models')) data = [];
    else if (path === '/api/region') {
      const start = Number(url.searchParams.get('start')), end = Number(url.searchParams.get('end'));
      data = { genome: 'hg38', chrom: 'chr11', start, end, sequence: 'T'.repeat(Math.max(0, end - start)), tracks: [], source: 'SIMULATED' };
    } else if (path.endsWith('/events')) {
      const body = route.request().postDataJSON();
      const next = { ...body, revision: ++work.revision, time: Date.now(), userId: user.id };
      work.events.push(next); work.state = applyAction(work.state, next); data = { workspace: work, event: next };
    } else data = work;
    await route.fulfill({ json: data });
  });
  await page.goto('/');
  return { work, editor: page.locator('.studio-bottom-dock').getByRole('textbox', { name: 'Edit DNA bases directly' }) };
}

test('empty custom DNA remains editable instead of showing a reference-only preview', async ({ page }) => {
  const f = await fixture(page, { custom: true });
  await expect(f.editor).toBeVisible();
  await expect(f.editor).toHaveValue('');
  await f.editor.fill('ACGT');
  await expect.poll(() => f.work.state.sequence).toBe('ACGT');
  await expect(page.getByRole('region', { name: 'Visible reference preview' })).toBeHidden();
});

test('opened DNA near its edge stays editable when the wider viewport also includes reference flanks', async ({ page }) => {
  const f = await fixture(page, { center: 1010 });
  await expect(f.editor).toBeVisible();
  await expect(f.editor).toHaveValue('ACGT'.repeat(50));
  await expect(page.getByRole('region', { name: 'Visible reference preview' })).toBeHidden();
});

test('centering outside opened reference DNA preserves explicitly labelled readonly working window, never unrelated editing authority', async ({ page }) => {
  const f = await fixture(page, { center: 1500 });
  await expect(page.getByRole('region', { name: 'Visible reference preview' })).toBeVisible();
  await expect(f.editor).toBeVisible();
  await expect(f.editor).toHaveJSProperty('readOnly',true);
  await expect(page.locator('.dock-working-source')).toContainText('hg38 chr11');
  await expect(page.locator('.dock-working-source')).toContainText('Return to opened DNA before editing');
  const before=await f.editor.inputValue();await f.editor.focus();await f.editor.press('KeyT');
  await expect(f.editor).toHaveValue(before);
  expect(f.work.events.filter(event=>event.type==='edit')).toEqual([]);
  expect(f.work.state.sequence).toBe('ACGT'.repeat(100));
});
