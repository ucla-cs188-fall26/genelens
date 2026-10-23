import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
import {createEvidenceSharedReader} from '../src/evidence-shared-reader.js';
import {evidenceWireResponse} from './helpers/evidence-wire-response.js';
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
