import { test, expect } from "@playwright/test";
import { initialState, applyAction, replay, transformEdit } from "../shared/model.js";

const browserErrors = new WeakMap();
test.beforeEach(async ({ page }) => {
  const errors = [];
  browserErrors.set(page, errors);
  page.on("pageerror", error => { errors.push(error.message); console.error("Replay browser error:", error.message); });
});
test.afterEach(async ({ page }) => { expect(browserErrors.get(page)).toEqual([]); });

const user = { id: "recorded-user", name: "Recorded scientist", color: "#66dfb1" };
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
    else if (path.endsWith("/models")) data = [];
    else data = work;
    await route.fulfill({ json: data });
  });
}

test("queued edits retain their originating revision and rebase through our own insertion", async ({ page }) => {
  const work = fixture(), requests = [];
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
  await page.getByLabel("History revision").fill("1");
  await expect(page.locator(".sequence-svg")).toContainText(user.name);
  await expect(page.getByRole("region",{name:"Historical playback"})).toContainText("Recorded edit panel");
  await page.getByLabel("History revision").fill("3");
  await expect(page.getByText("Recorded failure",{exact:true})).toBeVisible();
  await expect(page.getByRole("button",{name:"Start supervised fine-tuning"})).toBeDisabled();
  await page.waitForTimeout(2100);
  expect(modelPolls).toBe(0);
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
    [...document.querySelectorAll("nav button")].find(button=>button.textContent.includes("Version history")).click();
  });
  await expect.poll(()=>requests.length).toBe(2);
  expect(requests[0].payload.samples).toHaveLength(2);
  expect(requests[0].payload.samples.map(sample=>sample.span)).toEqual([144,72]);
  expect(requests[1].payload.panel).toBe("history");
});

test("dense signal tracks aggregate with source details and gene overflow remains inspectable",async({page})=>{
  const work=fixture();
  const tracks=[{id:"signal",kind:"acetylation",type:"wig",label:"Dense signal",features:Array.from({length:2000},(_,index)=>({start:24+index*.036,end:24.036+index*.036,value:index,name:"signal-"+index}))},
    {id:"isoforms",kind:"genes",label:"Gene isoforms",features:Array.from({length:400},(_,index)=>({start:0,end:120,name:"isoform-"+index}))}];
  work.initial.tracks=tracks;work.state.tracks=tracks;
  await mockWorkspace(page,work,async(route)=>{
    const body=route.request().postDataJSON(),event={...body,revision:work.revision+1,time:Date.now(),userId:user.id,userName:user.name,color:user.color};
    work.events.push(event);work.state=applyAction(work.state,event);work.revision++;
    await route.fulfill({json:{workspace:work,event}});
  });
  await page.goto("/");
  await expect.poll(()=>page.locator('.track-feature[data-kind="acetylation"]').count()).toBeLessThanOrEqual(140);
  await expect(page.locator('.track-feature[data-kind="genes"]')).toHaveCount(300);
  await page.getByRole("button",{name:"Inspect 100 additional genes features"}).click();
  await expect(page.locator(".inspection")).toContainText("100 additional Gene isoforms features");
  await page.locator('.track-feature[data-kind="acetylation"]').last().hover();
  await expect(page.locator(".molecule-tooltip")).toContainText("Maximum signal");
});
