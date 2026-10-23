import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
import {createEvidenceSharedReader} from '../src/evidence-shared-reader.js';
import {evidenceWireResponse} from './helpers/evidence-wire-response.js';
import {fetchEvidenceProgress} from '../src/evidence-progress-client.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const reservation={readers:1,transientBytes:8192,retainedBytes:65536,rowSlots:256,keySlots:1024};
const intent={id:'a',catalogId:'catalog',sourceTrack:'provider',assembly:'hg38',source:'UCSC',kind:'genes'};
const input=(patch={})=>({intent,assembly:'hg38',chrom:'chr1',tile:{start:0,end:16},...patch});
const flush=async()=>{for(let i=0;i<80;i++)await Promise.resolve();};
function fixture(readers=1){
 const sessionToken={};let live=true;
 const ledger=createEvidenceResourceLedger({actorId:'actor',sessionToken,isCurrent:()=>live,capacity:Object.fromEntries(Object.entries(reservation).map(([k,v])=>[k,v*readers])),foregroundReserve:zero});
 const factory=()=>createEvidenceSharedReader({actorId:'actor',sessionToken,isCurrent:()=>live,resourceLedger:ledger,resourcePolicy:{reservation,priority:'evidence'}});
 return {ledger,factory,sessionToken,retire(){live=false;ledger.dispose();}};
}
async function transport(run,fetcher){const old=globalThis.fetch;globalThis.fetch=fetcher;try{await run();}finally{globalThis.fetch=old;}}
test('actual strict reader admits before fetch, aliases share one stream and retain independent result pins',async()=>{
 const f=fixture(),factory=f.factory();let calls=0;const roots=[];
 await transport(async()=>{
  const a=factory.acquire(input({onRoot:(page,ownership)=>roots.push(ownership.retain())})),b=factory.acquire(input({intent:{...intent,id:'b'}}));
  const [left,right]=await Promise.all([a.ready,b.ready]);assert.equal(calls,1);assert.equal(left.features,right.features);assert.equal(right.id,'b');
  assert.equal(f.ledger.diagnostics().used.readers,0);assert.ok(f.ledger.diagnostics().used.retainedBytes>0);
  const result=a.takeResultOwnership();assert.ok(result);assert.equal(a.takeResultOwnership(),null);
  b.release();a.release();factory.dispose();const cacheFork=result.retain();result.release();cacheFork.release();
  for(const owner of roots)owner.release();assert.deepEqual(f.ledger.diagnostics().used,zero);
 },async url=>{calls++;assert.equal(f.ledger.diagnostics().used.readers,1);return evidenceWireResponse(url,{sourceVersion:'v1',features:[{id:'x',start:1,end:2}]},{sourceTrack:'provider'});});
});

