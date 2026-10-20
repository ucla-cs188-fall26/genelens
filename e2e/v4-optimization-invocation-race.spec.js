import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {seedPopulationWorkspace,populationFixtureSequence} from './helpers/population-workspace.js';

async function exportSolution(page){
 const button=page.getByRole('button',{name:'Export solution',exact:true});await expect(button).toBeVisible();
 const [download]=await Promise.all([page.waitForEvent('download'),button.click()]);
 return JSON.parse(await fs.readFile(await download.path(),'utf8'));
}

for(const layout of ['studio','immersive'])test(`${layout}: held real motif dispatch retains verified invocation A after same-DNA locus B and durable recovery`,async({page})=>{
 const work=await seedPopulationWorkspace(page,layout),errors=[],submissions=[];
 const read=async()=>{const response=await page.request.get(`/api/workspaces/${work.id}`);expect(response.ok(),await response.text()).toBeTruthy();return response.json();};
 page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname==='/api/optimize/motif')submissions.push(request.postDataJSON());});
 await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
 await page.getByRole('button',{name:'Optimization studio',exact:true}).click();await page.getByRole('button',{name:'Motif detection',exact:true}).click();
 const input={sequence:populationFixtureSequence,pattern:populationFixtureSequence.slice(0,4)};
 await page.locator('#solver-input').fill(JSON.stringify(input));await expect(page.locator('.save-state')).toContainText('all changes saved');
 const before=await read();
 let release,arrived;const gate=new Promise(resolve=>{release=resolve;}),held=new Promise(resolve=>{arrived=resolve;});
 // Delay the real request before server dispatch, never replace its result.
 await page.route('**/api/optimize/motif',async route=>{arrived(route.request().postDataJSON());await gate;await route.continue();});
 try{
  const responsePending=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname==='/api/optimize/motif');
  await page.getByRole('button',{name:'Run optimization',exact:true}).click();const request=await held;
  expect(request.sequence).toBe(input.sequence);expect(request.pattern).toBe(input.pattern);
  expect(request.computation.invocation).toMatchObject({workspaceId:work.id,workspaceRevision:before.revision,eventCount:before.events.length,headEventId:before.events.at(-1).id,scope:'sequence',context:{genome:'custom',chrom:work.state.chrom,start:0,sequence:populationFixtureSequence}});
  const requestId=request.computation.requestId;expect(requestId).toBeTruthy();
  const current=await read(),bChrom='invocation-race-B',bStart=4000;
  const load=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:current.revision,type:'load',payload:{genome:'custom',chrom:bChrom,start:bStart,sequence:populationFixtureSequence,source:'SIMULATED',tracks:[]}}});
  expect(load.ok(),await load.text()).toBeTruthy();let b=(await load.json()).workspace;
  const view=await page.request.post(`/api/workspaces/${work.id}/events`,{data:{id:crypto.randomUUID(),revision:b.revision,type:'view',payload:{center:bStart+50,span:120,sceneLevel:'sequence',camera:null,dockOpen:true}}});
  expect(view.ok(),await view.text()).toBeTruthy();b=(await view.json()).workspace;
  // Collaboration must acknowledge B in the actual app before releasing A.
  await expect(page.locator('.region-summary strong')).toContainText(bChrom);
  const bView=structuredClone(b.state.view),bAnnotations=structuredClone(b.state.annotations);
  release();const response=await responsePending;expect(response.ok(),await response.text()).toBeTruthy();const actual=await response.json();expect(actual.hits.length).toBeGreaterThan(0);
  await expect.poll(async()=>(await read()).events.filter(event=>event.type==='analysis'&&event.payload.manifest?.id===requestId).length).toBe(1);
  // Newer B context retires A's automatic presentation, not its completed
  // computation or immutable invocation. Reopen A only by deliberate history.
  await expect(page.getByRole('heading',{name:'Original run completed — no result open',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Export solution',exact:true})).toHaveCount(0);
  await expect(page.getByText(/^Field ownership:/)).toContainText(`Source: custom / ${bChrom}`);expect(JSON.parse(await page.locator('#solver-input').inputValue())).toEqual(input);
  await expect(page.locator('.region-summary strong')).toContainText(bChrom);
  const originalHistory=page.locator('details').filter({has:page.locator('summary').filter({hasText:/^Durable computation history/})}).first();await originalHistory.locator('summary').first().click();
  await expect(originalHistory.getByRole('button',{name:'Inspect recorded output',exact:true})).toHaveCount(1);
  const originalRun=originalHistory.locator(':scope > div').filter({hasText:requestId});await expect(originalRun).toHaveCount(1);await originalRun.getByRole('button',{name:'Inspect recorded output',exact:true}).click();
  const exported=await exportSolution(page);expect(exported.input).toEqual(input);expect(exported.manifest.id).toBe(requestId);expect(exported.manifest.inputs).toEqual(input);
  expect(exported.manifest.source).toMatchObject({assembly:'custom',contig:work.state.chrom,start0:0,sequence:populationFixtureSequence});
  const ledgerResponse=await page.request.get(`/api/workspaces/${work.id}/computation-runs/${requestId}`);expect(ledgerResponse.ok(),await ledgerResponse.text()).toBeTruthy();const ledger=await ledgerResponse.json();
  expect(ledger.input).toEqual({kind:'motif',input});expect(ledger.invocation).toMatchObject({...request.computation.invocation,verification:'authoritative-workspace-history'});
  expect(ledger.context).toMatchObject({genome:'custom',chrom:bChrom,start:bStart,sequence:populationFixtureSequence});expect(ledger.dispatchContext).toEqual(ledger.context);
  // A known original source can still expose explicit Focus commands. Do not
  // click them here: merely completing/inspecting A must not navigate B.
  await expect(page.getByRole('button',{name:'Annotate matches (up to 100)',exact:true})).toBeDisabled();
  const after=await read();expect(after.state.chrom).toBe(bChrom);expect(after.state.start).toBe(bStart);expect(after.state.sequence).toBe(populationFixtureSequence);expect(after.state.view).toEqual(bView);expect(after.state.annotations).toEqual(bAnnotations);expect(after.events.filter(event=>['edit','annotation'].includes(event.type))).toEqual([]);
  // Read the actual durable ledger through normal UI after reload. No local cache
  // erasure or manufactured recovery response is needed to prove its source.
  await page.reload();await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await page.getByRole('button',{name:'Optimization studio',exact:true}).click();
  const history=page.locator('details').filter({has:page.locator('summary').filter({hasText:/^Durable computation history/})}).first();await history.locator('summary').first().click();
  await expect(history.getByRole('button',{name:'Inspect recorded output',exact:true})).toHaveCount(1);await history.getByRole('button',{name:'Inspect recorded output',exact:true}).click();
  const recovered=await exportSolution(page);expect(recovered.input).toEqual(input);expect(recovered.manifest.id).toBe(requestId);expect(recovered.manifest.source).toEqual(exported.manifest.source);expect(recovered.manifest.sourceRecovery).toBe('verified-original-invocation');expect(recovered.manifest.invocation).toEqual(ledger.invocation);expect(recovered.manifest.dispatchContext).toEqual(ledger.dispatchContext);
  await expect(page.getByRole('button',{name:'Annotate matches (up to 100)',exact:true})).toBeDisabled();await expect(page.locator('.region-summary strong')).toContainText(bChrom);
  const final=await read();expect(final.state.chrom).toBe(bChrom);expect(final.state.start).toBe(bStart);expect(final.state.sequence).toBe(populationFixtureSequence);expect(final.state.view.center).toBe(bView.center);expect(final.state.view.span).toBe(bView.span);expect(final.state.view.camera).toEqual(bView.camera);expect(final.state.annotations).toEqual(bAnnotations);expect(final.events.filter(event=>event.type==='analysis'&&event.payload.manifest?.id===requestId)).toHaveLength(1);expect(final.events.filter(event=>['edit','annotation'].includes(event.type))).toEqual([]);expect(submissions).toHaveLength(1);expect(submissions[0]).toEqual(request);expect(errors).toEqual([]);
 }finally{release();await page.unroute('**/api/optimize/motif');}
});
