import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {verifyProjectArchive} from '../shared/project-archive.js';

// Actual server motif worker, actual persistence, actual downloads. This proves
// producer/requester attribution, not GPU performance or external model identity.
async function download(page,button){const pending=page.waitForEvent('download');await button.focus();await page.keyboard.press('Enter');return JSON.parse(await fs.readFile(await (await pending).path(),'utf8'));}
for(const mode of ['Studio','Immersive'])test(`${mode}: real motif execution exports server producer and captured browser requester independently`,async({page})=>{
  const {user}=await (await page.request.post('/api/auth/guest',{data:{}})).json(),created=await (await page.request.post('/api/workspaces',{data:{name:'Producer lineage acceptance'}})).json();
  const sequence='GAATTCACGTGAATTCACGT',response=await page.request.post(`/api/workspaces/${created.id}/events`,{data:{id:crypto.randomUUID(),revision:created.revision,type:'load',payload:{genome:'custom',chrom:'lineage-fixture',start:0,sequence,source:'SIMULATED',tracks:[]}}});expect(response.ok(),await response.text()).toBeTruthy();
  const read=async()=>(await page.request.get(`/api/workspaces/${created.id}`)).json(),errors=[],scientific=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST'&&/\/api\/(?:optimize\/|workspaces\/[^/]+\/(?:research\/|train$|generate$|alphafold\/(?:jobs|similarity)$))/.test(new URL(request.url()).pathname))scientific.push({path:new URL(request.url()).pathname,body:request.postDataJSON()});});
  await page.addInitScript(({user,id})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+user,JSON.stringify({workspaceId:id}));},{user:user.id,id:created.id});
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:mode,exact:true}).click();
  if(!await page.getByRole('button',{name:'Close workspace controls',exact:true}).isVisible())await page.getByRole('button',{name:'Workspace controls',exact:true}).first().click();
  // The coherent archive's exporter identity is an independent observation of
  // this already loaded browser bundle, not inferred from the server response.
  const browserArchive=await download(page,page.locator('.sidebar-bottom').getByRole('button',{name:'Export workspace',exact:true}));expect(await verifyProjectArchive(browserArchive)).toBe(true);const requester=browserArchive.archive.sections.application;expect(requester.sourceTreeSha256).toMatch(/^[a-f0-9]{64}$/);
  await page.getByRole('button',{name:'Optimization studio',exact:true}).click();await page.getByRole('button',{name:'Motif detection',exact:true}).click();
  const input={sequence,pattern:'GAATTC'};await page.locator('#solver-input').fill(JSON.stringify(input));
  const resultResponse=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/optimize/motif'&&response.request().method()==='POST');await page.getByRole('button',{name:'Run optimization',exact:true}).click();const resultHttp=await resultResponse;expect(resultHttp.ok(),await resultHttp.text()).toBeTruthy();const result=await resultHttp.json();
  expect(result.executionApplication.sourceTreeSha256).toMatch(/^[a-f0-9]{64}$/);expect(result.executionApplication.name).toBe('BioLens');
  await expect.poll(async()=>(await read()).events.filter(event=>event.type==='analysis').length).toBe(1);
  const event=(await read()).events.find(event=>event.type==='analysis');expect(event.payload.manifest.application).toEqual(result.executionApplication);expect(event.payload.manifest.executionApplication).toEqual(result.executionApplication);expect(event.payload.manifest.requesterApplication).toEqual(requester);expect(event.payload.manifest.inputs).toEqual(input);
  const ledgerResponse=await page.request.get(`/api/workspaces/${created.id}/computation-runs/${event.payload.manifest.id}`);expect(ledgerResponse.ok()).toBeTruthy();const ledger=await ledgerResponse.json();expect(ledger.application).toEqual(result.executionApplication);expect(ledger.output.executionApplication).toEqual(result.executionApplication);
  const exportButton=page.getByRole('button',{name:'Export solution',exact:true});const first=await download(page,exportButton);expect(first.manifest.application).toEqual(result.executionApplication);expect(first.manifest.requesterApplication).toEqual(requester);expect(first.input).toEqual(input);
  await page.locator('#solver-input').fill(JSON.stringify({sequence,pattern:'TTTT'}));
  const afterEdit=await download(page,exportButton);expect(afterEdit.manifest).toEqual(first.manifest);expect(afterEdit.input).toEqual(input);expect(afterEdit.result).toEqual(first.result);expect((await read()).state.sequence).toBe(sequence);
  expect(scientific).toHaveLength(1);expect(scientific[0].body.computation.requestId).toBe(first.manifest.id);expect(errors).toEqual([]);
});
