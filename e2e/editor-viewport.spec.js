import { test, expect } from '@playwright/test';
import { initialState, applyAction, replay, reverseComplement } from '../shared/model.js';

async function fixture(page, strand = '+') {
  const user = {guest:false, id: 'editor-camera-tester', name: 'Editor tester', color: '#66dfb1' };
  const sequence = Array.from({ length: 3000 }, (_, i) => 'ACGT'[Math.floor(i / 37) % 4]).join('');
  const initial = { ...initialState(), genome: 'custom', chrom: 'editor-camera', start: 1000, end: 4000,
    sequence, reference: sequence, source: 'SIMULATED' };
  initial.view = { ...initial.view, center: 2000, span: 200, sceneLevel: 'sequence', dockOpen: true,
    rotation: .63, strand, camera: { position: [8, 5, 40], target: [0, 0, 0] } };
  const work = { id: 'editor-camera', name: 'Editor camera fixture', initial, state: replay(initial, []), revision: 0, events: [], members: [user] };
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem('biolens:hints-dismissed', '1'));
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let data;
    if (path === '/api/auth/me') data = { user };
    else if (path === '/api/organisms') data = [{ id: 'hg38', name: 'Human' }];
    else if (path === '/api/workspaces') data = [work];
    else if (path.endsWith('/chromosomes') || path.endsWith('/models')) data = [];
    else if (path.endsWith('/events')) {
      const body = route.request().postDataJSON();
      const event = { ...body, revision: ++work.revision, time: Date.now(), userId: user.id };
      work.events.push(event); work.state = applyAction(work.state, event);
      data = { workspace: work, event };
    } else data = work;
    await route.fulfill({ json: data });
  });
  await page.goto('/');
  const dock = page.locator('.studio-bottom-dock');
  const editor = dock.getByRole('textbox', { name: 'Edit DNA bases directly' });
  await expect(editor).toBeVisible();
  return { work, sequence, editor, dock, errors };
}

test('sequence dock follows genomic pan while camera is oblique without taking focus', async ({ page }) => {
  const f = await fixture(page);
  await expect(f.editor).toHaveValue(f.sequence.slice(900, 1100));
  const pan = page.getByRole('button', { name: 'Pan right', exact: true });
  await pan.click();
  await expect(f.editor).toHaveValue(f.sequence.slice(960, 1160));
  await expect(f.editor).not.toBeFocused();
  for (let i = 0; i < 4; i++) await pan.click();
  await expect(f.editor).toHaveValue(f.sequence.slice(1200, 1400));
  await expect(f.dock.locator('.inline-editor-heading')).toContainText('2,201–2,400');
  await expect.poll(() => f.work.state.view.center).toBe(2300);
  expect(f.work.state.view.rotation).toBe(.63);
  expect(f.errors).toEqual([]);
});

test('reverse dock labels the canonical viewed interval and head-on reset preserves locus and strand', async ({ page }) => {
  const f = await fixture(page, '-');
  await expect(f.editor).toHaveValue(reverseComplement(f.sequence.slice(900, 1100)));
  await expect(f.dock.locator('.inline-editor-heading')).toContainText('1,901–2,100');
  await page.getByRole('button', { name: 'Pan right', exact: true }).click();
  await expect(f.editor).toHaveValue(reverseComplement(f.sequence.slice(960, 1160)));
  await expect(f.dock.locator('.inline-editor-heading')).toContainText('1,961–2,160');
  await page.locator('.viewer-tools').getByRole('button', { name: 'Reset to head-on view', exact: true }).click();
  await expect.poll(() => f.work.state.view.rotation).toBe(0);
  expect(f.work.state.view.center).toBe(2060);
  expect(f.work.state.view.span).toBe(200);
  expect(f.work.state.view.strand).toBe('-');
  expect(f.work.events.some(event => event.type === 'view' && event.payload.camera === null && event.payload.rotation === 0)).toBe(true);
  await expect(f.editor).toHaveValue(reverseComplement(f.sequence.slice(960, 1160)));
  expect(f.errors).toEqual([]);
});

test('typing keeps the active viewport slice and caret while edits save', async ({ page }) => {
  const f = await fixture(page);
  const original = f.sequence.slice(900, 1100);
  await expect(f.editor).toHaveValue(original);
  await f.editor.focus();
  await f.editor.evaluate(element => element.setSelectionRange(10, 12));
  await f.editor.pressSequentially('TG');
  const expected = original.slice(0, 10) + 'TG' + original.slice(12);
  await expect(f.editor).toHaveValue(expected);
  await expect.poll(() => f.work.state.sequence.slice(900, 1100)).toBe(expected);
  await expect(f.editor).toBeFocused();
  expect(await f.editor.evaluate(element => [element.selectionStart, element.selectionEnd])).toEqual([12, 12]);
  expect(f.errors).toEqual([]);
});
