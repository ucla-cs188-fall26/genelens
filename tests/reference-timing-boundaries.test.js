import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchReferenceRegion} from '../src/reference-region-client.js';
import {createReferenceSequenceStore,readReferenceTimingPlan} from '../shared/reference-sequence-store.js';
import {createRequiredReferenceTiming} from '../shared/reference-required-timing.js';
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
test('known losing prefetch without EOF keeps the all-alternative physical envelope explicitly incomplete',async()=>{
 const original=globalThis.fetch,f=governed(),timing=createRequiredReferenceTiming({readPlan:readReferenceTimingPlan,isCurrent:()=>true}),owner={},events=[];let prefetch,visible,handle,calls=0,cancelled=0,descriptor;
 try{
  globalThis.fetch=async url=>{calls++;const purpose=new URL(url,'http://fixture.invalid').searchParams.get('purpose');return purpose==='prefetch'?new Response(new ReadableStream({cancel(){cancelled++;}}),{headers:{'content-type':'application/json'}}):response();};
  prefetch=f.store.acquire({...query,purpose:'prefetch',consumerId:'prefetch',generation:{}});await flush();
  visible=f.store.acquire({...query,consumerId:'visible-after-prefetch',generation:{},onTimingPlan:plan=>{descriptor=readReferenceTimingPlan(plan);handle=timing.begin(owner,plan);},onPhysicalTiming:(plan,token,stage,at)=>{events.push({token,stage});timing.observe(handle,token,stage,at);}});
  assert.equal(descriptor.groups[0].alternatives.length,2);assert.equal((await visible.ready).status,'ready');await prefetch.ready;await flush();
  const measured=timing.snapshot(handle);assert.equal(calls,2);assert.equal(cancelled,1);assert.equal(measured.selectedGroups,1);assert.equal(measured.requiredRequests,2);assert.equal(measured.recordingComplete,false);assert.equal(measured.windows.network,null);assert.equal(measured.windows.decode,null);assert.equal(measured.reason,null);assert.equal(events.filter(event=>event.stage==='selected').length,1);assert.equal(events.filter(event=>event.stage==='retired').length,1);
  assert.equal(measured.windowScope,'all-sealed-alternatives');assert.equal(measured.winningRecordingComplete,true);assert.ok(measured.winningWindows.network);assert.ok(measured.winningWindows.decode);assert.equal(measured.unplannedPhysicalObserved,false);
 }finally{prefetch?.release();visible?.release();timing.dispose();await f.close();globalThis.fetch=original;}
});

test('physical alternative created after sealing invalidates timing rather than inventing a new dependency',async()=>{
 const original=globalThis.fetch,f=governed(),timing=createRequiredReferenceTiming({readPlan:readReferenceTimingPlan,isCurrent:()=>true});let visible,prefetch,handle,calls=0,cancelled=0;
 try{
  globalThis.fetch=async url=>{calls++;return new URL(url,'http://fixture.invalid').searchParams.get('purpose')==='visible-sequence'?new Response(new ReadableStream({cancel(){cancelled++;}}),{headers:{'content-type':'application/json'}}):response();};
  visible=f.store.acquire({...query,consumerId:'sealed-first',generation:{},onTimingPlan:plan=>{assert.equal(readReferenceTimingPlan(plan).groups[0].alternatives.length,1);handle=timing.begin({},plan);},onPhysicalTiming:(plan,token,stage,at)=>timing.observe(handle,token,stage,at)});await flush();
  prefetch=f.store.acquire({...query,purpose:'prefetch',consumerId:'later-alternative',generation:{}});
  assert.equal((await visible.ready).status,'ready');await prefetch.ready;await flush();const measured=timing.snapshot(handle);assert.equal(calls,2);assert.equal(cancelled,1);assert.equal(measured.status,'invalid');assert.equal(measured.reason,'unplanned-physical-request');assert.equal(measured.recordingComplete,false);assert.equal(measured.windows.network,null);
  assert.equal(measured.unplannedPhysicalObserved,true);assert.equal(measured.winningRecordingComplete,false);assert.equal(measured.winningWindows.network,null);
 }finally{visible?.release();prefetch?.release();timing.dispose();await f.close();globalThis.fetch=original;}
});
test('two current consumers receive the same once-captured physical timestamp and isolated retirement',async()=>{
 const original=globalThis.fetch,f=governed(),one=[],two=[];let first,second,calls=0;
 const observers=events=>({onTimingPlan:plan=>assert.ok(readReferenceTimingPlan(plan)),onPhysicalTiming:(plan,token,stage,at)=>events.push({token,stage,at})});
 try{globalThis.fetch=async()=>{calls++;return response();};first=f.store.acquire({...query,consumerId:'one',generation:{},...observers(one)});second=f.store.acquire({...query,consumerId:'two',generation:{},...observers(two)});await Promise.all([first.ready,second.ready]);assert.equal(calls,1);for(const stage of ['request-admitted','network-start','network-end','decode-start','decode-end','selected']){const a=one.find(value=>value.stage===stage),b=two.find(value=>value.stage===stage);assert.ok(a);assert.equal(a.token,b.token);assert.equal(a.at,b.at);}first.release();assert.equal(second.snapshot().status,'ready');}
 finally{first?.release();second?.release();await f.close();globalThis.fetch=original;}
});
test('actual two missing chunks are sealed together and cached coverage is excluded from the later plan',async()=>{
 const original=globalThis.fetch,f=governed(),timing=createRequiredReferenceTiming({readPlan:readReferenceTimingPlan,isCurrent:()=>true}),owner={},plans=[];let first,second,calls=0,handle;
 const observers={onTimingPlan:plan=>{plans.push(readReferenceTimingPlan(plan));handle=timing.begin(owner,plan);},onPhysicalTiming:(plan,token,stage,at)=>timing.observe(handle,token,stage,at)};
 try{
  globalThis.fetch=async url=>{calls++;const params=new URL(url,'http://fixture.invalid').searchParams,start=Number(params.get('start')),end=Number(params.get('end'));return new Response(JSON.stringify({...body,start,end,sequence:'A'.repeat(end-start)}),{headers:{'content-type':'application/json'}});};
  first=f.store.acquire({...query,end:100004,consumerId:'two-chunks',generation:{},...observers});assert.equal(plans[0].groups.length,2);assert.equal((await first.ready).sequence.length,100004);assert.equal(timing.snapshot(handle).recordingComplete,true);assert.equal(calls,2);first.release();
  second=f.store.acquire({...query,start:100000,end:100008,consumerId:'cached-plus-missing',generation:{},...observers});assert.equal(plans[1].groups.length,1);assert.equal((await second.ready).sequence,'AAAAAAAA');assert.equal(calls,3);assert.equal(timing.snapshot(handle).recordingComplete,true);
 }finally{first?.release();second?.release();timing.dispose();await f.close();globalThis.fetch=original;}
});

