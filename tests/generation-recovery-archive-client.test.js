import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {installGenerationRecoveryRoutes} from '../server/generation-recovery-routes.js';
import {createWorkspacePersistence} from '../server/workspace-persistence.js';
import {initialState,applyAction} from '../shared/model.js';
import {canonicalInput,inputHash} from '../shared/analysis-run.js';
import {prepareGenerationSubmission,saveGenerationSubmission,readGenerationSubmissions,archiveGenerationSubmission,executeGenerationSubmission,quarantineGenerationRecovery,generationSubmissionRaw,archivedGenerationResult} from '../shared/generation-submission.js';

const identity={userId:'archive-actor',workspaceId:'archive-workspace'};
function store(){const entries=new Map();return {entries,getItem:key=>entries.get(key)??null,setItem:(key,value)=>entries.set(key,value)};}
async function fixture(){
 const storage=store(),state=applyAction(initialState(),{id:'original-source',type:'load',payload:{genome:'custom',chrom:'original-A',start:100,sequence:'ACGTACGT'}}),runs=new Map(),quarantines=new Map(),calls=[];
 const prepare=async(name,status='prepared')=>{const record=await prepareGenerationSubmission({...identity,state,input:{modelId:'model-original',function:name,maxTokens:100,temperature:0},authorization:{trigger:'user'},storage});await saveGenerationSubmission(record,storage);if(status!=='prepared')await saveGenerationSubmission({...record,status},storage);return readGenerationSubmissions(identity,storage).find(item=>item.manifest.id===record.manifest.id);};
 const addLedger=record=>runs.set(record.manifest.id,{id:record.manifest.id,userId:identity.userId,workspaceId:identity.workspaceId,action:'generation',provider:'local-generation',status:'completed',input:record.input,inputHash:record.manifest.inputHash,output:{sequence:'TTAACC'},updatedAt:1});
 const ledgerState=async()=>{const ledger=[...runs.values()].map(run=>({id:run.id,status:run.status,inputHash:run.inputHash,preparationSha256:run.recoveryArchive?.receipt.preparationSha256??null}));return {schema:1,actorId:identity.userId,workspaceId:identity.workspaceId,ledger,ledgerSha256:await inputHash(ledger)};};
 const request=async(url,body)=>{
  calls.push({url,body});
  if(url.endsWith('/generation-recovery-state'))return ledgerState();
  if(url.endsWith('/generation-recovery-archive')){
   const run=runs.get(body.preparation.manifest.id);assert.ok(run);assert.equal(body.preparationSha256,await inputHash(body.preparation));
   if(run.recoveryArchive){assert.equal(canonicalInput(body.preparation),canonicalInput(run.recoveryArchive.preparation));return structuredClone(run.recoveryArchive);}
   const receipt={schema:1,kind:'generation-terminal-adoption',id:'archive-receipt',actorId:identity.userId,workspaceId:identity.workspaceId,runId:run.id,preparationSha256:body.preparationSha256,inputHash:run.inputHash,status:run.status,archivedAt:'2026-10-20T00:00:00.000Z',provenance:'client-preparation-recorded-not-reference-certified'};
   run.recoveryArchive={preparation:structuredClone(body.preparation),receipt};return structuredClone(run.recoveryArchive);
  }
  if(url.endsWith('/generation-recovery-quarantines')){
   const state=await ledgerState(),receipt={schema:1,kind:'generation-journal-quarantine',id:body.requestId,actorId:identity.userId,workspaceId:identity.workspaceId,rawSha256:body.rawSha256,ledgerSha256:body.ledgerSha256,archivedAt:'2026-10-20T00:00:00.000Z',missingProvenance:true,unknownRunIds:[]};
   const entry={raw:body.raw,ledger:state.ledger,receipt};quarantines.set(body.requestId,entry);return structuredClone(entry);
  }
  if(url.includes('/generation-recovery-quarantines/'))return structuredClone(quarantines.get(url.split('/').at(-1)));
  const run=runs.get(url.split('/').at(-1));if(!run)throw Object.assign(Error('not found'),{status:404});return structuredClone(run);
 };
 return {storage,state,runs,calls,quarantines,prepare,addLedger,request,ledgerState};
}

