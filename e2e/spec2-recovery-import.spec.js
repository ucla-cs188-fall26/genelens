import { test, expect } from "@playwright/test";

async function openSynthetic(page) {
  await page.request.post("/api/auth/guest", { data: {} });
  let work = await (await page.request.post("/api/workspaces", { data: { name: "Synthetic recovery and import" } })).json();
  for (const [type, payload] of [["load", { genome: "custom", chrom: "synthetic", start: 0, sequence: "AACCGGTT", source: "SIMULATED", tracks: [] }], ["view", { center: 4, span: 36, dockOpen: false, sceneLevel: "sequence" }]]) {
    const result = await page.request.post(`/api/workspaces/${work.id}/events`, { data: { id: crypto.randomUUID(), revision: work.revision, type, payload } });
    expect(result.ok()).toBeTruthy(); work = (await result.json()).workspace;
  }
  await page.addInitScript(() => localStorage.setItem("biolens:hints-dismissed", "1"));
  await page.goto("/"); await expect(page.locator(".save-state")).toContainText("all changes saved");
  return { id: work.id, read: async () => (await page.request.get(`/api/workspaces/${work.id}`)).json() };
}
async function openEditor(page) {
  await page.locator(".studio-menu > summary").filter({ hasText: /^Edit$/ }).click();
  await page.getByRole("button", { name: "Edit DNA directly", exact: true }).click();
  return page.getByRole("textbox", { name: "Edit DNA bases directly" });
}

test("failed save retains native draft and replays the exact operation once after reconnect", async ({ page }) => {
  const fixture = await openSynthetic(page), editor = await openEditor(page);
  await page.route("**/api/workspaces/*/events", route => {
    if (route.request().postDataJSON()?.type === "edit") return route.abort("internetdisconnected");
    return route.continue();
  });
  await editor.fill("TAACCGGTT");
  await expect(editor).toHaveValue("TAACCGGTT");
  await expect(page.getByRole("button", { name: "Retry sync", exact: true })).toBeVisible();
  expect((await fixture.read()).state.sequence).toBe("AACCGGTT");
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("biolens.recovery.v1:")).length)).toBe(1);
  await page.unroute("**/api/workspaces/*/events");
  await page.evaluate(() => { window.dispatchEvent(new Event("online")); window.dispatchEvent(new Event("online")); });
  await expect.poll(async () => (await fixture.read()).state.sequence).toBe("TAACCGGTT");
  expect((await fixture.read()).events.filter(event => event.type === "edit")).toHaveLength(1);
  await expect(page.getByRole("button", { name: "Retry sync", exact: true })).toBeHidden();
  await expect(page.locator(".save-state")).toContainText("all changes saved");
  await page.reload();
  await expect(await openEditor(page)).toHaveValue("TAACCGGTT");
});

test("worker parses import preview and preserves exact BED coordinates in a spatial layer", async ({ page },testInfo) => {
  const fixture = await openSynthetic(page);
  await page.locator(".studio-menu > summary").filter({ hasText: /^File$/ }).click();
  await page.getByRole("button", { name: "Import sequence, tracks or project", exact: true }).click();
  await page.getByLabel("Import format").selectOption("bed");
  await page.getByLabel("Import content").fill("synthetic\t1\t4\tSynthetic interval\t0\t+\n");
  await page.getByRole("button", { name: "Preview import", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Import into BioLens" })).toContainText("1 intervals");
  await page.getByRole("button", { name: "Import previewed data", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Import into BioLens" })).toBeHidden();
  const imported = (await fixture.read()).state.tracks.find(track => track.source === "User import");
  expect(imported.features[0]).toMatchObject({ start: 1, end: 4, name: "Synthetic interval" });
  expect(imported.features[0].anchor).toMatchObject({ assembly: "custom", contig: "synthetic", start0: 1, end0: 4 });
  await expect(page.locator(".studio-bottom-dock")).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath("spec2-imported-interval.png") });
});

test("named versions survive a previewed non-destructive restore", async ({ page }) => {
  const fixture = await openSynthetic(page);
  await page.getByRole("button", { name: "Version history", exact: true }).click();
  await page.getByLabel("Version bookmark name").fill("Before edit");
  await page.getByRole("button", { name: "Save named version", exact: true }).click();
  await expect.poll(async () => (await fixture.read()).state.versionBookmarks?.length).toBe(1);
  await page.getByRole("button", { name: "Genome browser", exact: true }).click();
  const editor = await openEditor(page);
  await editor.fill("TACCGGTT");
  await expect.poll(async () => (await fixture.read()).state.sequence).toBe("TACCGGTT");
  await page.getByRole("button", { name: "Version history", exact: true }).click();
  await page.getByRole("button", { name: /^Before edit · r/ }).click();
  await page.getByRole("button", { name: "Restore this version", exact: true }).click();
  const preview = page.getByRole("dialog", { name: "Preview version restoration" });
  await expect(preview).toContainText("Working DNA will change");
  expect((await fixture.read()).state.sequence).toBe("TACCGGTT");
  await page.getByRole("button", { name: "Confirm restoration", exact: true }).click();
  await expect.poll(async () => (await fixture.read()).state.sequence).toBe("AACCGGTT");
  const restored = await fixture.read();
  expect(restored.state.versionBookmarks).toHaveLength(1);
  expect(restored.events.some(event => event.type === "edit")).toBe(true);
  expect(restored.events.at(-1).type).toBe("restore");
});
