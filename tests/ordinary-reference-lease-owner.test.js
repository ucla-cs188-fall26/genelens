import test from 'node:test';
import assert from 'node:assert/strict';
import {createOrdinaryReferenceLeaseOwner} from '../shared/ordinary-reference-lease-owner.js';
import {ordinaryTranscriptRequestIdentity,localReferenceRequestIdentities} from '../shared/transcript-reference.js';
import {createReferenceSequenceStore} from '../shared/reference-sequence-store.js';
const state={genome:'hg38',chrom:'chr1',start:20,reference:'N'.repeat(20),sequence:'N'.repeat(20)},source={provider:'UCSC',assembly:'hg38',hubUrl:null,version:null};
const a={id:'A',exons:[{start:0,end:20}]},b={id:'B',exons:[{start:40,end:60}]};
const identity=models=>ordinaryTranscriptRequestIdentity(localReferenceRequestIdentities({state,owner:'workspace',domain:'project',models}).transcript);
const flush=async()=>{for(let index=0;index<60;index++)await Promise.resolve();};
const query={source,genome:'hg38',chrom:'chr1',purpose:'transcript-flank',consumerId:'ordinary'};
function fake(){
 const owner=createOrdinaryReferenceLeaseOwner(),records=[];let live=true,epoch=0;
 const acquire=input=>{
  let yes,thenCalls=0;const ready=new Promise(resolve=>{yes=resolve;}),originalThen=ready.then.bind(ready);ready.then=(...args)=>{thenCalls++;return originalThen(...args);};
  const record={input,released:false,finish:yes,get thenCalls(){return thenCalls;},lease:{ready,release(){record.released=true;yes({status:'unavailable'});}}};records.push(record);return record.lease;
 };
 const open=(models,intervals=[{start:0,end:20}])=>{const captured=epoch;return owner.open({identity:identity(models),isCurrent:()=>live&&epoch===captured,acquire,query,intervals});};
 return {owner,records,open,acquire,replaceSource:()=>{epoch++;},retire:()=>{live=false;}};
}
test('growth transfers one physical handle, cancels every obsolete wait, and retains no per-generation promise reactions',async()=>{
 const f=fake();try{
  let generation=f.open([a]),lease=generation.acquire({start:0,end:20});
  for(let index=0;index<40;index++){
   const old=generation,pending=old.ready(lease);
   generation=f.open([a,b]);
   await assert.rejects(pending,{name:'AbortError'});
   assert.equal(old.isCurrent(),false);
   assert.equal(generation.acquire({start:0,end:20}),lease);
  }
  assert.equal(f.records.length,1);assert.equal(f.records[0].thenCalls,1);
  assert.equal(f.records[0].input.signal.aborted,false);assert.equal(f.records[0].released,false);
 }finally{f.owner.dispose();}
 assert.equal(f.records[0].input.signal.aborted,true);assert.equal(f.records[0].released,true);
});
test('old generation failure and late completion cannot release or qualify the transferred live lease',async()=>{
 const f=fake();try{
  const old=f.open([a]),lease=old.acquire({start:0,end:20}),pending=old.ready(lease);
  const next=f.open([a,b]);next.acquire({start:0,end:20});
  await assert.rejects(pending,{name:'AbortError'});
  old.fail();assert.equal(f.records[0].input.signal.aborted,false);
  const ready=next.ready(lease);f.records[0].finish({status:'ready'});
  assert.equal((await ready).status,'ready');assert.equal(old.isCurrent(),false);assert.equal(next.isCurrent(),true);
  f.replaceSource();assert.equal(next.isCurrent(),false);
  f.open([a,b]);assert.equal(f.records[0].input.signal.aborted,true,'same-value source replacement still retires captured authority');
 }finally{f.owner.dispose();}
});
test('malformed serialized identities fail closed even on first open and retire an unprovable prior owner',()=>{
 for(const malformed of ['{}','null','[]','{"models":{}}','{"models":[{}]}']){
  const f=fake();try{
   assert.throws(()=>f.owner.open({identity:malformed,isCurrent:()=>true,acquire:f.acquire,query,intervals:[]}),TypeError);
   f.open([a]).acquire({start:0,end:20});
   assert.throws(()=>f.owner.open({identity:malformed,isCurrent:()=>true,acquire:f.acquire,query,intervals:[]}),TypeError);
   assert.equal(f.records[0].input.signal.aborted,true);
  }finally{f.owner.dispose();}
 }
});
test('prototype toJSON hooks disable handover without invoking prototype accessors',()=>{
 const f=fake(),serialized=identity([a]);let getters=0;
 try{
  f.open([a]).acquire({start:0,end:20});
  Object.defineProperty(Object.prototype,'toJSON',{configurable:true,get(){getters++;return ()=>({});}});
  const next=f.owner.open({identity:serialized,isCurrent:()=>true,acquire:f.acquire,query,intervals:[{start:0,end:20}]});
  next.acquire({start:0,end:20});
  assert.equal(getters,0);assert.equal(f.records[0].input.signal.aborted,true);
 }finally{delete Object.prototype.toJSON;f.owner.dispose();}
});
test('removal, changed model content and retired source cannot transfer physical ownership',()=>{
 for(const reason of ['shrink','content','source']){
  const f=fake();try{
   f.open([a,b]).acquire({start:0,end:20});
   if(reason==='source'){f.retire();assert.throws(()=>f.open([a,b]),{name:'AbortError'});}
   else f.open(reason==='shrink'?[a]:[a,{...b,version:'new'}]);
   assert.equal(f.records[0].input.signal.aborted,true,reason);
  }finally{f.owner.dispose();}
 }
});
test('an earlier missing interval can fail without canceling still-required unused old coverage',async()=>{
 const f=fake();try{
  const old=f.open([a],[{start:40,end:60}]);old.acquire({start:40,end:60});
  const next=f.open([a,b],[{start:0,end:20},{start:40,end:60}]);next.acquire({start:0,end:20});
  assert.equal(f.records.length,2);assert.equal(f.records[0].input.signal.aborted,false);
  next.fail();
  assert.equal(next.isCurrent(),false);assert.equal(f.records[1].input.signal.aborted,true);
  assert.equal(f.records[0].input.signal.aborted,false,'a failed new generation cannot discard current retained overlap');
  const retry=f.open([a,b],[{start:0,end:20},{start:40,end:60}]);
  assert.equal(retry.acquire({start:40,end:60}),f.records[0].lease);
 }finally{f.owner.dispose();}
 assert.ok(f.records.every(record=>record.released));
});
for(const quota of [false,true])test('actual store overlap handover '+(quota?'preserves old demand when successor preflight refuses':'subscribes successor before releasing old physical demand'),async()=>{
 const owner=createOrdinaryReferenceLeaseOwner(),records=[];
 const store=createReferenceSequenceStore({actorId:'actor',sessionToken:{},maxConsumers:quota?1:64,request:input=>new Promise((resolve,reject)=>{records.push({input,resolve});input.signal.addEventListener('abort',()=>reject(new DOMException('retired','AbortError')),{once:true});})});
 const open=(models,intervals)=>owner.open({identity:identity(models),isCurrent:()=>true,acquire:input=>store.acquire(input),query,intervals});
 try{
  let generation=open([a],[{start:0,end:20}]);generation.acquire({start:0,end:20});await flush();
  assert.equal(records.length,1);
  generation=open([a,b],[{start:0,end:60}]);
  if(quota){assert.throws(()=>generation.acquire({start:0,end:60}),/snapshot budget/);assert.equal(records[0].input.signal.aborted,false);assert.equal(store.stats().consumers,1);}
  else{
   const lease=generation.acquire({start:0,end:60});await flush();
   assert.equal(records[0].input.signal.aborted,false);assert.equal(store.stats().consumers,1);
   assert.deepEqual(records.map(record=>[record.input.start,record.input.end]),[[0,20],[20,60]]);
   for(const record of records)record.resolve({genome:'hg38',chrom:'chr1',start:record.input.start,end:record.input.end,sequence:'A'.repeat(record.input.end-record.input.start),source:'UCSC',sourceVersion:'v1'});
   assert.equal((await generation.ready(lease)).status,'ready');
   assert.equal(lease.coverage().sequence,'A'.repeat(60));
  }
 }finally{owner.dispose();store.dispose();await flush();assert.equal(store.stats().consumers,0);assert.equal(store.stats().reservedSnapshotBytes,0);assert.equal(store.stats().pending,0);}
});
