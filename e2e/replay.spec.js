import { test, expect } from "@playwright/test";
import { initialState, applyAction, replay, transformEdit } from "../shared/model.js";

const browserErrors = new WeakMap();
test.beforeEach(async ({ page }) => {
  const errors = [];
  browserErrors.set(page, errors);
  page.on("pageerror", error => { errors.push(error.message); console.error("Replay browser error:", error.message); });
});
test.afterEach(async ({ page }) => { expect(browserErrors.get(page)).toEqual([]); });

const user = {guest:false, id: "recorded-user", name: "Recorded scientist", color: "#66dfb1" };
function fixture(events = []) {
  const initial = { ...initialState(), genome: "custom", chrom: "sequence", start: 0,
    end: 120, sequence: "ACGT".repeat(30), reference: "ACGT".repeat(30), source: "Custom sequence" };
  initial.view = { ...initial.view, center: 60, span: 72, panel: "edit" };
  return { id: "replay-fixture", name: "Replay fixture", initial,
    state: replay(initial, events), revision: events.length, events, members: [user] };
}
async function mockWorkspace(page, work, handler) {
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    let data;
    if (path === "/api/auth/me") data = { user };
    else if (path === "/api/organisms") data = [];
    else if (path.endsWith("/chromosomes")) data = [{ name: "chr17", size: 83257441 }];
    else if (path === "/api/workspaces") data = [work];
    else if (path.endsWith("/events")) return handler(route);
    else if (path.endsWith('/computation-policies')) data = { policies: [], runs: [] };
    else if (path.endsWith("/models") || path.endsWith('/alphafold/jobs') || path.endsWith('/alphafold/similarity')) data = [];
    else data = work;
    await route.fulfill({ json: data });
  });
}

test("queued edits retain their originating revision and rebase through our own insertion", async ({ page }) => {
  const work = fixture(), requests = [];
  work.initial.view.dockOpen = true;
  work.state.view.dockOpen = true;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await mockWorkspace(page, work, async (route) => {
    const body = route.request().postDataJSON();
    requests.push(body);
    if (requests.length === 1) await gate;
    const payload = body.type === "edit" ? transformEdit(body.payload, work.events.slice(body.revision)) : body.payload;
    const event = { ...body, payload, revision: work.revision + 1, time: Date.now(), userId: user.id, userName: user.name, color: user.color };
    work.events.push(event); work.state = applyAction(work.state, event); work.revision++;
    await route.fulfill({ json: { workspace: work, event } });
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Advanced range editor", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Advanced range editor", exact: true }).click();
  await expect(page.getByLabel("Replacement DNA")).toBeVisible();
  await page.getByLabel("Edit start").fill("2");
  await page.getByLabel("Replacement DNA").fill("AAA");
  await page.getByRole("button", { name: "Insert", exact: true }).click();
  await expect.poll(() => requests.length).toBe(1);
  await page.getByLabel("Edit start").fill("10");
  await page.getByLabel("Edit end").fill("12");
  await page.getByLabel("Replacement DNA").fill("TT");
  await page.getByRole("button", { name: "Replace", exact: true }).click();
  release();
  await expect.poll(() => requests.length).toBe(2);
  await expect(page.locator(".region-summary")).toContainText("revision 2");
  expect(requests.map((r) => r.revision)).toEqual([0, 0]);
  expect(work.events[1].payload.start).toBe(13);
  expect(work.state.sequence.slice(13, 15)).toBe("TT");
});

