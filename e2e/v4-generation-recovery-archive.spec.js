import {test,expect} from '@playwright/test';
import {initialState,applyAction} from '../shared/model.js';
import {installModelRoutes} from '../server/model-routes.js';
import {dispatchComputation,installComputationPolicyRoutes} from '../server/computation-policy.js';
import {installGenerationRecoveryRoutes} from '../server/generation-recovery-routes.js';
import {createWorkspacePersistence} from '../server/workspace-persistence.js';
import {createWorkspaceModelEventRecorder} from '../server/workspace-model-events.js';
import {prepareGenerationSubmission,saveGenerationSubmission,generationSubmissionRaw} from '../shared/generation-submission.js';
import {publicGenerationWorkspace} from '../server/generation-recovery-contract.js';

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
 const work={id,owner:user.id,name:'Generation archive fixture',initial:structuredClone(initial),state:structuredClone(initial),events:[],revision:0,members:[user],computationRuns:[]},database={users:{[user.id]:user},sessions:{},workspaces:{[id]:work}},handlers=new Map(),errors=[];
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
    const body=request.postDataJSON(),event={...body,userId:user.id,userName:user.name,time:Date.now(),revision:work.revision+1};work.state=applyAction(work.state,event);work.events.push(event);work.revision++;await save();return route.fulfill({json:{workspace:publicGenerationWorkspace(work),event}});
   }
   for(const [pattern,handler]of handlers){
    const [verb,path]=pattern.split(' '),names=[],expression=path.replace(/:([A-Za-z]+)/g,(_whole,name)=>{names.push(name);return '([^/]+)';}),match=pathname.match(new RegExp('^'+expression+'$'));
    if(verb===method&&match){let output,status=200;const response={json:value=>{output=value;},status:value=>{status=value;return response;}};await handler({body:method==='POST'?request.postDataJSON():undefined,params:Object.fromEntries(names.map((name,index)=>[name,match[index+1]])),auth:{user,userId:user.id}},response);if(method==='POST'&&pathname.endsWith('/generation-recovery-archive')&&pauseArchiveResponse)await archiveResponseGate;return route.fulfill({status,json:output});}
   }
   let data;
   if(method!=='GET')return route.fulfill({status:400,json:{error:'Unexpected fixture mutation'}});
   if(path==='/api/auth/me')data={user};else if(pathname==='/api/workspaces')data=[publicGenerationWorkspace(work)];else if(pathname===`/api/workspaces/${id}`)data=publicGenerationWorkspace(work);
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
 await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null')?.records?.length,key)).toBe(32);
 const sibling=await page.context().newPage();sibling.on('pageerror',error=>errors.push(error.message));await sibling.goto('/');await sibling.getByRole('textbox',{name:'Desired function',exact:true}).fill('Stale-tab objective must not dispatch');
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
 // More than32 lifetime acknowledged runs, without expanding the active bound.
 await page.getByRole('textbox',{name:'Desired function',exact:true}).fill('Second deliberate objective after archival');await page.getByRole('button',{name:'Generate DNA',exact:true}).click();
 await expect.poll(()=>providers).toBe(2);await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null')?.records?.at(-1)?.status,key)).toBe('acknowledged');expect(work.computationRuns).toHaveLength(33);
 const archived=originalRun.recoveryArchive;
 expect(archived.preparation.manifest.id).toBe(originalId);expect(archived.preparation.manifest.inputs.function).toBe('Original immutable archive objective');expect(archived.preparation.manifest.source.sequence).toBe(originalSequence);expect(archived.preparation).not.toHaveProperty('recoveryEpoch');
 const history=panel.locator('details').filter({has:page.locator('summary').filter({hasText:/^Durable computation history/})});await history.locator('summary').click();
 await history.locator(':scope > div').filter({hasText:originalId}).getByRole('button',{name:'Inspect archived original preparation',exact:true}).click();
 const inspection=panel.getByRole('region',{name:'Archived original generation preparation'});await expect(inspection).toContainText('Original immutable archive objective');await expect(inspection).toContainText(originalSequence);await expect(inspection).toContainText('not reference certification');
 const download=page.waitForEvent('download');await inspection.getByRole('button',{name:'Export archived original preparation and receipt',exact:true}).click();
 const stream=await(await download).createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);const exported=JSON.parse(Buffer.concat(chunks).toString());expect(exported).toEqual(archived);
 // Explicit malformed-storage fixture, not injected scientific result metadata.
 const raw='Unreadable original generation recovery — preserve verbatim';await page.evaluate(({key,raw})=>localStorage.setItem(key,raw),{key,raw});await page.reload();
 let releasePending,reachedPending;const pendingStarted=new Promise(resolve=>reachedPending=resolve),pendingResult=new Promise(resolve=>releasePending=resolve);
 const pendingRun=dispatchComputation({workspace:work,userId:user.id,action:'generation',provider:'local-generation',input:{modelId:'controlled-adapter',function:'Controlled prior request still running',maxTokens:100,temperature:0},authorization:{trigger:'user',requestId:crypto.randomUUID()},persist:save,execute:async()=>{reachedPending();return pendingResult;}});await pendingStarted;
 const reset=page.getByRole('region',{name:'Unreadable generation recovery review'}).getByRole('button',{name:'Preserve unreadable recovery and reconcile before reset',exact:true});await reset.click();
 await expect(panel).toContainText('Original generation identities remain unresolved');expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBe(raw);expect(work.generationRecoveryQuarantines||[]).toHaveLength(0);
 releasePending({status:'failed',error:'Controlled prior request terminal failure; no new inference.'});await pendingRun;
 await reset.click();
 await expect.poll(()=>page.evaluate(key=>{try{return JSON.parse(localStorage.getItem(key))?.records?.length;}catch{return 'unreadable';}},key)).toBe(0);
 expect(work.generationRecoveryQuarantines).toHaveLength(1);expect(work.generationRecoveryQuarantines[0].raw).toBe(raw);
 const quarantines=panel.locator('details').filter({has:page.locator('summary').filter({hasText:'Preserved unreadable generation recovery'})});await quarantines.locator('summary').click();await quarantines.getByRole('button',{name:'Refresh durable quarantine inventory',exact:true}).click();await quarantines.getByRole('button',{name:'Inspect preserved unreadable recovery',exact:true}).click();
 await expect(quarantines.getByRole('region',{name:'Preserved unreadable generation content'})).toContainText(raw);
 const opaqueDownload=page.waitForEvent('download');await quarantines.getByRole('button',{name:'Export preserved unreadable recovery and receipt',exact:true}).click();const opaqueStream=await(await opaqueDownload).createReadStream(),opaqueChunks=[];for await(const chunk of opaqueStream)opaqueChunks.push(chunk);const opaque=JSON.parse(Buffer.concat(opaqueChunks).toString());expect(opaque.raw).toBe(raw);expect(opaque.receipt.missingProvenance).toBe(true);
 const publicRead=await page.evaluate(async id=>(await fetch(`/api/workspaces/${id}`)).json(),id);expect(JSON.stringify(publicRead)).not.toContain(raw);expect(publicRead).not.toHaveProperty('generationRecoveryQuarantines');
 expect(providers).toBe(2);expect(work.computationRuns).toHaveLength(34);expect(work.state.sequence).toBe(originalSequence);expect(errors).toEqual([]);
 const reopened=await createWorkspacePersistence({directory:testInfo.outputPath('controlled-workspace')}).load();expect(reopened.workspaces[id].computationRuns.find(run=>run.id===originalId).recoveryArchive).toEqual(archived);expect(reopened.workspaces[id].generationRecoveryQuarantines[0].raw).toBe(raw);
});
