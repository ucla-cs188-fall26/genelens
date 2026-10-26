import { test, expect } from '@playwright/test';
import { initialState, applyAction } from '../shared/model.js';

async function continuityFixture(page, { onSearch, searchResults } = {}) {
  const user = {guest:false, id: 'continuity-user', name: 'Continuity tester' };
  let state = applyAction(initialState(), { type: 'load', id: 'baseline', payload: { genome: 'hg38', chrom: 'chr1', start: 1000, sequence: 'ACGT'.repeat(30), source: 'UCSC', tracks: [] } });
  state = applyAction(state, { type: 'edit', id: 'intentional-edit', payload: { start: 4, end: 5, sequence: 'NNR' } });
  state = applyAction(state, { type: 'annotation', id: 'important-note', payload: { start: 2, end: 8, label: 'Preserve edited locus' } });
  state.view = { ...state.view, sceneLevel: 'sequence', dockOpen: true, center: 1060, span: 122 };
  const expected = structuredClone(state);
  const work = { id: 'continuity-fixture', name: 'Edited locus A', owner: user.id, initial: state, state, revision: 0, events: [], members: [user] };
  const second = structuredClone(work);
  second.id = 'second-workspace'; second.name = 'Second deliberate workspace'; second.state.name = second.name;
  const works = [work, second];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url()), path = url.pathname;
    let data;
    if (path === '/api/auth/me') data = { user };
    else if (path === '/api/organisms') data = [{ id: 'hg38', name: 'Human' }];
    else if (path === '/api/workspaces' && route.request().method() === 'POST') {
      const initial = initialState();
      data = { ...work, id: `import-${works.length}`, name: route.request().postDataJSON().name, initial, state: initial, revision: 0, events: [] };
      works.push(data);
    }
    else if (path === '/api/workspaces') data = works;
    else if (path.endsWith('/chromosomes')) data = [{ name: 'chr1', size: 248956422 }, { name: 'chr2', size: 242193529 }];
    else if (path.endsWith('/chromosome-overview')) data = { genome: 'hg38', chrom: url.searchParams.get('chrom'), genes: [], bins: [] };
    else if (path.endsWith('/search')) {
      const query = url.searchParams.get('q');
      if (onSearch) await onSearch(query);
      data = searchResults || (query === 'locusB' ? [{ name: 'Locus B', chrom: 'chr2', start: 2000, end: 2120 }] : [{ name: 'Locus A', chrom: 'chr1', start: 1000, end: 1120 }]);
    } else if (path === '/api/region') {
      const start = Number(url.searchParams.get('start')), end = Number(url.searchParams.get('end'));
      data = { genome: 'hg38', chrom: url.searchParams.get('chrom'), start, end, sequence: 'C'.repeat(end - start), source: 'UCSC', tracks: [], warnings: [] };
    } else if (path.endsWith('/events')) {
      const target = works.find(item => path.includes(`/workspaces/${item.id}/`)) || work;
      const body = route.request().postDataJSON(), event = { ...body, revision: ++target.revision, time: Date.now(), userId: user.id };
      target.events.push(event); target.state = applyAction(target.state, event); data = { workspace: target, event };
    } else if (path.endsWith('/models') || path.endsWith('/tracks') || path.endsWith('/alphafold/jobs') || path.endsWith('/alphafold/similarity')) data = [];
    else data = works.find(item => path === `/api/workspaces/${item.id}`) || work;
    await route.fulfill({ json: data });
  });
  await page.goto('/');
  await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready', 'true');
  return { work, works, second, expected, errors, user };
}

for (const layout of ['studio','immersive']) test(`${layout} ambiguous suggestions expose provider and track before explicit choice`, async ({ page }) => {
  await page.addInitScript(layout=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:continuity-user',JSON.stringify({layout,arrangements:{studio:{},immersive:{}}}));},layout);
  const {work,errors}=await continuityFixture(page,{searchResults:[
    {name:'SAME_GENE',chrom:'chr2',start:2000,end:2120,source:'UCSC',track:'ncbiRefSeqCurated'},
    {name:'SAME_GENE',chrom:'chr2',start:2000,end:2120,source:'UCSC',track:'knownGene'},
  ]});
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout);
  const before=structuredClone(work.state.view);
  await page.getByRole('combobox',{name:'Search genome',exact:true}).fill('SAME_GENE');
  const options=page.getByRole('option');await expect(options).toHaveCount(2);
  await expect(options.nth(0)).toContainText('Source: UCSC · ncbiRefSeqCurated');
  await expect(options.nth(1)).toContainText('Source: UCSC · knownGene');
  expect(work.events.filter(event=>event.type==='browse')).toEqual([]);expect(work.state.view).toEqual(before);
  await options.filter({hasText:'Source: UCSC · knownGene'}).click();
  await expect.poll(()=>work.state.browseLocation?.chrom).toBe('chr2');
  expect(work.events.filter(event=>event.type==='browse')).toHaveLength(1);expect(errors).toEqual([]);
});