test('terminal adoption retains exact original source and frees active capacity beyond32 lifetime requests',async()=>{
 const f=await fixture();
 for(let index=0;index<35;index++){
  const record=await f.prepare('objective-'+index,'acknowledged');f.addLedger(record);
  const outcome=await archiveGenerationSubmission(record,{storage:f.storage,request:f.request});
  assert.deepEqual(outcome.records,[]);assert.equal(readGenerationSubmissions(identity,f.storage).length,0);
  const remote=f.runs.get(record.manifest.id),{recoveryEpoch,...immutable}=record;assert.deepEqual(remote.recoveryArchive.preparation,immutable);assert.equal(remote.recoveryArchive.preparation.manifest.source.sequence,f.state.sequence);
  const restored=await archivedGenerationResult(remote,identity);assert.equal(restored.manifest.id,record.manifest.id);assert.deepEqual(restored.manifest.source,record.manifest.source);assert.equal(restored.sequence,'TTAACC');
 }
 assert.equal(f.runs.size,35);assert.equal(f.calls.some(call=>call.url.endsWith('/generate')),false);
});

test('archive epoch retires stale saves but freshly reread unresolved identities can reconcile without reexecution',async()=>{
 const f=await fixture(),a=await f.prepare('archive','acknowledged'),b=await f.prepare('unknown','dispatched');f.addLedger(a);f.addLedger(b);
 await archiveGenerationSubmission(a,{storage:f.storage,request:f.request});
 await assert.rejects(saveGenerationSubmission({...b,status:'acknowledged'},f.storage),/another tab/);
 let posts=0;await assert.rejects(executeGenerationSubmission(b,{request:async(url,body)=>{if(body)posts++;return f.request(url,body);},save:record=>saveGenerationSubmission(record,f.storage),allowSubmit:true}),/another tab/);assert.equal(posts,0);
 const current=readGenerationSubmissions(identity,f.storage).find(record=>record.manifest.id===b.manifest.id);assert.notEqual(current.recoveryEpoch,b.recoveryEpoch);assert.deepEqual(current.manifest,b.manifest);assert.deepEqual(current.authorization,b.authorization);
 const outcome=await executeGenerationSubmission(current,{request:f.request,save:record=>saveGenerationSubmission(record,f.storage)});assert.equal(outcome.record.status,'acknowledged');assert.equal(outcome.result.manifest.id,b.manifest.id);
});

test('archive refuses unresolved, foreign, missing/different receipt and changed epoch without deleting local recovery',async()=>{
 const f=await fixture(),a=await f.prepare('original','acknowledged'),b=await f.prepare('prepared');f.addLedger(a);
 const raw=generationSubmissionRaw(identity,f.storage);
 await assert.rejects(archiveGenerationSubmission(b,{storage:f.storage,request:f.request}),/Only acknowledged/);assert.equal(generationSubmissionRaw(identity,f.storage),raw);
 for(const patch of [{actorId:'foreign'},{workspaceId:'foreign'},{preparationSha256:'0'.repeat(64)},{status:'unknown'}]){
  await assert.rejects(archiveGenerationSubmission(a,{storage:f.storage,request:async(url,body)=>{const response=await f.request(url,body);return url.endsWith('/generation-recovery-archive')?{...response,receipt:{...response.receipt,...patch}}:response;}}),/receipt/);assert.equal(generationSubmissionRaw(identity,f.storage),raw);
 }
 await assert.rejects(archiveGenerationSubmission(a,{storage:f.storage,request:async()=>{throw Error('persistence failed');}}),/persistence failed/);assert.equal(generationSubmissionRaw(identity,f.storage),raw);
 await assert.rejects(archiveGenerationSubmission(a,{storage:f.storage,request:f.request,isCurrent:()=>false}),/context changed/);assert.equal(generationSubmissionRaw(identity,f.storage),raw);
 await assert.rejects(archiveGenerationSubmission(a,{storage:f.storage,request:async(url,body)=>{const response=await f.request(url,body);if(body){response.receipt.status='failed';f.runs.get(a.manifest.id).recoveryArchive.receipt.status='failed';}return response;}}),/Durable original preparation/);assert.equal(generationSubmissionRaw(identity,f.storage),raw);
 await assert.rejects(archivedGenerationResult(f.runs.get(a.manifest.id),{...identity,userId:'foreign'}),/Unrecognized/);
});

test('archive late verification cannot overwrite an unrelated newer journal mutation or prune another unresolved run',async()=>{
 const f=await fixture(),a=await f.prepare('original','acknowledged'),b=await f.prepare('unknown','dispatched');f.addLedger(a);
 let modified=false;
 const request=async(url,body)=>{const result=await f.request(url,body);if(!body&&!modified){modified=true;const raw=JSON.parse(generationSubmissionRaw(identity,f.storage));raw.epoch='newer-epoch';raw.records=raw.records.map(record=>({...record,recoveryEpoch:'newer-epoch'}));f.storage.setItem([...f.storage.entries.keys()][0],JSON.stringify(raw));}return result;};
 await assert.rejects(archiveGenerationSubmission(a,{storage:f.storage,request}),/changed during archival/);
 assert.deepEqual(readGenerationSubmissions(identity,f.storage).map(record=>record.manifest.id),[a.manifest.id,b.manifest.id]);
});

