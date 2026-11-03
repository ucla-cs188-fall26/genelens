import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRecoveryEntry,enqueueRecovery,originalRecoveryRequest,orderedRecovery,updateRecovery,JOURNAL_LIMITS} from '../shared/recovery-journal.js';
import * as journal from '../src/recovery-journal.js';
import {setSyncPaused} from '../src/sync-pause.js';
import {createRecoveryRetryController} from '../shared/recovery-retry-controller.js';
import {parseImportInWorker} from '../src/parse-import-worker.js';
const request=(id='operation-a',revision=4)=>({workspaceId:'project',userId:'user',id,revision,type:'edit',payload:{start:0,end:1,sequence:'G'}});
test('retry joining an older drain preserves newer queued operations and its finite budget',async()=>{
 const previous=globalThis.localStorage,values=new Map(),identity={workspaceId:'joined-project',userId:'joined-user'};
 globalThis.localStorage={get length(){return values.size;},key:i=>[...values.keys()][i],getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
 let controller;
 try{
  let finish,dispatch;const started=new Promise(resolve=>dispatch=resolve),seen=[],timers=new Map();let timerId=0;
  const options={...identity,send:async item=>{seen.push(item);if(item.id==='first'){dispatch();await new Promise(resolve=>finish=resolve);}return {saved:true};}};
  journal.enqueue({...request('first'),...identity});const initial=journal.replay(options);await started;
  journal.enqueue({...request('second',5),...identity});
  controller=createRecoveryRetryController({run:()=>journal.replay(options),setTimer:(fn,delay)=>{timers.set(++timerId,{fn,delay});return timerId;},clearTimer:id=>timers.delete(id)});
  controller.notifyFailure({status:503});const first=timers.get(1);timers.delete(1);const joined=first.fn();
  finish();assert.equal((await initial).status,'pending');await joined;
  assert.deepEqual(controller.state(),{status:'waiting',attempt:1,nextDelay:2000});assert.equal(timers.size,1);
  assert.deepEqual(journal.list(identity).map(entry=>entry.request.id),['second']);
  const next=timers.get(2);timers.delete(2);await next.fn();
  assert.equal(controller.state().status,'idle');assert.equal(controller.state().attempt,2);
  assert.deepEqual(seen.map(item=>[item.id,item.revision]),[['first',4],['second',5]]);assert.equal(journal.list(identity).length,0);
 }finally{controller?.dispose();if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});
test('paused recovery retains queued requests and reconciles an in-flight acknowledgment before stopping',async()=>{
 const previous=globalThis.localStorage,values=new Map(),identity={workspaceId:'pause-project',userId:'pause-user'};
 globalThis.localStorage={get length(){return values.size;},key:i=>[...values.keys()][i],getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
 try{
  journal.enqueue({...request('first'),...identity});journal.enqueue({...request('second',5),...identity});setSyncPaused(identity,true);
  const seen=[],send=async item=>{seen.push(item);setSyncPaused(identity,true);return {saved:true};};
  assert.equal((await journal.replay({...identity,send})).status,'paused');assert.equal(seen.length,0);assert.equal(journal.list(identity).length,2);
  setSyncPaused(identity,false);const stopped=await journal.replay({...identity,send});assert.equal(stopped.status,'paused');assert.equal(stopped.acknowledged,1);
  assert.deepEqual(journal.list(identity).map(e=>e.request.id),['second']);assert.equal(seen[0].revision,4);
  setSyncPaused(identity,false);const done=await journal.replay({...identity,send:async item=>{seen.push(item);return {saved:true};}});assert.equal(done.status,'saved');assert.deepEqual(seen.map(e=>e.id),['first','second']);assert.equal(journal.list(identity).length,0);
 }finally{if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});
test('explicit editor retry restores the immutable request after presentation revisions only',()=>{
 const entries=enqueueRecovery([],request(),10),snapshot=structuredClone(entries);
 const retry=originalRecoveryRequest(entries,request('operation-a',8));
 assert.deepEqual(retry,request());assert.deepEqual(enqueueRecovery(entries,retry),entries);
 assert.throws(()=>originalRecoveryRequest(entries,{...request(),payload:{start:0,end:1,sequence:'T'}}),/different content/);
 assert.throws(()=>originalRecoveryRequest(entries,{...request(),type:'annotation'}),/different content/);
 assert.throws(()=>originalRecoveryRequest([updateRecovery(entries[0],{status:'conflict'})],request('operation-a',8)),/conflict/);
 for(const patch of [{workspaceId:'other'},{userId:'other'},{id:'other'}])assert.equal(originalRecoveryRequest(entries,{...request('operation-a',8),...patch}).revision,8);
 retry.payload.sequence='A';assert.deepEqual(entries,snapshot);
});
test('stored editor retry preserves parent while ordinary enqueue still rejects mutation',()=>{
 const previous=globalThis.localStorage,values=new Map();
 globalThis.localStorage={get length(){return values.size;},key:i=>[...values.keys()][i],getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
 try{
  journal.enqueue(request());assert.throws(()=>journal.enqueue(request('operation-a',8)),/different content/);
  const entry=journal.enqueue(request('operation-a',8),{reuseOriginalRequest:true});assert.deepEqual(entry.request,request());assert.equal(journal.list().length,1);
 }finally{if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});
test('journal keeps immutable parent revision and rejects reused ID with different content',()=>{
 let entries=enqueueRecovery([],request(),10);entries=enqueueRecovery(entries,request(),20);assert.equal(entries.length,1);
 assert.throws(()=>enqueueRecovery(entries,{...request(),revision:8}),/reused/);
 entries=enqueueRecovery(entries,request('operation-0',5),10);
 assert.deepEqual(orderedRecovery(entries).map(e=>e.request.revision),[4,5]);
 const conflict=updateRecovery(entries[0],{status:'conflict',error:'Overlapping edit'},30);
 assert.equal(conflict.request.revision,4);assert.equal(entries[0].status,'queued');
 const extra=createRecoveryEntry({...request(),token:'do not store',password:'never'},1);assert.equal(extra.request.token,undefined);
 assert.throws(()=>enqueueRecovery(Array.from({length:JOURNAL_LIMITS.entries},(_,index)=>createRecoveryEntry(request('x'+index),index)),request('overflow')),/full/);
});
test('replay retains network failures and conflicts, serializes requests and removes only acknowledged IDs',async()=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),values=new Map();
 globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index],getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
 try{
  journal.enqueue(request());journal.enqueue(request('later',5));
  const failed=await journal.replay({workspaceId:'project',userId:'user',send:async()=>{throw new Error('offline');}});
  assert.equal(failed.status,'pending');assert.equal(journal.list().length,2);
  const conflict=await journal.replay({workspaceId:'project',userId:'user',send:async()=>{throw Object.assign(new Error('overlap'),{status:409,conflict:{id:'c1'}});}});
  assert.equal(conflict.status,'conflict');assert.equal(journal.list()[0].request.revision,4);
  let calls=0;await journal.replay({workspaceId:'project',userId:'user',send:async()=>calls++});assert.equal(calls,0);
  assert.equal(journal.acknowledgeResolutions({id:'other',conflicts:[{status:'resolved',actor:'user',operationId:'operation-a'}]},'user'),0);
  assert.equal(journal.acknowledgeResolutions({id:'project',conflicts:[{status:'open',actor:'user',operationId:'operation-a'}]},'user'),0);
  assert.equal(journal.acknowledgeResolutions({id:'project',conflicts:[{status:'resolved',actor:'user',operationId:'operation-a'}]},'user'),1);
  const seen=[];const options={workspaceId:'project',userId:'user',send:async value=>{seen.push(value);await Promise.resolve();return {saved:true};}};
  const first=journal.replay(options),second=journal.replay(options);assert.equal(first,second);await first;
  assert.deepEqual(seen.map(item=>item.revision),[5]);assert.equal(journal.list().length,0);
  journal.enqueue(request('reviewed',6));
  assert.throws(()=>journal.archive(request('reviewed',6)),/reviewed conflict/);
  journal.update(request('reviewed',6),{status:'conflict',error:'Stale annotation'});
  journal.archive(request('reviewed',6));
  assert.equal(journal.list().length,0);
  const archived=[...values.entries()].find(([key])=>key.startsWith('biolens.recovery-archive.v1:'));
  assert.equal(JSON.parse(archived[1]).request.id,'reviewed');
 }finally{if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);else delete globalThis.localStorage;}
});
test('worker fallback validates imports and respects pre-cancelled input',async()=>{
 const result=await parseImportInWorker('>test\nACGT',{format:'fasta'});assert.equal(result.sequences[0].sequence,'ACGT');
 const controller=new AbortController();controller.abort();
 await assert.rejects(parseImportInWorker('>test\nACGT',{format:'fasta'},{signal:controller.signal}),{name:'AbortError'});
 await assert.rejects(parseImportInWorker('>test\nINVALID',{format:'fasta'}),/alphabet/);
});
test('cancelling an active import terminates its worker without accepting a late result',async()=>{
 const previous=globalThis.Worker;let instance;
 globalThis.Worker=class{constructor(){instance=this;}postMessage(message){this.message=message;}terminate(){this.terminated=true;}};
 try{
  const controller=new AbortController(),pending=parseImportInWorker('>test\nACGT',{format:'fasta'},{signal:controller.signal});
  controller.abort();await assert.rejects(pending,{name:'AbortError'});assert.equal(instance.terminated,true);
  instance.onmessage({data:{id:instance.message.id,result:{shouldNotBeAccepted:true}}});
 }finally{if(previous===undefined)delete globalThis.Worker;else globalThis.Worker=previous;}
});

for(const mode of ['saved','conflict','rejected'])test('original journal releases exact response only after '+mode+' receipt consumption',async()=>{const prior=globalThis.localStorage,values=new Map(),identity={workspaceId:'release-'+mode,userId:'user'};globalThis.localStorage={get length(){return values.size;},key:i=>[...values.keys()][i],getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};try{const original={...request('release-original',0),...identity},response=mode==='saved'?{workspace:{id:identity.workspaceId}}:Object.assign(Error('Original '+mode),{status:mode==='conflict'?409:400,workspace:{id:identity.workspaceId}}),seen=[];journal.enqueue(original);const result=await journal.replay({...identity,send:async body=>{assert.deepEqual(body,original);assert.equal(journal.list(identity).length,1);assert.equal(seen.length,0);if(mode!=='saved')throw response;return response;},releaseResponse:value=>{assert.equal(value,response);const rows=journal.list(identity);assert.equal(rows.length,mode==='saved'?0:1);if(rows.length)assert.equal(rows[0].status,mode);seen.push(value);}});assert.equal(seen.length,1);assert.equal(result.status,mode==='saved'?'saved':mode==='conflict'?'conflict':'pending');}finally{if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}});

for(const mode of ['remove-failure','update-failure'])test('original journal '+mode+' keeps returned native ACK cleanup separate from processing error',async()=>{const prior=globalThis.localStorage,values=new Map(),identity={workspaceId:'cleanup-'+mode,userId:'user'},failure=Error('Original storage '+mode),released=[],body={...request('original-cleanup',0),...identity};let failing=false;globalThis.localStorage={get length(){return values.size;},key:i=>[...values.keys()][i],getItem:k=>values.get(k)??null,setItem:(k,v)=>{if(failing&&mode==='update-failure')throw failure;values.set(k,String(v));},removeItem:k=>{if(failing&&mode==='remove-failure')throw failure;values.delete(k);}};try{journal.enqueue(body);const response={workspace:{id:identity.workspaceId},...(mode==='update-failure'?{conflict:{reason:'Original returned conflict'}}:{})};const pending=journal.replay({...identity,send:async()=>{failing=true;return response;},releaseResponse:value=>released.push(value)});if(mode==='update-failure')await assert.rejects(pending,error=>error===failure);else{const result=await pending;assert.equal(result.status,'pending');assert.equal(result.error,failure.message);assert.equal(journal.list(identity)[0].status,'queued');}assert.equal(released.filter(value=>value===response).length,1);assert.equal(released.filter(value=>value===failure).length,1);assert.equal(released[0],response);assert.equal(journal.list(identity).length,1);}finally{if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}});
