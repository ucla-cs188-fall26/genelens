import { test, expect } from '@playwright/test';

test('annotation manager rename, visibility, resolution, deletion and restoration survive reload', async ({ page }) => {
  await page.request.post('/api/auth/guest', { data: {} });
  const created = await page.request.post('/api/workspaces', { data: { name: 'Annotation lifecycle verification' } });
  expect(created.ok()).toBeTruthy();
  let workspace = await created.json();
  async function event(type, payload) {
    const response = await page.request.post(`/api/workspaces/${workspace.id}/events`, {
      data: { id: crypto.randomUUID(), revision: workspace.revision, type, payload },
    });
    expect(response.ok(), await response.text()).toBeTruthy();
    workspace = (await response.json()).workspace;
  }
  await event('load', { genome: 'custom', chrom: 'lifecycle', start: 0, sequence: 'ACGT'.repeat(24), source: 'SIMULATED', tracks: [] });
  await event('annotation', { kind: 'highlight', label: 'Lifecycle highlight', start: 20, end: 30, color: '#66dfb1' });
  const id = workspace.state.annotations[0].id;
  const read = async () => (await (await page.request.get(`/api/workspaces/${workspace.id}`)).json()).state;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  async function openManager() {
    await page.locator('.studio-menu > summary').filter({ hasText: /^Annotate$/ }).click();
    await page.getByRole('button', { name: 'Search and manage annotations', exact: true }).click();
  }
  await openManager();
  const manager = page.getByRole('region', { name: 'Project annotations', exact: true });
  const row = manager.locator('article').filter({ has: page.getByLabel(`Rename annotation ${id}`, { exact: true }) });
  await row.getByLabel(`Rename annotation ${id}`, { exact: true }).fill('Reviewed highlight');
  await manager.getByLabel('Search annotations', { exact: true }).click();
  await expect.poll(async () => (await read()).annotations[0].label).toBe('Reviewed highlight');
  for (const [button, field, value] of [['Hide', 'hidden', true], ['Show', 'hidden', false], ['Resolve', 'status', 'resolved'], ['Reopen', 'status', 'open']]) {
    await row.getByRole('button', { name: button, exact: true }).click();
    await expect.poll(async () => (await read()).annotations[0][field]).toBe(value);
  }
  await row.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect.poll(async () => (await read()).annotations.length).toBe(0);
  await expect(row).toBeHidden();
  await manager.getByRole('checkbox', { name: 'Include deleted targets and notes' }).check();
  await row.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect.poll(async () => (await read()).annotations.map(annotation => annotation.id)).toEqual([id]);
  await page.reload();
  await openManager();
  await expect(row.getByLabel(`Rename annotation ${id}`, { exact: true })).toHaveValue('Reviewed highlight');
  const restored = (await read()).annotations[0];
  expect([restored.start, restored.end]).toEqual([20, 30]);
  expect(errors).toEqual([]);
});