test('opaque quarantine verifies preservation and terminal ledger before resetting epoch; old legacy writes refuse',async()=>{
 const f=await fixture(),old=await f.prepare('old preparation'),[key]=f.storage.entries.keys(),raw='not parseable original recovery \uD800';f.storage.setItem(key,raw);
 const outcome=await quarantineGenerationRecovery(identity,{storage:f.storage,request:f.request});
 assert.equal(f.quarantines.size,1);assert.equal([...f.quarantines.values()][0].raw,raw);assert.equal(outcome.receipt.missingProvenance,true);assert.deepEqual(readGenerationSubmissions(identity,f.storage),[]);
 await assert.rejects(saveGenerationSubmission(old,f.storage),/another tab/);
 const next=await f.prepare('new deliberate objective');assert.notEqual(next.recoveryEpoch,old.recoveryEpoch);assert.equal(f.calls.some(call=>call.url.endsWith('/generate')),false);
});

test('unresolved ledger, malformed receipts, oversized raw, lost durable proof and quota failure retain opaque original',async()=>{
 for(const scenario of ['unknown','running','foreign','digest','opaque-proof','ledger-changed','storage-denied','oversize']){
  const f=await fixture(),record=await f.prepare('original'),[key]=f.storage.entries.keys(),raw=scenario==='oversize'?'x'.repeat(1_000_001):'CORRUPT ORIGINAL';f.storage.setItem(key,raw);
  if(['unknown','running'].includes(scenario)){f.addLedger(record);f.runs.get(record.manifest.id).status=scenario;}
  let stateReads=0;const request=async(url,body)=>{
   const result=await f.request(url,body);
   if(url.endsWith('/generation-recovery-state')&&++stateReads===2&&scenario==='ledger-changed'){f.addLedger(record);return f.ledgerState();}
   if(url.endsWith('/generation-recovery-quarantines')&&scenario==='foreign')result.receipt.actorId='foreign';
   if(url.endsWith('/generation-recovery-quarantines')&&scenario==='digest')result.receipt.rawSha256='0'.repeat(64);
   if(url.includes('/generation-recovery-quarantines/')&&scenario==='opaque-proof')result.raw='CHANGED';
   return result;
  };
  const storage=scenario==='storage-denied'?{getItem:f.storage.getItem,setItem(){throw Error('quota unavailable');}}:f.storage;
  await assert.rejects(quarantineGenerationRecovery(identity,{storage,request}),undefined,scenario);assert.equal(generationSubmissionRaw(identity,f.storage),raw,scenario);
 }
});

test('opaque quarantine exact raw CAS preserves newer content and requires actor-owned authenticated state',async()=>{
 const f=await fixture();await f.prepare('original');const [key]=f.storage.entries.keys();f.storage.setItem(key,'OLD CORRUPT');
 await assert.rejects(quarantineGenerationRecovery(identity,{storage:f.storage,request:async(url,body)=>{const result=await f.request(url,body);if(url.includes('/generation-recovery-quarantines/'))f.storage.setItem(key,'NEWER CORRUPT');return result;}}),/another tab/);
 assert.equal(f.storage.getItem(key),'NEWER CORRUPT');
 await assert.rejects(quarantineGenerationRecovery(identity,{storage:f.storage,request:async()=>({...await f.ledgerState(),actorId:'other'})}),/ledger does not match/);assert.equal(f.storage.getItem(key),'NEWER CORRUPT');
});

test('quarantine retry after durable preservation and changed terminal ledger uses a distinct bound identity',async()=>{
 const f=await fixture(),record=await f.prepare('original'),[key]=f.storage.entries.keys();f.storage.setItem(key,'UNREADABLE ORIGINAL');
 let reads=0;await assert.rejects(quarantineGenerationRecovery(identity,{storage:f.storage,request:async(url,body)=>{if(url.endsWith('/generation-recovery-state')&&++reads===2)f.addLedger(record);return f.request(url,body);}}),/ledger changed/i);
 assert.equal(f.storage.getItem(key),'UNREADABLE ORIGINAL');assert.equal(f.quarantines.size,1);
 const originalId=[...f.quarantines.keys()][0],original=structuredClone(f.quarantines.get(originalId));
 await quarantineGenerationRecovery(identity,{storage:f.storage,request:f.request});
 assert.equal(f.quarantines.size,2);assert.deepEqual(f.quarantines.get(originalId),original);assert.notEqual([...f.quarantines.keys()][1],originalId);
 assert.deepEqual(readGenerationSubmissions(identity,f.storage),[]);assert.equal(f.calls.some(call=>call.url.endsWith('/generate')),false);
});