test('reader admission notifies a readded observer once plus its explicit initial subscription callback',async()=>{
 const f=fixture(),factory=f.factory();let notifications=0,atFetch=null,remove,readded=false,lease;
 await transport(async()=>{
  try{
   lease=factory.acquire(input());
   const observe=()=>{if(!remove)return;notifications++;if(!readded){readded=true;remove();remove=lease.subscribeResource(observe);}};
   remove=lease.subscribeResource(observe); // Existing immediate callback remains part of the API.
   await lease.ready;
   assert.equal(atFetch,2,'one admission event plus explicit resubscribe initial callback, not an extra live-Set visit');
  }finally{remove?.();lease?.release();factory.dispose();assert.deepEqual(f.ledger.diagnostics().used,zero);}
 },async url=>{atFetch=notifications;return evidenceWireResponse(url,{features:[],sourceVersion:'v1'},{sourceTrack:'provider'});});
});
test('two factories never falsely share ledger charge, last waiting release never starts fetch',async()=>{
 const f=fixture(),first=f.factory(),second=f.factory();let calls=0,resolveFirst;
 await transport(async()=>{
  const a=first.acquire(input());await flush();assert.equal(calls,1);
  const b=second.acquire(input());assert.equal(b.snapshot().status,'waiting');assert.equal(f.ledger.diagnostics().waiting,1);
  b.release();await assert.rejects(b.ready,{name:'AbortError'});resolveFirst();await a.ready;
  assert.equal(calls,1);a.release();first.dispose();second.dispose();assert.deepEqual(f.ledger.diagnostics().used,zero);
 },url=>{calls++;return new Promise(resolve=>resolveFirst=()=>resolve(evidenceWireResponse(url,{features:[],sourceVersion:'v1'},{sourceTrack:'provider'})));});
});
test('held native cancellation keeps retiring decoder charge until real cleanup then admits replacement',async()=>{
 const f=fixture(),factory=f.factory();let calls=0,finishCancel;
 await transport(async()=>{
  const a=factory.acquire(input());await flush();a.release();await assert.rejects(a.ready,{name:'AbortError'});
  const b=factory.acquire(input());await flush();assert.equal(calls,1);assert.equal(b.snapshot().status,'waiting');assert.equal(f.ledger.diagnostics().retiring,1);
  finishCancel();await flush();assert.equal(calls,2);await b.ready;b.release();factory.dispose();assert.deepEqual(f.ledger.diagnostics().used,zero);
 },async url=>{if(++calls===1)return {ok:true,headers:new Headers({'content-type':'application/x-ndjson','x-biolens-evidence-stream':'held'}),body:{getReader:()=>({read:()=>new Promise(()=>{}),cancel:()=>new Promise(resolve=>finishCancel=resolve),releaseLock(){}})}};return evidenceWireResponse(url,{features:[],sourceVersion:'v1'},{sourceTrack:'provider'});});
});
test('foreign ledger injection refuses before fetch or charge and actor retirement denies payload forks',async()=>{
 const f=fixture();assert.throws(()=>createEvidenceSharedReader({actorId:'foreign',sessionToken:f.sessionToken,resourceLedger:f.ledger,resourcePolicy:{reservation,priority:'evidence'}}));assert.deepEqual(f.ledger.diagnostics().used,zero);
 const factory=f.factory();await transport(async()=>{const lease=factory.acquire(input());await lease.ready;const pin=lease.takeResultOwnership();factory.dispose();f.retire();assert.throws(()=>pin.retain(),{name:'AbortError'});pin.release();assert.deepEqual(f.ledger.diagnostics().used,zero);},async url=>evidenceWireResponse(url,{features:[],sourceVersion:'v1'},{sourceTrack:'provider'}));
});

test('late alias between confirmed cleanup and request settlement forks prefunded root without a new reservation',async()=>{
 const f=fixture();let releaseResult,decoded;const gate=new Promise(resolve=>releaseResult=resolve);
 const factory=createEvidenceSharedReader({actorId:'actor',sessionToken:f.sessionToken,resourceLedger:f.ledger,resourcePolicy:{reservation,priority:'evidence'},request:async options=>{decoded=await fetchEvidenceProgress(options);await gate;return decoded;}});
 const observations=[];
 await transport(async()=>{
  const a=factory.acquire(input());await flush();assert.ok(decoded);assert.equal(f.ledger.diagnostics().used.readers,0);
  const b=factory.acquire(input({intent:{...intent,id:'late'},onRoot:(root,owner)=>observations.push(owner.retain())}));await flush();assert.equal(b.shared,true);assert.equal(observations.length,1);
  releaseResult();await Promise.all([a.ready,b.ready]);a.release();b.release();factory.dispose();
  assert.ok(f.ledger.diagnostics().used.retainedBytes>0);observations[0].release();assert.deepEqual(f.ledger.diagnostics().used,zero);
 },async url=>evidenceWireResponse(url,{features:[],sourceVersion:'v1'},{sourceTrack:'provider'}));
});

