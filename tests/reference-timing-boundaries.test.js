import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchReferenceRegion} from '../src/reference-region-client.js';
import {createReferenceSequenceStore} from '../shared/reference-sequence-store.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {observeReferenceTiming} from '../shared/reference-timing-observer.js';

const source={provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},query={source,chrom:'chr1',start:0,end:4,purpose:'visible-sequence'};
const body={genome:'hg38',chrom:'chr1',start:0,end:4,sequence:'NGCN',source:'UCSC',tracks:[],warnings:[],fetchedAt:'2026-10-23T00:00:00Z'};
const encoded=new TextEncoder().encode(JSON.stringify(body));
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
const response=()=>new Response(JSON.stringify(body),{headers:{'content-type':'application/json'}});

test('actual C reader distinguishes fetch headers from clean body EOF and decode',async()=>{
 const original=globalThis.fetch,events=[],receipts=[];let stream;
 try{
  globalThis.fetch=async()=>new Response(new ReadableStream({start(controller){stream=controller;}}),{headers:{'content-type':'application/json'}});
  const pending=fetchReferenceRegion({...query,onTiming:event=>events.push(event),onValidatedResult:()=>events.push('validated'),onReaderCleanup:receipt=>receipts.push(receipt)});
  try{await flush();assert.deepEqual(events,['network-start'],'Headers/open body is not network-end or decode');}
  finally{stream.enqueue(encoded);stream.close();await pending;}
  assert.deepEqual(events,['network-start','network-end','decode-start','decode-end','validated']);assert.ok(events.every(value=>typeof value==='string'));assert.deepEqual(receipts,[{status:'confirmed',reason:'clean-eof'}]);
 }finally{globalThis.fetch=original;}
});
test('reentrant retirement at network-start prevents native fetch and confirms no-body cleanup',async()=>{
 const original=globalThis.fetch,receipts=[];let current=true,calls=0;
 try{globalThis.fetch=async()=>{calls++;return response();};await assert.rejects(fetchReferenceRegion({...query,isCurrent:()=>current,onTiming:event=>{if(event==='network-start')current=false;},onReaderCleanup:receipt=>receipts.push(receipt)}),{name:'AbortError'});assert.equal(calls,0);assert.deepEqual(receipts,[{status:'confirmed',reason:'no-body'}]);}
 finally{globalThis.fetch=original;}
});
test('reentrant retirement at decode-start cannot validate/publish, clean EOF still releases reader',async()=>{
 const original=globalThis.fetch,events=[],receipts=[];let current=true,published=0;
 try{globalThis.fetch=async()=>response();await assert.rejects(fetchReferenceRegion({...query,isCurrent:()=>current,onTiming:event=>{events.push(event);if(event==='decode-start')current=false;},onValidatedResult:()=>published++,onReaderCleanup:receipt=>receipts.push(receipt)}),{name:'AbortError'});assert.equal(published,0);assert.deepEqual(events,['network-start','network-end','decode-start']);assert.deepEqual(receipts,[{status:'confirmed',reason:'clean-eof'}]);}
 finally{globalThis.fetch=original;}
});
test('sync/async timing observer failure cannot fail exact source delivery or cleanup',async()=>{
 const original=globalThis.fetch;
 try{globalThis.fetch=async()=>response();for(const mode of ['throw','reject']){const events=[],receipts=[];const value=await fetchReferenceRegion({...query,onTiming:event=>{events.push(event);if(mode==='throw')throw Error('observer only');return Promise.reject(Error('observer only'));},onReaderCleanup:receipt=>receipts.push(receipt)});assert.deepEqual(value,body);assert.deepEqual(events,['network-start','network-end','decode-start','decode-end']);assert.deepEqual(receipts,[{status:'confirmed',reason:'clean-eof'}]);}}
 finally{globalThis.fetch=original;}
});
test('aborted open body never invents network-end or decode and original native cleanup remains required',async()=>{
 const original=globalThis.fetch,events=[],receipts=[],controller=new AbortController();let cancelled=0;
 try{globalThis.fetch=async()=>new Response(new ReadableStream({cancel(){cancelled++;}}),{headers:{'content-type':'application/json'}});const pending=fetchReferenceRegion({...query,signal:controller.signal,onTiming:event=>events.push(event),onReaderCleanup:receipt=>receipts.push(receipt)});pending.catch(()=>{});await flush();controller.abort();await assert.rejects(pending,{name:'AbortError'});await flush();assert.equal(cancelled,1);assert.deepEqual(events,['network-start']);assert.equal(receipts.length,1);assert.equal(receipts[0].status,'confirmed');}
 finally{globalThis.fetch=original;}
});

