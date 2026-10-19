import { test, expect } from "@playwright/test";
import { initialState, applyAction, replay, transformEdit } from "../shared/model.js";

const user = {guest:false, id: "race-user", name: "Race tester", color: "#66dfb1" };
function workspace({ custom = false } = {}) {
  const initial = { ...initialState(), genome: custom ? "custom" : "hg38", chrom: custom ? "sequence" : "chr1",
    start: custom ? 0 : 1024, end: custom ? 120 : 1124,
    sequence: "A".repeat(custom ? 120 : 100), reference: "A".repeat(custom ? 120 : 100),
    source: custom ? "Custom sequence" : "UCSC" };
  initial.view = { ...initial.view, center: initial.start + initial.sequence.length / 2, span: 72, panel: "explore" };
  return { id: "race-workspace", name: "Race fixture", initial, state: replay(initial, []), revision: 0, events: [], members: [user] };
}
function record(work, body) {
  const payload = body.type === "edit" ? transformEdit(body.payload, work.events.slice(body.revision)) : body.payload;
  const event = { ...body, payload, revision: work.revision + 1, time: Date.now(), userId: user.id, userName: user.name, color: user.color };
  work.events.push(event);
  work.state = applyAction(work.state, event);
  work.revision++;
  return event;
}
async function mock(page, work, { events, region } = {}) {
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url()), path = url.pathname;
    let data;
    if (path === "/api/auth/me") data = { user };
    else if (path === "/api/organisms") data = [{ id: "hg38", name: "Human", assembly: "GRCh38" }];
    else if (path === "/api/workspaces") data = [work];
    else if (path.endsWith("/chromosomes")) data = [{ name: "chr1", size: 1000000 }];
    else if (path === "/api/region") return region(route, url);
    else if (path.endsWith("/events")) {
      if (events) return events(route);
      const event = record(work, route.request().postDataJSON());
      data = { workspace: work, event };
    } else if (path.endsWith("/models")) data = [];
    else data = work;
    await route.fulfill({ json: data });
  });
}

test("approaching loaded bounds preloads a buffered reference tile", async ({ page }) => {
  const work = workspace(), requested = [], errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await mock(page, work, { region: async (route, url) => {
    requested.push(Object.fromEntries(url.searchParams));
    const start = Number(url.searchParams.get("start")), end = Number(url.searchParams.get("end"));
    await route.fulfill({ json: { genome: "hg38", chrom: "chr1", start, end, sequence: "C".repeat(end - start),
      source: "UCSC", tracks: [], warnings: [] } });
  } });
  await page.goto("/");
  await expect(page.getByLabel("Pan right")).toBeVisible();
  await expect.poll(() => requested.filter(request => request.tracks === "false").length).toBe(1);
  const request = requested.find(request => request.tracks === "false");
  expect(Number(request.start)).toBe(768);
  expect(Number(request.end)).toBe(1280);
  await page.getByLabel("Pan right").click();
  await expect(page.locator('.stream-note:visible').filter({hasText:"Browsing a streamed reference region."})).toBeVisible();
  expect(errors).toEqual([]);
});

