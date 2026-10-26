import {fulfillEvidenceFixture} from './helpers/evidence-progress-fixture.js';
import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {verifyProjectArchive} from '../shared/project-archive.js';
import {initialState,applyAction,inverseAction} from '../shared/model.js';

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

for(const mode of ['Studio','Immersive'])test(`${mode}: UI archive keeps stored chr11 provenance separate from displayed chr7 assembly and interval`,async({page},testInfo)=>{
 const user={guest:false,id:'archive-origin-user',name:'Archive origin fixture',color:'#66dfb1'},stored={id:'stored-origin',label:'Saved assay',kind:'signal',source:'User import',sourceVersion:'saved-v1',status:'ready',features:[{id:'saved-row',start:1004,end:1008,value:0}]};
 const displayed={id:'display-origin',label:'Displayed assay',kind:'signal',source:'UCSC',sourceVersion:'display-v2',assembly:'mm39',type:'bigWig',compatibility:{state:'available',renderer:'signal'}};
 const initial=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'hg38',chrom:'chr11',start:1000,sequence,source:'Synthetic pinned reference',tracks:[stored]}});initial.view={...initial.view,center:1048,span:72,dockOpen:false};initial.trackIntents=[displayed];
 const work={id:'archive-origin-work',owner:user.id,name:'Separate source identities',state:structuredClone(initial),initial:structuredClone(initial),events:[],revision:0,members:[user]},unexpected=[],errors=[];let summary=null;
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({mode,userId,owner})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:resume:${userId}`,JSON.stringify({workspaceId:owner}));localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:mode.toLowerCase()}));}, {mode,userId:user.id,owner:work.id});
 await page.route('**/api/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();let data;
  if(method==='GET'&&path==='/api/auth/me')data={user};
  else if(method==='GET'&&path==='/api/workspaces')data=[work];
  else if(method==='GET'&&path===`/api/workspaces/${work.id}`)data=work;
  else if(method==='GET'&&path==='/api/organisms')data=[{id:'hg38',name:'Pinned synthetic human',assembly:'hg38',defaultChrom:'chr11',start:1000},{id:'mm39',name:'Displayed synthetic mouse',assembly:'mm39',defaultChrom:'chr7',start:200000}];
  else if(method==='GET'&&path.endsWith('/chromosomes'))data=[{name:path.includes('/mm39/')?'chr7':'chr11',size:1000000}];
  else if(method==='GET'&&path.endsWith('/chromosome-overview'))data={genome:path.includes('/mm39/')?'mm39':'hg38',chrom:url.searchParams.get('chrom'),genes:[],bins:[]};
  else if(method==='GET'&&path==='/api/region'){const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end')),genome=url.searchParams.get('genome'),chrom=url.searchParams.get('chrom');if(![['hg38','chr11'],['mm39','chr7']].some(pair=>pair[0]===genome&&pair[1]===chrom)||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>1000000){unexpected.push(`Invalid reference request ${url.search}`);return route.fulfill({status:400,json:{error:'Invalid synthetic region identity/bounds'}});}data={genome,chrom,start,end,sequence:'C'.repeat(end-start),source:'Synthetic displayed reference',tracks:[]};}
  else if(method==='GET'&&path==='/api/track'){expect(Object.fromEntries(url.searchParams)).toMatchObject({genome:'mm39',chrom:'chr7',id:'display-origin'});const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));data={...displayed,status:'complete',features:[{id:`display-${start}`,start,end,value:3}],completeness:{complete:true}};}
  else if(method==='GET'&&path.endsWith('/computation-policies'))data={policies:[],runs:[]};
  else if(method==='GET'&&['/models','/alphafold/jobs','/alphafold/similarity','/structure-evidence'].some(suffix=>path.endsWith(suffix)))data=[];
  else if(method==='POST'&&path===`/api/workspaces/${work.id}/events`){const body=request.postDataJSON();if(!['browse','view'].includes(body.type)||body.compact!==true||body.revision!==work.revision){unexpected.push(`${method} ${path} invalidevent`);return route.fulfill({status:409,json:{error:'Invalid fixture mutation'}});}const event={id:body.id,type:body.type,payload:body.payload,userId:user.id,userName:user.name,color:user.color,time:Date.now(),revision:work.revision+1};event.inverse=inverseAction(work.state,event);work.state=applyAction(work.state,event);work.events.push(event);work.revision=event.revision;data={event,revision:work.revision};}
  else{unexpected.push(`${method} ${path}`);return route.fulfill({status:400,json:{error:'Unexpected fixture request'}});}await fulfillEvidenceFixture(route,data);
 });
 try{
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await controls(page);
  await page.getByRole('combobox',{name:'Select reference assembly',exact:true}).selectOption('mm39');await expect.poll(()=>work.state.browseLocation?.genome).toBe('mm39');
  const evidence=page.locator('summary').filter({hasText:/^Evidence sources and coverage/});if(!await evidence.evaluate(node=>node.parentElement.open))await evidence.click();await expect(page.locator('summary').filter({hasText:/^Displayed assay/})).toContainText('complete');
  const pending=page.waitForEvent('download');await page.locator('.sidebar-bottom').getByRole('button',{name:'Export workspace',exact:true}).click();const bundle=JSON.parse(await fs.readFile(await(await pending).path(),'utf8'));expect(await verifyProjectArchive(bundle)).toBe(true);
  summary=bundle.archive.sections.sources;const snapshot=bundle.archive.sections.evidence.displayedSnapshot;
  expect(bundle.archive.sections.sequences.working).toBe(sequence);expect(bundle.archive.sections.evidence.storedTracks).toEqual(initial.tracks);expect(snapshot).toMatchObject({genome:'mm39',chrom:'chr7'});expect(snapshot.start).toBeLessThanOrEqual(200000);expect(snapshot.end).toBeGreaterThanOrEqual(200300);
  const savedSource=summary.tracks.find(item=>item.id==='stored-origin'&&item.origin==='stored-document');expect(savedSource).toMatchObject({assembly:'hg38',contig:'chr11',version:'saved-v1',identityStatus:'owner-context-only',interval:{start:1000,end:1096},intervalBasis:'owner-context-window-not-source-coverage'});
  // Captured evidence can be the buffered reference tile, not merely the visible
  // 300bp search range. It must retain that exact captured context, never chr11.
  const viewedSource=summary.tracks.find(item=>item.id==='display-origin'&&item.origin==='displayed-evidence');expect(viewedSource).toMatchObject({assembly:'mm39',contig:'chr7',version:'display-v2',interval:{start:snapshot.start,end:snapshot.end},intervalBasis:'owner-context-window-not-source-coverage'});
  expect(unexpected).toEqual([]);expect(errors).toEqual([]);
 }finally{await testInfo.attach('archive-source-origin-observations',{body:JSON.stringify({mode,summary,unexpected,errors,scope:'Actual UI archive caller with synthetic HTTP; stored and displayed provenance are separate, context interval is not inferred source coverage.'}),contentType:'application/json'});}
});