test("historical panel, collaborator cursor and training state come from recorded events", async ({ page }) => {
  const event = (type, payload, revision) => ({ id: "e" + revision, type, payload, revision, time: revision * 100,
    userId: user.id, userName: user.name, color: user.color });
  const work = fixture([
    event("selection", { start: 50, end: 51, name: "Recorded range" }, 1),
    event("view", { panel: "training" }, 2),
    event("training", { id: "old-job", status: "failed", baseModel: "Recorded model", error: "Recorded failure" }, 3),
    event("view", { panel: "history" }, 4),
  ]);
  let modelPolls = 0;
  await mockWorkspace(page, work, async (route) => {
    const body = route.request().postDataJSON();
    const e = event(body.type, body.payload, work.revision + 1);
    work.events.push(e); work.state = applyAction(work.state,e);work.revision++;
    await route.fulfill({json:{workspace:work,event:e}});
  });
  await page.route("**/api/workspaces/*/models", async (route) => { modelPolls++;await route.fulfill({json:[]}); });
  await page.goto("/");
  await expect(page.getByLabel("History revision")).toBeVisible();
  await page.getByRole("button", { name: "Toggle sequence dock" }).click();
  // Editor and tracks have distinct presentation owners. Explicitly open the
  // graph whose historical cursor this test inspects, not just the editor.
  await page.getByRole("button", { name: "2D tracks", exact: true }).click();
  await expect(page.getByRole("button", { name: "2D tracks", exact: true })).toHaveAttribute('aria-pressed','true');
  await page.getByLabel("History revision").fill("1");
  await expect(page.locator(".sequence-svg")).toContainText(user.name);
  await expect(page.getByRole("region",{name:"Historical playback"})).toContainText("Recorded edit panel");
  await page.getByLabel("History revision").fill("3");
  await expect(page.getByText("Recorded failure",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Start supervised fine-tuning"})).toBeDisabled();
  const pollsAtReplay = modelPolls;
  await page.waitForTimeout(2100);
  expect(modelPolls).toBe(pollsAtReplay);
});

test("a zoom-out-and-back gesture records both samples before switching panels", async ({ page }) => {
  const work=fixture(), requests=[];
  // Keep this gesture below the real custom-sequence zoom ceiling so that
  // doubling and halving can return to the starting span without clamping.
  work.initial.sequence = work.initial.reference = "ACGT".repeat(60);
  work.initial.end = 240;
  work.state = replay(work.initial, []);
  await mockWorkspace(page,work,async(route)=>{
    const body=route.request().postDataJSON();requests.push(body);
    const event={...body,revision:work.revision+1,time:Date.now(),userId:user.id,userName:user.name,color:user.color};
    work.events.push(event);work.state=applyAction(work.state,event);work.revision++;
    await route.fulfill({json:{workspace:work,event}});
  });
  await page.goto("/");
  await expect(page.getByLabel("Zoom out")).toBeVisible();
  // Dispatch within one gesture window, independent of browser/test CPU load.
  await page.evaluate(()=>{
    document.querySelector('[aria-label="Zoom out"]').click();
    document.querySelector('[aria-label="Zoom in"]').click();
    document.querySelector('nav button[aria-label="Version history"]').click();
  });
  await expect.poll(()=>requests.length).toBe(2);
  expect(requests[0].payload.samples.map(sample=>sample.span)).toEqual([72,144,72]);
  expect(requests[1].payload.panel).toBe("history");
});

test("dense signal and gene summaries retain all original records for inspection",async({page})=>{
  const work=fixture();
  work.initial.view.dockOpen=true;work.state.view.dockOpen=true;
  const tracks=[{id:"signal",kind:"acetylation",type:"wig",label:"Dense signal",features:Array.from({length:2000},(_,index)=>({start:24+index*.036,end:24.036+index*.036,value:index,name:"signal-"+index}))},
    {id:"isoforms",kind:"genes",label:"Gene isoforms",features:Array.from({length:400},(_,index)=>({start:0,end:120,name:"isoform-"+index}))}];
  work.initial.tracks=tracks;work.state.tracks=tracks;
  await mockWorkspace(page,work,async(route)=>{
    const body=route.request().postDataJSON(),event={...body,revision:work.revision+1,time:Date.now(),userId:user.id,userName:user.name,color:user.color};
    work.events.push(event);work.state=applyAction(work.state,event);work.revision++;
    await route.fulfill({json:{workspace:work,event}});
  });
  await page.goto("/");
  await expect(page.locator('.sequence-svg')).toBeVisible();
  await expect.poll(()=>page.locator('.track-feature[data-kind="acetylation"]').count()).toBeLessThanOrEqual(140);
  const geneSummaries=page.locator('.track-feature[data-kind="genes"]');
  await expect.poll(()=>geneSummaries.count()).toBeGreaterThan(0);
  await expect.poll(()=>geneSummaries.count()).toBeLessThanOrEqual(140);
  await expect(geneSummaries.first()).toHaveAttribute('aria-label',/400 observed records/);
  await geneSummaries.first().click();
  await expect(page.locator(".inspection")).toContainText("400 observed records");
  await expect(page.locator(".inspection")).toContainText('isoform-399');
  await page.getByRole("button", { name: "Close inspector" }).click();
  await page.locator('.track-feature[data-kind="acetylation"]').last().hover();
  await expect(page.locator(".molecule-tooltip")).toContainText("Signed absolute extremum");
});

test("2D graph wheel zoom preserves the genomic coordinate under the pointer", async ({ page }) => {
  const work = fixture(), requests = [];
  await mockWorkspace(page, work, async route => {
    const body = route.request().postDataJSON(); requests.push(body);
    const event = { ...body, revision: work.revision + 1, time: Date.now(), userId: user.id, userName: user.name, color: user.color };
    work.events.push(event); work.state = applyAction(work.state, event); work.revision++;
    await route.fulfill({ json: { workspace: work, event } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "2D tracks", exact: true }).click();
  await expect(page.getByRole("button", { name: "2D tracks", exact: true })).toHaveAttribute('aria-pressed','true');
  await expect(page.locator(".sequence-svg")).toBeVisible();
  const before = { center: work.state.view.center, span: work.state.view.span };
  const fraction = .7;
  const result = await page.locator(".sequence-svg").evaluate((svg, fraction) => {
    const rect = svg.getBoundingClientRect();
    const event = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 80,
      clientX: rect.left + rect.width * (144 + 836 * fraction) / 1000, clientY: rect.top + 20 });
    svg.dispatchEvent(event);
    return { prevented: event.defaultPrevented, pageScroll: window.scrollY,
      fraction: (((event.clientX - rect.left) / rect.width) * 1000 - 144) / 836 };
  }, fraction);
  expect(result.prevented).toBe(true);
  expect(result.pageScroll).toBe(0);
  await expect.poll(() => requests.filter(request => request.type === "view").length).toBeGreaterThan(0);
  const after = work.state.view;
  expect(after.span).toBeGreaterThan(before.span);
  const anchor = before.center + (result.fraction - .5) * before.span;
  expect(after.center + (result.fraction - .5) * after.span).toBeCloseTo(anchor, 4);
});