for (const strand of ['+', '-']) test(`camera pan streams neighboring DNA without replacing the project (${strand} strand)`, async ({ page }) => {
  const work=workspace(), requested=[], original=work.state.sequence;
  work.initial.view.strand=strand; work.state.view.strand=strand;
  await mock(page, work, {region:async(route,url)=>{
    const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));
    if(url.searchParams.get('tracks')==='false')requested.push(start);
    await route.fulfill({json:{genome:'hg38',chrom:'chr1',start,end,sequence:'C'.repeat(end-start),source:'UCSC',tracks:[]}});
  }});
  await page.goto('/');
  const canvas=page.locator('.scene canvas');
  await expect(canvas).toBeVisible();
  await expect.poll(()=>requested.length).toBeGreaterThan(0);
  const bounds=await canvas.boundingBox(), initialCenter=work.state.view.center;
  for(let i=0;i<5;i++){
    await page.mouse.move(bounds.x+bounds.width*.72,bounds.y+bounds.height*.6);
    await page.mouse.down({button:'right'});
    await page.mouse.move(bounds.x+bounds.width*.3,bounds.y+bounds.height*.6,{steps:16});
    await page.mouse.up({button:'right'});
    await page.waitForTimeout(160);
  }
  await expect.poll(()=>strand==='+'?work.state.view.center-initialCenter:initialCenter-work.state.view.center).toBeGreaterThan(80);
  await expect.poll(()=>new Set(requested).size).toBeGreaterThan(1);
  expect(Math.abs(work.state.view.camera.target[0])).toBeLessThan(.00001);
  expect(work.state.sequence).toBe(original);
  expect(work.state.start).toBe(1024);
  expect(work.events.some(event=>event.type==='load')).toBe(false);
});

test("orbit remains rotation and custom sequence panning stops at real ends", async ({ page }) => {
  const work=workspace({custom:true}), requests=[];
  await mock(page,work,{region:async route=>{requests.push(route.request().url());await route.fulfill({json:{}});}});
  await page.goto('/');
  const canvas=page.locator('.scene canvas');
  await expect(canvas).toBeVisible();
  await expect(page.getByText(/bp window · Sequence layout/).first()).toBeVisible();
  // Empty scene background owns orbit; dragging directly on bases selects DNA.
  const bounds=await canvas.boundingBox(), y=bounds.y+bounds.height*.8;
  await page.mouse.move(bounds.x+bounds.width*.5,y);
  await page.mouse.down();
  await page.mouse.move(bounds.x+bounds.width*.55,y,{steps:8});
  await page.mouse.up();
  await expect.poll(()=>work.events.filter(event=>event.type==='view').length).toBeGreaterThan(0);
  expect(work.state.view.center).toBe(60);
  for(let i=0;i<3;i++){
    await page.mouse.move(bounds.x+bounds.width*.75,y);
    await page.mouse.down({button:'right'});
    await page.mouse.move(bounds.x+bounds.width*.25,y,{steps:12});
    await page.mouse.up({button:'right'});
  }
  await expect.poll(()=>work.state.view.center).toBe(84);
  expect(requests).toEqual([]);
  expect(work.state.sequence).toBe('A'.repeat(120));
});

test("queued typing stops instead of applying stale coordinates after a collaborator insertion", async ({ page }) => {
  const work = workspace({ custom: true }), requests = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await mock(page, work, { events: async route => {
    const body = route.request().postDataJSON();
    if(body.type==='edit')requests.push(body);
    if (body.type==='edit'&&requests.length === 1) {
      await gate;
      record(work, { id: "remote-insertion", type: "edit", revision: work.revision, payload: { start: 0, end: 0, sequence: "C" } });
    }
    const event = record(work, body);
    await route.fulfill({ json: { workspace: work, event } });
  } });
  await page.goto("/");
  const editor = page.getByRole("textbox", { name: "Edit DNA bases directly" });
  await page.getByRole("button", { name: "Toggle sequence dock" }).click();
  await expect(editor).toHaveValue("A".repeat(120));
  await editor.focus();
  await editor.evaluate(element => element.setSelectionRange(1, 1));
  await editor.pressSequentially("tg", { delay: 15 });
  await expect.poll(() => requests.length).toBe(1);
  release();
  await expect(page.getByText("DNA changed while typing. Your draft is retained for conflict review.", { exact: true })).toBeVisible();
  await expect(page.locator(".inline-editor-heading")).not.toContainText("Saving edits");
  await expect(editor).toHaveValue("ATG" + "A".repeat(119));
  await expect(editor).toHaveAttribute("readonly", "");
  expect(requests).toHaveLength(1);
  expect(work.state.sequence).toBe("CAT" + "A".repeat(119));
});