test('resource refusal stays explicit per alias and cannot fetch an oversized reservation',async()=>{
 const f=fixture();let fetches=0;
 const factory=createEvidenceSharedReader({actorId:'actor',sessionToken:f.sessionToken,resourceLedger:f.ledger,resourcePolicy:{reservation:{...reservation,retainedBytes:reservation.retainedBytes+1},priority:'evidence'}});
 await transport(async()=>{const lease=factory.acquire(input());const states=[];lease.subscribeResource(state=>states.push(state.status));assert.equal(lease.snapshot().status,'refused');await assert.rejects(lease.ready,{name:'ResourceLimitError'});assert.ok(states.includes('refused'));assert.equal(fetches,0);assert.deepEqual(f.ledger.diagnostics().used,zero);factory.dispose();},async()=>{fetches++;assert.fail('refused stream fetched');});
});

test('waiting intent captures source and interval before caller mutation and emits later admission',async()=>{
 const f=fixture(),factory=f.factory();
 const blocker=f.ledger.request({key:'blocking-test-owner',subscriber:{},priority:'evidence',reservation});await blocker.ready;
 const mutable=input({intent:{...intent},tile:{start:0,end:16}}),states=[];let requested;
 await transport(async()=>{
  const lease=factory.acquire(mutable);lease.subscribeResource(s=>states.push(s.status));
  mutable.intent.catalogId='other';mutable.tile.end=200;
  blocker.release();blocker.finish();await lease.ready;
  assert.equal(requested.searchParams.get('id'),'catalog');assert.equal(requested.searchParams.get('end'),'16');
  assert.ok(states.includes('waiting'));assert.ok(states.includes('admitted'));lease.release();factory.dispose();assert.deepEqual(f.ledger.diagnostics().used,zero);
 },async url=>{requested=new URL(url,'http://fixture');return evidenceWireResponse(url,{features:[],sourceVersion:'v1'},{sourceTrack:'provider'});});
});

test('actual HTTP rejection cannot free admission while native body cancellation is still held',async()=>{
 const f=fixture(),factory=f.factory();let finishCancel,calls=0;
 await transport(async()=>{
  const a=factory.acquire(input());await assert.rejects(a.ready,e=>e.status===503);
  const b=factory.acquire(input());await flush();assert.equal(calls,1);assert.equal(b.snapshot().status,'waiting');
  finishCancel();await b.ready;assert.equal(calls,2);b.release();factory.dispose();assert.deepEqual(f.ledger.diagnostics().used,zero);
 },async url=>{if(++calls===1)return {ok:false,status:503,headers:new Headers(),body:{cancel:()=>new Promise(resolve=>finishCancel=resolve)}};return evidenceWireResponse(url,{features:[],sourceVersion:'v1'},{sourceTrack:'provider'});});
});

test('one alias cancellation preserves native reader; actor retirement denies forks without early decoder refund',async()=>{
 const f=fixture(),factory=f.factory();let cancelCount=0,finishCancel,rootOwner;
 await transport(async()=>{
  const a=factory.acquire(input()),b=factory.acquire(input({intent:{...intent,id:'b'},onRoot:(_,owner)=>rootOwner=owner.retain()}));await flush();assert.ok(rootOwner);
  a.release();await assert.rejects(a.ready,{name:'AbortError'});assert.equal(cancelCount,0);
  f.retire();factory.dispose();await assert.rejects(b.ready,{name:'AbortError'});assert.equal(cancelCount,1);
  assert.equal(f.ledger.diagnostics().used.readers,1);assert.throws(()=>rootOwner.retain(),{name:'AbortError'});rootOwner.release();
  finishCancel();await flush();assert.deepEqual(f.ledger.diagnostics().used,zero);
 },async url=>{
  const encoded=await evidenceWireResponse(url,{features:[],sourceVersion:'v1'},{sourceTrack:'provider'}).text();const firstLine=new TextEncoder().encode(encoded.slice(0,encoded.indexOf('\n')+1));let read=0;
  return {ok:true,headers:new Headers({'content-type':'application/x-ndjson','x-biolens-evidence-stream':'fixture'}),body:{getReader:()=>({read:()=>++read===1?Promise.resolve({done:false,value:firstLine}):new Promise(()=>{}),cancel(){cancelCount++;return new Promise(resolve=>finishCancel=resolve);},releaseLock(){}})}};
 });
});