const Mi=1024*1024,zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
function governed(){
 const capacity={readers:3,transientBytes:192*Mi,retainedBytes:128*Mi,rowSlots:65536,keySlots:16*Mi},foregroundReserve={readers:1,transientBytes:64*Mi,retainedBytes:36*Mi,rowSlots:16384,keySlots:4*Mi},sessionToken={};
 const governor=createEvidenceResourceGovernor({capacity,foregroundReserve}),ledger=createGovernedEvidenceResourceLedger({governor,actorId:'timing-fixture',sessionToken,isCurrent:()=>true,capacity,foregroundReserve});
 const store=createReferenceSequenceStore({actorId:'timing-fixture',sessionToken,isCurrent:()=>true,request:fetchReferenceRegion,resources:{ledger,nativeReservation:{readers:1,transientBytes:64*Mi,retainedBytes:2*Mi,rowSlots:8192,keySlots:4*Mi},storeReservation:{...zero,retainedBytes:32*Mi,rowSlots:8192},priorityByPurpose:{'visible-sequence':'foreground','motif-halo':'evidence','transcript-flank':'evidence',prefetch:'evidence'},serverClassByPurpose:{'visible-sequence':'foreground','motif-halo':'background','transcript-flank':'background',prefetch:'prefetch'}}});
 return {store,governor,ledger,close:async()=>{store.dispose();await flush();ledger.dispose();governor.dispose();assert.deepEqual(governor.diagnostics().used,zero);}};
}
test('governed store forwards finite local admission/reader timing and compatible cache hit performs no extra fetch',async()=>{
 const original=globalThis.fetch,f=governed(),events=[];let calls=0,lease;
 try{globalThis.fetch=async()=>{calls++;return response();};lease=f.store.acquire({...query,consumerId:'viewport',generation:{},onTiming:event=>events.push(event)});const result=await lease.ready;assert.equal(result.status,'ready');
  assert.deepEqual(events,['request-queued','request-admitted','network-start','network-end','decode-start','decode-end']);assert.equal(calls,1);const cached=[];assert.equal(f.store.coverage({...query,onTiming:event=>cached.push(event)}).status,'ready');assert.deepEqual(cached,['cache-lookup-start','cache-lookup-end','cache-hit']);assert.equal(calls,1);
 }finally{lease?.release();await f.close();globalThis.fetch=original;}
});
test('reentrant retirement at actual local grant prevents native fetch and leaves no resource charge',async()=>{
 const original=globalThis.fetch,f=governed();let calls=0,lease;
 try{globalThis.fetch=async()=>{calls++;return response();};lease=f.store.acquire({...query,consumerId:'viewport',generation:{},onTiming:event=>{if(event==='request-admitted')f.store.dispose();}});const result=await lease.ready;assert.notEqual(result.status,'ready');await flush();assert.equal(calls,0);}
 finally{lease?.release();await f.close();globalThis.fetch=original;}
});
test('synchronous queued observer retirement cannot attach a late abandoned abort listener',async()=>{
 const original=globalThis.fetch,f=governed(),controller=new AbortController(),listeners=new Set(),signal=controller.signal;
 const add=signal.addEventListener.bind(signal),remove=signal.removeEventListener.bind(signal);
 signal.addEventListener=(type,listener,...args)=>{if(type==='abort')listeners.add(listener);return add(type,listener,...args);};
 signal.removeEventListener=(type,listener,...args)=>{if(type==='abort')listeners.delete(listener);return remove(type,listener,...args);};
 let calls=0,lease;
 try{globalThis.fetch=async()=>{calls++;return response();};lease=f.store.acquire({...query,signal,consumerId:'viewport',generation:{},onTiming:event=>{if(event==='request-queued')f.store.dispose();}});await lease.ready;await flush();assert.equal(calls,0);assert.equal(listeners.size,0);}
 finally{lease?.release();await f.close();controller.abort();globalThis.fetch=original;}
});
test('already-started coalesced join receives only future reader events, never invented queue or start',async()=>{
 const original=globalThis.fetch,f=governed(),first=[],joined=[];let stream,one,two,calls=0;
 try{globalThis.fetch=async()=>{calls++;return new Response(new ReadableStream({start(value){stream=value;}}),{headers:{'content-type':'application/json'}});};
  one=f.store.acquire({...query,consumerId:'first',generation:{},onTiming:event=>first.push(event)});await flush();assert.ok(first.includes('network-start'));
  two=f.store.acquire({...query,consumerId:'joined',generation:{},onTiming:event=>joined.push(event)});await flush();assert.deepEqual(joined,[]);
  stream.enqueue(encoded);stream.close();await Promise.all([one.ready,two.ready]);assert.equal(calls,1);assert.deepEqual(joined,['network-end','decode-start','decode-end']);
 }finally{one?.release();two?.release();await f.close();globalThis.fetch=original;}
});
test('one timing subscriber retirement preserves another actual shared reader and its original result',async()=>{
 const original=globalThis.fetch,f=governed(),first=[],second=[];let one,two,calls=0;
 try{globalThis.fetch=async()=>{calls++;return response();};one=f.store.acquire({...query,consumerId:'one',generation:{},onTiming:event=>{first.push(event);if(event==='network-start')one.release();}});two=f.store.acquire({...query,consumerId:'two',generation:{},onTiming:event=>second.push(event)});
  const [retired,ready]=await Promise.all([one.ready,two.ready]);assert.notEqual(retired.status,'ready');assert.equal(ready.status,'ready');assert.equal(calls,1);assert.equal(first.includes('network-end'),false);assert.deepEqual(second,['request-queued','request-admitted','network-start','network-end','decode-start','decode-end']);
 }finally{one?.release();two?.release();await f.close();globalThis.fetch=original;}
});
test('cache timing observer can retire the owner without publishing a ready cache snapshot',async()=>{
 const original=globalThis.fetch,f=governed();let lease;
 try{globalThis.fetch=async()=>response();lease=f.store.acquire({...query,consumerId:'prime',generation:{}});await lease.ready;const events=[];
  const result=f.store.coverage({...query,onTiming:event=>{events.push(event);if(event==='cache-lookup-start')f.store.dispose();}});assert.equal(result.status,'unloaded');assert.deepEqual(events,['cache-lookup-start']);
 }finally{lease?.release();await f.close();globalThis.fetch=original;}
});
test('timing callback channel refuses arbitrary strings or objects without payload exposure',()=>{
 const observed=[];for(const value of ['https://private.invalid','NGCN',{stage:'network-start'},null])observeReferenceTiming(value=>observed.push(value),value);assert.deepEqual(observed,[]);
});
test('literal lookup after store retirement never invokes a retired timing observer',async()=>{
 const f=governed(),events=[];
 try{f.store.dispose();const value=f.store.coverage({...query,onTiming:event=>events.push(event)});assert.equal(value.status,'unloaded');assert.deepEqual(events,[]);}
 finally{await f.close();}
});
