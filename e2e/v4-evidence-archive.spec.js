import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {verifyProjectArchive} from '../shared/project-archive.js';

// Explicit synthetic coverage states, not assertions about a live assay or
// remote provider. Authentication, rendering, export and import are real.
const sequence='ACGT'.repeat(24);
const tracks=[
  {id:'zero-observed',label:'Observed numeric zero',kind:'signal',type:'bigWig',source:'User import',status:'ready',units:'counts',sample:'Synthetic zero sample',completeness:{complete:true,returned:1},features:[{id:'zero',name:'Explicit zero observation',start:8,end:16,value:0}]},
  {id:'failed-source',label:'Failed missing source',kind:'signal',type:'bigWig',source:'User import',status:'failed',error:'Synthetic source unavailable',missingIntervals:[{start:0,end:96}],completeness:{complete:false,returned:0},features:[]},
  {id:'partial-source',label:'Truncated partial source',kind:'signal',type:'bigWig',source:'User import',status:'partial',truncated:true,missingIntervals:[{start:48,end:96}],viewportCoverage:{partial:true},completeness:{complete:false,returned:1,countsAreLowerBounds:true,limitation:'Synthetic record limit reached'},features:[{id:'partial',start:20,end:28,value:3}]},
  {id:'unknown-source',label:'Unspecified coverage source',kind:'signal',type:'bigWig',source:'User import',features:[]},
];
async function controls(page){if(!await page.getByRole('button',{name:'Close workspace controls',exact:true}).isVisible())await page.getByRole('button',{name:'Workspace controls',exact:true}).first().click();}
async function coverage(page){
  await controls(page);
  const summary=page.locator('summary').filter({hasText:/^Evidence sources and coverage/});
  if(!await summary.evaluate(node=>node.parentElement.open))await summary.click();
  const details=summary.locator('..');
  for(const [label,status] of [['Observed numeric zero','ready'],['Failed missing source','failed'],['Truncated partial source','partial'],['Unspecified coverage source','unknown']]){
    const row=details.locator('summary').filter({hasText:new RegExp('^'+label)});await expect(row).toBeVisible();await expect(row).toContainText(status);
    if(status==='unknown')await expect(row).not.toContainText(/ready|complete|empty/);
  }
  const failed=details.locator('summary').filter({hasText:/^Failed missing source/});if(!await failed.evaluate(node=>node.parentElement.open))await failed.click();await expect(failed.locator('..').getByRole('status')).toContainText('Synthetic source unavailable');
  const partial=details.locator('summary').filter({hasText:/^Truncated partial source/});if(!await partial.evaluate(node=>node.parentElement.open))await partial.click();await expect(partial.locator('..').getByRole('status')).toContainText('Synthetic record limit reached');
}
for(const mode of ['Studio','Immersive'])test(`${mode}: evidence distinctions survive coherent UI export and inert UI project import`,async({page})=>{
  const {user}=await (await page.request.post('/api/auth/guest',{data:{}})).json();
  const created=await (await page.request.post('/api/workspaces',{data:{name:`Evidence archive ${mode}`}})).json();
  const read=async id=>(await page.request.get(`/api/workspaces/${id}`)).json();
  const loaded=await page.request.post(`/api/workspaces/${created.id}/events`,{data:{id:crypto.randomUUID(),revision:created.revision,type:'load',payload:{genome:'custom',chrom:'coverage-fixture',start:0,sequence,source:'SIMULATED',tracks}}});expect(loaded.ok(),await loaded.text()).toBeTruthy();
  const original=await read(created.id),errors=[],scientific=[],imports=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(request.method()!=='POST')return;const path=new URL(request.url()).pathname;if(path==='/api/workspaces/import')imports.push(request.postDataJSON());if(/\/api\/(?:optimize\/|workspaces\/[^/]+\/(?:research\/|train$|generate$|computation-policies(?:\/|$)|alphafold\/(?:jobs|similarity)$))/.test(path))scientific.push(path);});
  await page.addInitScript(id=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+id,JSON.stringify({layout:'studio',arrangements:{studio:{},immersive:{}}}));},user.id);
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:mode,exact:true}).click();
  await coverage(page);
  const pending=page.waitForEvent('download');await page.locator('.sidebar-bottom').getByRole('button',{name:'Export workspace',exact:true}).click();
  const bundle=JSON.parse(await fs.readFile(await (await pending).path(),'utf8'));expect(await verifyProjectArchive(bundle)).toBe(true);
  expect(bundle.archive.sections.application.name).toBe('BioLens');
  expect(bundle.archive.sections.application.sourceTreeSha256).toMatch(/^[a-f0-9]{64}$/);
  expect(bundle.archive.sections.application.sourceFiles).toBeGreaterThan(0);
  expect(bundle.workspace.id).toBe(created.id);expect(bundle.archive.sections.evidence.storedTracks).toEqual(original.state.tracks);expect(bundle.archive.sections.sequences.working).toBe(sequence);
  const saved=bundle.archive.sections.evidence.storedTracks;expect(saved[0].features[0].value).toBe(0);expect(saved[1].missingIntervals).toEqual([{start:0,end:96}]);expect(saved[2]).toMatchObject({truncated:true,status:'partial',missingIntervals:[{start:48,end:96}]});expect(saved[3]).not.toHaveProperty('status');
  expect(bundle.archive.replay).toMatchObject({executeScientificRequests:false,restoreActivePolicies:false});
  await page.locator('.studio-menu > summary').filter({hasText:/^File$/}).click();await page.getByRole('button',{name:'Import sequence, tracks or project',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Import into BioLens',exact:true});await dialog.getByRole('combobox',{name:'Import format',exact:true}).selectOption('project');
  await dialog.getByLabel('Choose import file',{exact:true}).setInputFiles({name:'coverage-project.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bundle))});
  await dialog.getByRole('button',{name:'Preview import',exact:true}).click();await expect(dialog.getByRole('button',{name:'Import previewed data',exact:true})).toBeEnabled();expect(imports).toHaveLength(0);expect(scientific).toEqual([]);
  const response=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/workspaces/import'&&response.request().method()==='POST');await dialog.getByRole('button',{name:'Import previewed data',exact:true}).click();const importedResponse=await response;expect(importedResponse.ok()).toBeTruthy();const imported=await importedResponse.json();
  await expect(dialog).toHaveCount(0);expect(imported.id).not.toBe(created.id);const current=await read(imported.id);expect(current.state.sequence).toBe(sequence);expect(current.state.tracks).toEqual(original.state.tracks);
  await coverage(page);
  expect((await read(created.id)).state).toEqual(original.state);expect(current.events.filter(event=>['edit','analysis'].includes(event.type))).toEqual(original.events.filter(event=>['edit','analysis'].includes(event.type)));
  const policies=await (await page.request.get(`/api/workspaces/${imported.id}/computation-policies`)).json();expect(policies.policies).toEqual([]);expect(policies.runs).toEqual([]);
  expect(imports).toHaveLength(1);expect(scientific).toEqual([]);expect(errors).toEqual([]);
});
