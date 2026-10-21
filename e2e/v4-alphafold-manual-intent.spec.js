import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';

for(const layout of ['Studio','Immersive'])test(`${layout}: manual AlphaFold intent survives late lookup and panel remount without losing saved evidence`,async({page},testInfo)=>{
 const user={guest:false,id:'af-manual-user',name:'Manual structure tester'};
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'manual-construct',start:0,sequence:'ACGT'.repeat(30),source:'SIMULATED',tracks:[]}});
 state.view={...state.view,center:60,span:120,sceneLevel:'sequence',dockOpen:true};
 const savedEvidence={id:'saved-evidence',record:{entryId:'AF-SAVED-ORIGINAL',uniprotAccession:'P55555'},coordinateMapHash:'a'.repeat(64),recordedAt:'2026-10-20T00:00:00.000Z',origin:{revision:0},content:'Controlled previously recorded artifact; no live lookup requested.'};
 const savedCorrespondence={id:'saved-correspondence',entryId:'AF-SAVED-ORIGINAL',evidenceId:savedEvidence.id,coordinateMapHash:savedEvidence.coordinateMapHash,recordedAt:savedEvidence.recordedAt,queryOrigin:{revision:0},mapping:{status:'reference-only',reason:'Controlled stored correspondence, not recomputed.',mapped:[],unavailable:[]},validationScope:{transcript:'Stored controlled reference',referenceFlanks:'No flanks supplied'}};
 const work={id:'af-manual-work',owner:user.id,state,initial:structuredClone(state),events:[],revision:0,members:[user],structureEvidence:[savedEvidence],structureCorrespondences:[savedCorrespondence]};
 const original=structuredClone({sequence:state.sequence,tracks:state.tracks,intents:state.trackIntents,overlays:state.overlays,evidence:work.structureEvidence,correspondences:work.structureCorrespondences}),requests=[],lookups=[],errors=[];
 const records={P12345:'Controlled old A',Q99999:'Controlled current B',P00001:'Controlled unmounted C',Q00002:'Controlled remounted D'};
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({userId,layout})=>{
  localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:layout:'+userId,JSON.stringify({layout:layout.toLowerCase(),arrangements:{studio:{dockOpen:true},immersive:{dockOpen:true}}}));
  const original=window.fetch,schedule=window.setTimeout.bind(window);
  const consumption={acks:[],overflow:false,restore(){window.fetch=original;}};
  window.__afManualConsumption=consumption;
  window.fetch=function(...args){return original.apply(this,args).then(response=>{
   const match=new URL(response.url).pathname.match(/^\/api\/alphafold\/database\/([^/]+)$/);
   if(!match)return response;
   const json=response.json.bind(response),accession=decodeURIComponent(match[1]);
   const acknowledge=parsed=>schedule(()=>{if(consumption.acks.length<16)consumption.acks.push({accession,parsed});else consumption.overflow=true;},0);
   // Return the identical native parsed value/error. This next task runs only
   // after api→lookup→run promise continuations have drained; unlike a network
   // ACK it observes actual JSON consumption without a fixed-duration sleep.
   response.json=(...jsonArgs)=>json(...jsonArgs).then(value=>{acknowledge(true);return value;},error=>{acknowledge(false);throw error;});
   return response;
  });};
 },{userId:user.id,layout});
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname,method=route.request().method();requests.push({path,method,...(method==='POST'?{body:route.request().postDataJSON()}:{})});let data=work;
  if(path==='/api/auth/me')data={user};else if(path==='/api/organisms')data=[];else if(path==='/api/workspaces')data=[work];
  else if(path==='/api/alphafold/config')data={configured:false,submissionReady:false,capabilityStatus:'missing',providerIdentity:null,providerContractHash:null,cancellationSupported:false,legacyCancellationSupported:false};
  else if(path.startsWith('/api/alphafold/database/')){
   const accession=decodeURIComponent(path.slice('/api/alphafold/database/'.length));let release;const gate=new Promise(resolve=>release=resolve);
   const observation={accession,released:false,fulfilled:false,release:()=>{observation.released=true;release();}};lookups.push(observation);await gate;
   data=[{entryId:'AF-'+accession+'-CONTROLLED',uniprotAccession:accession,uniprotDescription:records[accession]||'Unexpected controlled accession',uniprotStart:1,uniprotEnd:3,uniprotSequence:'MKT',organismScientificName:'Controlled test metadata'}];
   await route.fulfill({json:data});observation.fulfilled=true;return;
  }else if(path.endsWith('/structure-evidence'))data=work.structureEvidence;
  else if(path.endsWith('/computation-policies'))data={policies:[],runs:[]};
  else if(path.endsWith('/models')||path.endsWith('/alphafold/jobs')||path.endsWith('/alphafold/similarity')||path.endsWith('/tracks'))data=[];
  else if(path.endsWith('/events')){const body=route.request().postDataJSON(),event={...body,revision:++work.revision,userId:user.id,time:Date.now()};work.events.push(event);work.state=applyAction(work.state,event);data={workspace:work,event};}
  await route.fulfill({json:data});
 });
 const lookup=page.getByRole('button',{name:'Look up AlphaFold database',exact:true});
 const release=async accession=>{
  const item=lookups.find(request=>request.accession===accession);expect(item).toBeTruthy();
  const ack=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/alphafold/database/'+accession&&response.request().method()==='GET');
  item.release();const response=await ack;expect(response.ok()).toBe(true);expect(await response.finished()).toBeNull();await expect.poll(()=>item.fulfilled).toBe(true);
  await expect.poll(()=>page.evaluate(accession=>window.__afManualConsumption.acks.filter(item=>item.accession===accession),accession)).toEqual([{accession,parsed:true}]);
 };
 const openSaved=async()=>{
  const details=page.locator('details[aria-label="Saved structure evidence"]');await expect(details).toBeVisible();
  if(!await details.evaluate(element=>element.open))await details.locator(':scope > summary').click();
  await expect(details.getByRole('heading',{name:'AF-SAVED-ORIGINAL',exact:true})).toBeVisible();return details;
 };
 try{
  await page.goto('/');await page.getByRole('button',{name:'AlphaFold',exact:true}).click();await expect(page.getByRole('heading',{name:'AlphaFold',exact:true})).toBeVisible();
  await openSaved();
  await page.locator('#af-accession').fill('P12345');await lookup.click();await expect.poll(()=>lookups.map(item=>item.accession)).toEqual(['P12345']);
  await page.locator('#af-accession').fill('Q99999');await expect(lookup).toBeEnabled();await lookup.click();await expect.poll(()=>lookups.map(item=>item.accession)).toEqual(['P12345','Q99999']);
  await expect(lookup).toBeDisabled();await release('P12345');
  await expect(page.getByRole('heading',{name:'Controlled old A',exact:true})).toHaveCount(0);await expect(page.locator('#af-accession')).toHaveValue('Q99999');await expect(lookup).toBeDisabled();
  await release('Q99999');await expect(page.getByRole('heading',{name:'Controlled current B',exact:true})).toBeVisible();await expect(lookup).toBeEnabled();
  await page.locator('#af-accession').fill('P00001');await lookup.click();await expect.poll(()=>lookups.map(item=>item.accession)).toEqual(['P12345','Q99999','P00001']);
  await page.getByRole('button',{name:'Close tool panel',exact:true}).click();await expect(page.getByRole('heading',{name:'AlphaFold',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'AlphaFold',exact:true}).click();await expect(page.getByRole('heading',{name:'AlphaFold',exact:true})).toBeVisible();
  await page.locator('#af-accession').fill('Q00002');await expect(lookup).toBeEnabled();await lookup.click();await expect.poll(()=>lookups.map(item=>item.accession)).toEqual(['P12345','Q99999','P00001','Q00002']);
  await release('P00001');await expect(page.getByRole('heading',{name:'Controlled unmounted C',exact:true})).toHaveCount(0);await expect(page.locator('#af-accession')).toHaveValue('Q00002');await expect(lookup).toBeDisabled();
  await release('Q00002');await expect(page.getByRole('heading',{name:'Controlled remounted D',exact:true})).toBeVisible();await expect(lookup).toBeEnabled();
  const recorded=await openSaved();
  const evidenceDownload=page.waitForEvent('download');await recorded.getByRole('button',{name:'Export stored structure evidence',exact:true}).click();expect(JSON.parse(await readFile(await (await evidenceDownload).path(),'utf8'))).toEqual(savedEvidence);
  const mappingDownload=page.waitForEvent('download');await recorded.getByRole('button',{name:'Export stored structure correspondence',exact:true}).click();expect(JSON.parse(await readFile(await (await mappingDownload).path(),'utf8'))).toEqual(savedCorrespondence);
  expect(work.id).toBe('af-manual-work');expect(work.owner).toBe(user.id);expect(work.state.sequence).toBe(original.sequence);expect(work.state.tracks).toEqual(original.tracks);expect(work.state.trackIntents).toEqual(original.intents);expect(work.state.overlays).toEqual(original.overlays);expect(work.structureEvidence).toEqual(original.evidence);expect(work.structureCorrespondences).toEqual(original.correspondences);
  // HTTP-only fixture: exact operation identity, not a fake collaboration-online
  // footer. Lookup input edits never submit scientific jobs or biological events.
  expect(requests.filter(request=>request.method==='POST'&&!request.path.endsWith('/events'))).toEqual([]);expect(work.events.filter(event=>event.type!=='view')).toEqual([]);expect(lookups).toHaveLength(4);expect(errors).toEqual([]);
  expect(await page.evaluate(()=>window.__afManualConsumption.overflow)).toBe(false);
 }finally{
  for(const request of lookups)request.release();
  const consumption=await page.evaluate(()=>{const proof=window.__afManualConsumption;return proof?{acks:proof.acks,overflow:proof.overflow}:null;}).catch(()=>null);
  await page.evaluate(()=>window.__afManualConsumption?.restore()).catch(()=>{});
  await testInfo.attach('alphafold-manual-intent',{contentType:'application/json',body:JSON.stringify({layout,requests,lookups:lookups.map(({release,...request})=>request),consumption,errors,events:work.events})});
 }
});
