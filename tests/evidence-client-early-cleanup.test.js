import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchEvidenceProgress} from '../src/evidence-progress-client.js';
const args={intent:{id:'genes',source:'UCSC',sourceTrack:'provider',catalogId:'catalog',assembly:'hg38'},assembly:'hg38',chrom:'chr1',tile:{start:0,end:16}};
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
async function fixture(fetcher,run){const original=globalThis.fetch;globalThis.fetch=fetcher;try{await run();}finally{globalThis.fetch=original;}}
test('settled fetch refusal with no acquired body confirms no native allocation',()=>fixture(async()=>{throw TypeError('physical failure');},async()=>{
 const receipts=[];await assert.rejects(fetchEvidenceProgress({...args,onReaderCleanup:r=>receipts.push(r)}),e=>e.transportFailure===true);
 assert.deepEqual(receipts,[{status:'confirmed',reason:'no-body'}]);
}));
test('HTTP error remains prompt while cleanup is held and confirms only actual cancellation fulfillment',async()=>{
 let resolveCancel,cancels=0;const receipts=[];
 await fixture(async()=>({ok:false,status:503,headers:new Headers(),body:{cancel(){cancels++;return new Promise(resolve=>resolveCancel=resolve);}}}),async()=>{
  await assert.rejects(fetchEvidenceProgress({...args,onReaderCleanup:r=>receipts.push(r)}),e=>e.status===503);
  assert.equal(cancels,1);assert.deepEqual(receipts,[]);resolveCancel();await flush();
  assert.deepEqual(receipts,[{status:'confirmed',reason:'cancel-fulfilled'}]);
 });
});
test('rejected early cancellation is unconfirmed and never changes original HTTP error',()=>fixture(async()=>({ok:false,status:429,headers:new Headers(),body:{cancel:()=>Promise.reject(Error('private native detail'))}}),async()=>{
 const receipts=[];await assert.rejects(fetchEvidenceProgress({...args,onReaderCleanup:r=>receipts.push(r)}),e=>e.status===429);await flush();
 assert.deepEqual(receipts,[{status:'unconfirmed',reason:'cancel-rejected'}]);
}));
test('invalid framing headers before reader acquisition cancel unconsumed native body exactly once',()=>fixture(async()=>({ok:true,headers:new Headers({'content-type':'application/json'}),body:{getReader(){assert.fail('invalid header must not acquire reader');},cancel:async()=>{}}}),async()=>{
 const receipts=[];await assert.rejects(fetchEvidenceProgress({...args,onReaderCleanup:r=>receipts.push(r)}));await flush();
 assert.deepEqual(receipts,[{status:'confirmed',reason:'cancel-fulfilled'}]);
}));
test('late retired response cleanup and failing observers cannot publish or spawn rejection',async()=>{
 let resolveFetch,current=true;const receipts=[],failures=[];
 await fixture(()=>new Promise(resolve=>resolveFetch=resolve),async()=>{
  const pending=fetchEvidenceProgress({...args,isCurrent:()=>current,onRoot:()=>assert.fail('retired root'),onReaderCleanup:r=>{receipts.push(r);return Promise.reject(Error('observer detail'));},onCleanupObserverFailure:r=>failures.push(r)});
  current=false;resolveFetch({ok:true,body:{cancel:async()=>{}}});await assert.rejects(pending,{name:'AbortError'});await flush();
  assert.deepEqual(receipts,[{status:'confirmed',reason:'cancel-fulfilled'}]);assert.deepEqual(failures,[{code:'CLEANUP_OBSERVER_FAILED'}]);
 });
});
