import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {installModelRoutes} from '../server/model-routes.js';
import {dispatchComputation,installComputationPolicyRoutes} from '../server/computation-policy.js';
import {installGenerationRecoveryRoutes} from '../server/generation-recovery-routes.js';
import {createWorkspacePersistence} from '../server/workspace-persistence.js';
import {createWorkspaceModelEventRecorder} from '../server/workspace-model-events.js';
import {prepareGenerationSubmission,saveGenerationSubmission,generationSubmissionRaw} from '../shared/generation-submission.js';
import {generationArchiveFixtureWorkspace} from './helpers/generation-archive-fixture-workspace.js';

// Actual server route handlers + atomic persistence; explicit deterministic
// inference stub only. No external provider or Python/ML process is invoked.
for(const layout of ['Studio','Immersive'])test(`${layout}: acknowledged generation archive preserves original source and unreadable recovery is quarantined before reset`,async({page},testInfo)=>{
 test.setTimeout(120000);
 const user={id:`generation-archive-${layout}`,name:'Generation archive fixture',guest:false},id=`generation-archive-work-${layout}`;
 const initial=applyAction(initialState(),{id:'original-source',type:'load',payload:{genome:'custom',chrom:'original-A',start:100,sequence:'ACGT'.repeat(24),tracks:[],source:'SIMULATED'}});
 initial.view={...initial.view,panel:'training',center:148,span:72};
 // Intentionally partial legacy metrics: UI must show unavailable, not crash or
 // fabricate training/evaluation numbers, before the generation actions work.
 initial.models=[{id:'controlled-adapter',status:'complete',createdAt:1,metrics:{steps:1}}];
 const {work,database,publicWork}=generationArchiveFixtureWorkspace(user,id,initial),handlers=new Map(),errors=[];
 let providers=0;
 const persistence=createWorkspacePersistence({directory:testInfo.outputPath('controlled-workspace'),getDatabase:()=>database});await persistence.load();
 const save=()=>persistence.save({workspaceIds:[id]});await save();
 const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)},identity={userId:user.id,workspaceId:id};
 for(let index=0;index<31;index++){
  const preparation=await prepareGenerationSubmission({...identity,state:initial,input:{modelId:'controlled-adapter',function:`Historical controlled objective ${index}`,maxTokens:100,temperature:0},authorization:{trigger:'user'},storage});await saveGenerationSubmission(preparation,storage);
  await dispatchComputation({workspace:work,userId:user.id,action:'generation',provider:'local-generation',input:preparation.input,authorization:preparation.authorization,persist:save,execute:async()=>({sequence:'AACCGG',limitations:'Historical controlled provider fixture, not biological validation.'})});
  await saveGenerationSubmission({...preparation,status:'acknowledged'},storage);
 }
 let releaseArchiveResponse;const archiveResponseGate=new Promise(resolve=>releaseArchiveResponse=resolve);let pauseArchiveResponse=true;
 let sibling=null,releasePending=null,pendingRun=null,heldHistoryId=null,historyReadReached=false,historyReadReleased=false,releaseHistoryRead;
 const historyReadGate=new Promise(resolve=>releaseHistoryRead=resolve);
 try{
 const app={get:(path,...callbacks)=>handlers.set('GET '+path,callbacks.at(-1)),post:(path,...callbacks)=>handlers.set('POST '+path,callbacks.at(-1))};
 const recorder=createWorkspaceModelEventRecorder({applyAction,reconcileComputationJob:()=>false,save,broadcast(){},randomUUID:()=>crypto.randomUUID(),now:()=>Date.now()});
 installModelRoutes(app,{authorize(){},limited(){},workspace:()=>work,progress:value=>value,reconcileComputationJob:()=>false,save,dispatchComputation,recordModelEvent:recorder,generate:async()=>{providers++;return {sequence:'TTAACCGG',limitations:'Controlled inference stub, not biological validation.'};}});
 installComputationPolicyRoutes(app,{authorize(){},workspace:()=>work,persist:save});
 installGenerationRecoveryRoutes(app,{authorize(){},limited(){},workspace:()=>work,transactRecoveryMetadata:persistence.transactRecoveryMetadata});
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(({userId,layout,key,raw})=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem(`biolens:layout:${userId}`,JSON.stringify({layout:layout.toLowerCase()}));if(!localStorage.getItem(key))localStorage.setItem(key,raw);},{userId:user.id,layout,key:`biolens:generation-submission:v1:${JSON.stringify([user.id,id])}`,raw:generationSubmissionRaw(identity,storage)});
 await page.context().route('**/api/**',async route=>{
  const request=route.request(),pathname=new URL(request.url()).pathname,path=pathname,method=request.method();
  try{
   if(method==='POST'&&pathname.endsWith('/events')){
    const body=request.postDataJSON(),event={...body,userId:user.id,userName:user.name,time:Date.now(),revision:work.revision+1};work.state=applyAction(work.state,event);work.events.push(event);work.revision++;await save();return route.fulfill({json:{workspace:publicWork(),event}});
   }
   for(const [pattern,handler]of handlers){
    const [verb,path]=pattern.split(' '),names=[],expression=path.replace(/:([A-Za-z]+)/g,(_whole,name)=>{names.push(name);return '([^/]+)';}),match=pathname.match(new RegExp('^'+expression+'$'));
    if(verb===method&&match){let output,status=200;const response={json:value=>{output=value;},status:value=>{status=value;return response;}};await handler({body:method==='POST'?request.postDataJSON():undefined,params:Object.fromEntries(names.map((name,index)=>[name,match[index+1]])),auth:{user,userId:user.id}},response);if(method==='POST'&&pathname.endsWith('/generation-recovery-archive')&&pauseArchiveResponse)await archiveResponseGate;if(method==='GET'&&heldHistoryId&&pathname===`/api/workspaces/${id}/computation-runs/${heldHistoryId}`){historyReadReached=true;await historyReadGate;const response=await route.fulfill({status,json:output});historyReadReleased=true;return response;}return route.fulfill({status,json:output});}
   }
   let data;
   if(method!=='GET')return route.fulfill({status:400,json:{error:'Unexpected fixture mutation'}});
   if(path==='/api/auth/me')data={user};else if(pathname==='/api/workspaces')data=[publicWork()];else if(pathname===`/api/workspaces/${id}`)data=publicWork();
   else if(pathname==='/api/organisms'||pathname.endsWith('/chromosomes')||/\/(similarity|jobs)$/.test(pathname))data=[];
   else return route.fulfill({status:404,json:{error:'Unsupported fixture read'}});
   return route.fulfill({json:data});
  }catch(error){return route.fulfill({status:error.status||500,json:{error:error.message}});}
 });
 await page.goto('/');await expect(page.getByRole('combobox',{name:'Trained model',exact:true})).toHaveValue('controlled-adapter');
 await expect(page.locator('.result-metric')).toContainText('Unavailable');
 await page.getByRole('textbox',{name:'Desired function',exact:true}).fill('Original immutable archive objective');
 await page.getByRole('button',{name:'Generate DNA',exact:true}).click();await expect(page.locator('.sequence-result')).toHaveText('TTAACCGG');
 const key=`biolens:generation-submission:v1:${JSON.stringify([user.id,id])}`;
 await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null')?.records?.at(-1)?.status,key)).toBe('acknowledged');
 const originalRun=work.computationRuns.find(run=>run.input.function==='Original immutable archive objective'),originalId=originalRun.id,originalSequence=initial.sequence;
 const panel=page.locator('.generation-panel'),originals=panel.locator('details').filter({has:page.locator('summary').filter({hasText:/^Original generation requests/})});
 const earlyHistory=panel.locator('details').filter({has:page.locator('summary').filter({hasText:/^Durable computation history/})});await earlyHistory.locator(':scope > summary').click();
 await earlyHistory.locator(':scope > div').filter({hasText:originalId}).getByRole('button',{name:'Inspect recorded output',exact:true}).click();await expect(panel).toContainText('Original generation preparation and recorded output inspected');await expect(page.locator('.sequence-result')).toHaveText('TTAACCGG');await earlyHistory.locator(':scope > summary').click();
 await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null')?.records?.length,key)).toBe(32);
 sibling=await page.context().newPage();sibling.on('pageerror',error=>errors.push(error.message));
 await sibling.addInitScript(key=>{
  const locks=navigator.locks,forward=locks.request.bind(locks);
  locks.request=(...args)=>{const operation=forward(...args);return args[0]===key?operation.finally(()=>{window.__generationFixtureLockCompletions=(window.__generationFixtureLockCompletions||0)+1;}):operation;};
 },key);
 await sibling.goto('/');await sibling.getByRole('textbox',{name:'Desired function',exact:true}).fill('Stale-tab objective must not dispatch');
 // Observe actual mount reconciliation's real lock completion, not merely
 // textbox visibility, before asserting exact later pending-lock counts.
 await expect.poll(()=>sibling.evaluate(()=>window.__generationFixtureLockCompletions||0)).toBeGreaterThan(0);
 await originals.locator('summary').click();await originals.locator(':scope > div').filter({hasText:'Original immutable archive objective'}).getByRole('button',{name:'Archive acknowledged original request',exact:true}).click();
 await expect.poll(()=>Boolean(originalRun.recoveryArchive)).toBe(true);
 // Hold the real browser lock after the archival precheck. Queue its prune
 // first, then another tab's native Generate preparation behind it. No synthetic
 // application action or alternate writer is injected into either page.
 await page.evaluate(key=>{navigator.locks.request(key,()=>new Promise(resolve=>{window.__releaseGenerationArchiveLock=resolve;window.__generationArchiveLockHeld=true;}));},key);
 await expect.poll(()=>page.evaluate(()=>window.__generationArchiveLockHeld===true)).toBe(true);
 releaseArchiveResponse();pauseArchiveResponse=false;
 await expect.poll(()=>page.evaluate(async key=>(await navigator.locks.query()).pending.filter(lock=>lock.name===key).length,key)).toBe(1);
 await sibling.getByRole('button',{name:'Generate DNA',exact:true}).click();
 await expect.poll(()=>page.evaluate(async key=>(await navigator.locks.query()).pending.filter(lock=>lock.name===key).length,key)).toBe(2);
 await page.evaluate(()=>window.__releaseGenerationArchiveLock());
 await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null')?.records?.length,key)).toBe(31);
 await expect(sibling.getByRole('textbox',{name:'Desired function',exact:true})).toHaveValue('Stale-tab objective must not dispatch');
 expect(work.computationRuns.some(run=>run.input.function==='Stale-tab objective must not dispatch')).toBe(false);expect(providers).toBe(1);await sibling.close();
 // Hold the actual initial history GET for A, then complete the existing B
 // generation. A late visual inspection must not replace B's displayed source.
 await page.getByRole('textbox',{name:'Desired function',exact:true}).fill('Second deliberate objective after archival');
 heldHistoryId=originalId;await earlyHistory.locator(':scope > summary').click();
 await earlyHistory.locator(':scope > div').filter({hasText:originalId}).getByRole('button',{name:'Inspect recorded output',exact:true}).click();
 await expect.poll(()=>historyReadReached).toBe(true);
 // More than32 lifetime acknowledged runs, without expanding the active bound.
 await page.getByRole('button',{name:'Generate DNA',exact:true}).click();
 await expect.poll(()=>providers).toBe(2);await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null')?.records?.at(-1)?.status,key)).toBe('acknowledged');expect(work.computationRuns).toHaveLength(33);
 const releasedResponse=page.waitForResponse(response=>response.request().method()==='GET'&&new URL(response.url()).pathname===`/api/workspaces/${id}/computation-runs/${originalId}`);releaseHistoryRead();await(await releasedResponse).finished();await expect.poll(()=>historyReadReleased).toBe(true);
 // A rendering opportunity after the actual response lets its native promise
 // consumer settle before exporting; this is a functional, not timing, probe.
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const proposalDownload=page.waitForEvent('download');await panel.getByRole('button',{name:'Export proposal and run inputs',exact:true}).click();const proposalStream=await(await proposalDownload).createReadStream(),proposalChunks=[];for await(const chunk of proposalStream)proposalChunks.push(chunk);const displayedProposal=JSON.parse(Buffer.concat(proposalChunks).toString());expect(displayedProposal.manifest.inputs.function).toBe('Second deliberate objective after archival');expect(displayedProposal.manifest.id).not.toBe(originalId);
 heldHistoryId=null;await earlyHistory.locator(':scope > summary').click();
 const archived=originalRun.recoveryArchive;
 expect(archived.preparation.manifest.id).toBe(originalId);expect(archived.preparation.manifest.inputs.function).toBe('Original immutable archive objective');expect(archived.preparation.manifest.source.sequence).toBe(originalSequence);expect(archived.preparation).not.toHaveProperty('recoveryEpoch');
 const history=panel.locator('details').filter({has:page.locator('summary').filter({hasText:/^Durable computation history/})});await history.locator(':scope > summary').click();
 await history.locator(':scope > div').filter({hasText:originalId}).getByRole('button',{name:'Check archived original preparation',exact:true}).click();
 const inspection=panel.getByRole('region',{name:'Archived original generation preparation'});await expect(inspection).toContainText('Original immutable archive objective');await expect(inspection).toContainText(originalSequence);await expect(inspection).toContainText('not reference certification');
 const download=page.waitForEvent('download');await inspection.getByRole('button',{name:'Export archived original preparation and receipt',exact:true}).click();
 const stream=await(await download).createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);const exported=JSON.parse(Buffer.concat(chunks).toString());expect(exported).toEqual(archived);
 // Explicit malformed-storage fixture, not injected scientific result metadata.
 const raw='Unreadable original generation recovery — preserve verbatim';await page.evaluate(({key,raw})=>localStorage.setItem(key,raw),{key,raw});await page.reload();
 let reachedPending;const pendingStarted=new Promise(resolve=>reachedPending=resolve),pendingResult=new Promise(resolve=>releasePending=resolve);
 pendingRun=dispatchComputation({workspace:work,userId:user.id,action:'generation',provider:'local-generation',input:{modelId:'controlled-adapter',function:'Controlled prior request still running',maxTokens:100,temperature:0},authorization:{trigger:'user',requestId:crypto.randomUUID()},persist:save,execute:async()=>{reachedPending();return pendingResult;}});await pendingStarted;
 const reset=page.getByRole('region',{name:'Unreadable generation recovery review'}).getByRole('button',{name:'Preserve unreadable recovery and reconcile before reset',exact:true});await reset.click();
 await expect(panel).toContainText('Original generation identities remain unresolved');expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBe(raw);expect(work.generationRecoveryQuarantines||[]).toHaveLength(0);
 releasePending({status:'failed',error:'Controlled prior request terminal failure; no new inference.'});await pendingRun;
 await reset.click();
 await expect.poll(()=>page.evaluate(key=>{try{return JSON.parse(localStorage.getItem(key))?.records?.length;}catch{return 'unreadable';}},key)).toBe(0);
 expect(work.generationRecoveryQuarantines).toHaveLength(1);expect(work.generationRecoveryQuarantines[0].raw).toBe(raw);
 const quarantines=panel.locator('details').filter({has:page.locator('summary').filter({hasText:'Preserved unreadable generation recovery'})});await quarantines.locator('summary').click();await quarantines.getByRole('button',{name:'Refresh durable quarantine inventory',exact:true}).click();await quarantines.getByRole('button',{name:'Inspect preserved unreadable recovery',exact:true}).click();
 await expect(quarantines.getByRole('region',{name:'Preserved unreadable generation content'})).toContainText(raw);
 const opaqueDownload=page.waitForEvent('download');await quarantines.getByRole('button',{name:'Export preserved unreadable recovery and receipt',exact:true}).click();const opaqueStream=await(await opaqueDownload).createReadStream(),opaqueChunks=[];for await(const chunk of opaqueStream)opaqueChunks.push(chunk);const opaque=JSON.parse(Buffer.concat(opaqueChunks).toString());expect(opaque.raw).toBe(raw);expect(opaque.receipt.missingProvenance).toBe(true);
 // After reset the unarchived second request has no client preparation. Its
 // immutable ledger is inspectable, but must not become an applicable proposal.
 const second=work.computationRuns.find(run=>run.input.function==='Second deliberate objective after archival');await history.locator(':scope > summary').click();await history.locator(':scope > div').filter({hasText:second.id}).getByRole('button',{name:'Inspect recorded output',exact:true}).click();
 const ledger=panel.getByRole('region',{name:'Generation ledger inspection without client source'});await expect(ledger).toContainText('Original client source and coordinate provenance are unavailable');await expect(ledger).toContainText('Second deliberate objective after archival');await expect(page.getByRole('button',{name:'Open candidate in genome workspace',exact:true})).toHaveCount(0);
 const ledgerDownload=page.waitForEvent('download');await ledger.getByRole('button',{name:'Export original generation ledger without client source',exact:true}).click();const ledgerStream=await(await ledgerDownload).createReadStream(),ledgerChunks=[];for await(const chunk of ledgerStream)ledgerChunks.push(chunk);expect(JSON.parse(Buffer.concat(ledgerChunks).toString()).id).toBe(second.id);
 const failed=work.computationRuns.find(run=>run.input.function==='Controlled prior request still running');await history.locator(':scope > div').filter({hasText:failed.id}).getByRole('button',{name:'Inspect recorded status',exact:true}).click();await expect(ledger).toContainText('status failed');
 await dispatchComputation({workspace:work,userId:user.id,action:'generation',provider:'local-generation',input:{modelId:'controlled-adapter',function:'Controlled cancelled original',maxTokens:100,temperature:0},authorization:{trigger:'user',requestId:crypto.randomUUID()},persist:save,execute:async()=>({status:'cancelled',error:'Controlled recorded cancellation'})});
 await history.getByRole('button',{name:'Refresh recorded status',exact:true}).click();const cancelled=work.computationRuns.find(run=>run.input.function==='Controlled cancelled original');await history.locator(':scope > div').filter({hasText:cancelled.id}).getByRole('button',{name:'Inspect recorded status',exact:true}).click();await expect(ledger).toContainText('status cancelled');
 // A real prepared record (not a fabricated result) has an explicit local-state
 // response and never queries/submits a provider merely to inspect preparation.
 const currentRaw=await page.evaluate(key=>localStorage.getItem(key),key);values.set(key,currentRaw);const prepared=await prepareGenerationSubmission({...identity,state:initial,input:{modelId:'controlled-adapter',function:'Prepared-only original',maxTokens:100,temperature:0},authorization:{trigger:'user'},storage});await saveGenerationSubmission(prepared,storage);await page.evaluate(({key,raw})=>localStorage.setItem(key,raw),{key,raw:generationSubmissionRaw(identity,storage)});await page.reload();await page.getByRole('button',{name:'Inspect original generation status',exact:true}).click();await expect(panel).toContainText('Prepared locally; this request has not been marked dispatched');
 const publicRead=await page.evaluate(async id=>(await fetch(`/api/workspaces/${id}`)).json(),id);expect(JSON.stringify(publicRead)).not.toContain(raw);expect(publicRead).not.toHaveProperty('generationRecoveryQuarantines');
 expect(providers).toBe(2);expect(work.computationRuns).toHaveLength(35);expect(work.state.sequence).toBe(originalSequence);expect(errors).toEqual([]);
 const reopened=await createWorkspacePersistence({directory:testInfo.outputPath('controlled-workspace')}).load();expect(reopened.workspaces[id].computationRuns.find(run=>run.id===originalId).recoveryArchive).toEqual(archived);expect(reopened.workspaces[id].generationRecoveryQuarantines[0].raw).toBe(raw);
 }finally{
  // Release fixture-owned waits even after an earlier native assertion fails.
  releaseArchiveResponse();
  releaseHistoryRead();
  if(!page.isClosed())await page.evaluate(()=>window.__releaseGenerationArchiveLock?.()).catch(()=>{});
  releasePending?.({status:'failed',error:'Controlled fixture cleanup released pending result.'});
  if(pendingRun)await pendingRun.catch(()=>{});
  if(sibling&&!sibling.isClosed())await sibling.close();
 }
});