test('plan callback retirement installs no late listener and starts no native request',async()=>{
 const original=globalThis.fetch,f=governed(),controller=new AbortController(),listeners=new Set(),signal=controller.signal;let lease,plan,calls=0,physical=0;
 const add=signal.addEventListener.bind(signal),remove=signal.removeEventListener.bind(signal);
 signal.addEventListener=(type,listener,...args)=>{if(type==='abort')listeners.add(listener);return add(type,listener,...args);};signal.removeEventListener=(type,listener,...args)=>{if(type==='abort')listeners.delete(listener);return remove(type,listener,...args);};
 try{globalThis.fetch=async()=>{calls++;return response();};lease=f.store.acquire({...query,consumerId:'reentrant-plan',generation:{},signal,onTimingPlan:value=>{plan=value;f.store.dispose();},onPhysicalTiming:()=>physical++});await lease.ready;await flush();assert.equal(calls,0);assert.equal(physical,0);assert.equal(listeners.size,0);assert.equal(readReferenceTimingPlan(plan),null);}
 finally{lease?.release();await f.close();globalThis.fetch=original;}
});
test('actual branded required plan is sealed before physical notifications and retires with its lease',async()=>{
 const original=globalThis.fetch,f=governed(),owner={},events=[];
 const timing=createRequiredReferenceTiming({readPlan:readReferenceTimingPlan,isCurrent:value=>value===owner});let plan,handle,lease,calls=0;
 try{
  globalThis.fetch=async()=>{calls++;return response();};
  lease=f.store.acquire({...query,consumerId:'required',generation:{},onTimingPlan:value=>{plan=value;handle=timing.begin(owner,value);assert.ok(handle);events.push('plan');},onPhysicalTiming:(value,token,stage,at)=>{assert.equal(value,plan);assert.equal(events[0],'plan');events.push(stage);assert.equal(timing.observe(handle,token,stage,at),true);}});
  assert.equal((await lease.ready).status,'ready');assert.equal(calls,1);
  assert.deepEqual(events,['plan','request-queued','request-admitted','network-start','network-end','decode-start','decode-end','selected']);
  assert.equal(timing.snapshot(handle).recordingComplete,true);assert.equal(readReferenceTimingPlan({}),null);
  lease.release();assert.equal(readReferenceTimingPlan(plan),null);assert.equal(timing.snapshot(handle).status,'unavailable');
  let cachedHandle;const cached=f.store.acquire({...query,consumerId:'cached',generation:{},onTimingPlan:value=>{cachedHandle=timing.begin(owner,value);},onPhysicalTiming:()=>assert.fail('cache has no physical request')});
  await cached.ready;assert.equal(timing.snapshot(cachedHandle).recordingComplete,true);assert.equal(timing.snapshot(cachedHandle).windows.network,null);assert.equal(calls,1);cached.release();
 }finally{lease?.release();timing.dispose();await f.close();globalThis.fetch=original;}
});

test('actual started shared reader retains unknown early windows and future decode without a second request',async()=>{
 const original=globalThis.fetch,f=governed(),owner={},timing=createRequiredReferenceTiming({readPlan:readReferenceTimingPlan,isCurrent:()=>true});let first,joined,stream,handle,calls=0;
 try{
  globalThis.fetch=async()=>{calls++;return new Response(new ReadableStream({start(value){stream=value;}}),{headers:{'content-type':'application/json'}});};
  first=f.store.acquire({...query,consumerId:'early',generation:{}});await flush();
  joined=f.store.acquire({...query,consumerId:'late',generation:{},onTimingPlan:plan=>{handle=timing.begin(owner,plan);},onPhysicalTiming:(plan,token,stage,at)=>timing.observe(handle,token,stage,at)});
  first.release();stream.enqueue(encoded);stream.close();assert.equal((await joined.ready).status,'ready');
  const observed=timing.snapshot(handle);assert.equal(calls,1);assert.equal(observed.earlyUnknownRequests,1);assert.equal(observed.windows.admission,null);assert.equal(observed.windows.network,null);assert.ok(observed.windows.decode);assert.equal(observed.recordingComplete,false);
  assert.equal(observed.winningRecordingComplete,false);assert.equal(observed.winningWindows.network,null);assert.ok(observed.winningWindows.decode);
 }finally{first?.release();joined?.release();timing.dispose();await f.close();globalThis.fetch=original;}
});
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