test('lost adoption response remains retryable after another archival rotates operational epochs',async()=>{
 const f=await fixture(),a=await f.prepare('A','acknowledged'),b=await f.prepare('B','acknowledged');f.addLedger(a);f.addLedger(b);
 await assert.rejects(archiveGenerationSubmission(a,{storage:f.storage,request:async(url,body)=>{const response=await f.request(url,body);if(body)throw Error('adoption response lost');return response;}}),/response lost/);
 const original=structuredClone(f.runs.get(a.manifest.id).recoveryArchive);
 await archiveGenerationSubmission(b,{storage:f.storage,request:f.request});
 const current=readGenerationSubmissions(identity,f.storage).find(record=>record.manifest.id===a.manifest.id);assert.notEqual(current.recoveryEpoch,a.recoveryEpoch);
 await archiveGenerationSubmission(current,{storage:f.storage,request:f.request});
 assert.deepEqual(f.runs.get(a.manifest.id).recoveryArchive,original);assert.equal(Object.hasOwn(original.preparation,'recoveryEpoch'),false);assert.deepEqual(readGenerationSubmissions(identity,f.storage),[]);
});

test('client archive and opaque quarantine roundtrip through actual installed routes and durable persistence',async()=>{
 const f=await fixture(),record=await f.prepare('actual route original','acknowledged');f.addLedger(record);
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-generation-client-'));
 try{
  const work={id:identity.workspaceId,owner:identity.userId,state:f.state,initial:structuredClone(f.state),events:[],revision:0,computationRuns:[...f.runs.values()]},database={users:{[identity.userId]:{id:identity.userId}},sessions:{},workspaces:{[work.id]:work}},handlers=new Map();
  const persistence=createWorkspacePersistence({directory,getDatabase:()=>database});await persistence.load();await persistence.save({workspaceIds:[work.id]});
  installGenerationRecoveryRoutes({get:(url,...callbacks)=>handlers.set('GET '+url,callbacks.at(-1)),post:(url,...callbacks)=>handlers.set('POST '+url,callbacks.at(-1))},{authorize(){},limited(){},workspace:()=>work,transactRecoveryMetadata:persistence.transactRecoveryMetadata});
  const request=async(url,body)=>{
   const pathname='/api'+url,method=body===undefined?'GET':'POST';
   if(pathname===`/api/workspaces/${work.id}/computation-runs/${record.manifest.id}`)return structuredClone(work.computationRuns[0]);
   for(const [pattern,handler]of handlers){
    const [verb,route]=pattern.split(' '),names=[],expression=route.replace(/:([A-Za-z]+)/g,(_whole,name)=>{names.push(name);return '([^/]+)';}),match=pathname.match(new RegExp('^'+expression+'$'));
    if(verb===method&&match){let output;await handler({body,params:Object.fromEntries(names.map((name,index)=>[name,match[index+1]])),auth:{userId:identity.userId}},{json:value=>{output=value;}});return structuredClone(output);}
   }
   throw Error('Unexpected actual-route request');
  };
  await archiveGenerationSubmission(record,{storage:f.storage,request});assert.deepEqual(readGenerationSubmissions(identity,f.storage),[]);
  const committed=await createWorkspacePersistence({directory}).load();assert.equal(committed.workspaces[work.id].computationRuns[0].recoveryArchive.preparation.manifest.id,record.manifest.id);
  const [key]=f.storage.entries.keys();f.storage.setItem(key,'OPAQUE ACTUAL ROUTE ORIGINAL');
  const preserved=await quarantineGenerationRecovery(identity,{storage:f.storage,request});assert.equal(preserved.receipt.missingProvenance,true);
  const reopened=await createWorkspacePersistence({directory}).load();assert.equal(reopened.workspaces[work.id].generationRecoveryQuarantines[0].raw,'OPAQUE ACTUAL ROUTE ORIGINAL');assert.deepEqual(readGenerationSubmissions(identity,f.storage),[]);
 }finally{await fs.rm(directory,{recursive:true,force:true});}
});