test('edited and annotated construct survives browsing another chromosome and returning', async ({ page }) => {
  const { work, expected, errors } = await continuityFixture(page);
  const editor=page.getByRole('textbox', { name: 'Edit DNA bases directly', exact: true });
  await expect(editor).toBeVisible();const originalEditor=await editor.elementHandle(),originalValue=await editor.inputValue();
  async function browse(query, name) {
    await page.getByRole('combobox', { name: 'Search genome', exact: true }).fill(query);
    await page.getByRole('option').filter({ hasText: name }).click();
    await expect(page.locator('.save-state')).not.toContainText('Syncing');
  }
  await browse('locusB', 'Locus B');
  await expect.poll(() => work.state.browseLocation?.chrom).toBe('chr2');
  expect(work.state.sequence).toBe(expected.sequence);
  expect(work.state.annotations).toEqual(expected.annotations);
  await expect(editor).toBeVisible();await expect(editor).toHaveAttribute('readonly','');await expect(editor).not.toBeEditable();await expect(editor).toHaveValue(originalValue);expect(await editor.evaluate((node,original)=>node===original,originalEditor)).toBe(true);
  await browse('locusA', 'Locus A');
  await expect.poll(() => work.state.browseLocation?.chrom).toBe('chr1');
  expect(work.state.sequence).toBe(expected.sequence);
  expect(work.state.reference).toBe(expected.reference);
  expect(work.state.sequenceRevision).toEqual(expected.sequenceRevision);
  expect(work.state.annotations).toEqual(expected.annotations);
  expect(work.events.filter(event => ['load', 'edit'].includes(event.type))).toEqual([]);
  expect(work.events.filter(event => event.type === 'browse')).toHaveLength(2);
  await expect(editor).toBeVisible();await expect(editor).toBeEditable();expect(await editor.evaluate((node,original)=>node===original,originalEditor)).toBe(true);
  expect(errors).toEqual([]);
});

test('out-of-order suggestions retain newest query and do not navigate until chosen', async ({ page }) => {
  let release, firstRequested = false;
  const delayed = new Promise(resolve => { release = resolve; });
  const { work, errors } = await continuityFixture(page, { onSearch: async query => { if (query === 'locusA') { firstRequested = true; await delayed; } } });
  const input = page.getByRole('combobox', { name: 'Search genome', exact: true });
  await input.fill('locusA');
  await expect.poll(() => firstRequested).toBe(true);
  await input.fill('locusB');
  await expect(page.getByRole('option').filter({ hasText: 'Locus B' })).toBeVisible();
  const arrived = page.waitForResponse(response => response.url().includes('/search?q=locusA'));
  release(); await arrived;
  await expect(page.getByRole('option').filter({ hasText: 'Locus A' })).toHaveCount(0);
  expect(work.events.filter(event => ['browse', 'load'].includes(event.type))).toHaveLength(0);
  await page.getByRole('option').filter({ hasText: 'Locus B' }).click();
  await expect.poll(() => work.state.browseLocation?.chrom).toBe('chr2');
  expect(work.events.filter(event => event.type === 'browse')).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('reload resumes the deliberately selected workspace and its browsing location', async ({ page }) => {
  const { second, work, user, errors } = await continuityFixture(page);
  if (!await page.getByRole('combobox', { name: 'Select workspace', exact: true }).isVisible()) await page.getByRole('button', { name: 'Toggle navigation', exact: true }).click();
  await page.getByRole('combobox', { name: 'Select workspace', exact: true }).selectOption(second.id);
  await page.getByRole('combobox', { name: 'Search genome', exact: true }).fill('locusB');
  await page.getByRole('option').filter({ hasText: 'Locus B' }).click();
  await expect.poll(() => second.state.browseLocation?.chrom).toBe('chr2');
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) || '{}').workspaceId, `biolens:resume:${user.id}`)).toBe(second.id);
  await page.reload();
  await expect(page.getByLabel('Select workspace', { exact: true })).toHaveValue(second.id);
  await expect(page.locator('.region-summary')).toContainText('chr2');
  expect(work.state.browseLocation).toBeNull();
  expect(second.state.sequence).toBe(work.state.sequence);
  expect(errors).toEqual([]);
});

test('multi-record FASTA staging preserves ambiguity and creates separate constructs without replacing original', async ({ page }) => {
  const { work, works, expected, errors } = await continuityFixture(page);
  await page.locator('.studio-menu > summary').filter({ hasText: /^File$/ }).click();
  await page.getByRole('button', { name: 'New DNA workspace', exact: true }).click();
  const fasta = '>first_record\nACGNR\n>second_record\nTTNRA';
  await page.getByRole('textbox', { name: 'New DNA sequence', exact: true }).fill(fasta);
  await expect(page.getByRole('textbox', { name: 'New DNA sequence', exact: true })).toHaveValue(fasta);
  await expect(page.getByRole('status').filter({ hasText: '2 separate record(s)' })).toBeVisible();
  expect(works).toHaveLength(2);
  await page.getByRole('button', { name: 'Create 2 workspaces', exact: true }).click();
  await expect.poll(() => works.length).toBe(4);
  await expect.poll(() => works[3].state.sequence).toBe('TTNRA');
  expect(works[2].state.sequence).toBe('ACGNR');
  expect(works.slice(2).map(item => item.name)).toEqual(['first_record', 'second_record']);
  expect(work.state.sequence).toBe(expected.sequence);
  expect(work.state.annotations).toEqual(expected.annotations);
  expect(work.events.filter(event => event.type === 'load')).toHaveLength(0);
  expect(errors).toEqual([]);
});
