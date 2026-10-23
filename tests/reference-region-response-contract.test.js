import test from 'node:test';
import assert from 'node:assert/strict';
const library=()=>import('../src/reference-region-response.js');
const expected={source:{provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},chrom:'chr1',start:0,end:15};
const body={genome:'hg38',chrom:'chr1',start:0,end:15,sequence:'ACGTRYSWKMBDHVN',source:'UCSC',tracks:[],warnings:[],fetchedAt:'2026-10-22T00:00:00Z'};
const encode=value=>new TextEncoder().encode(JSON.stringify(value));
const response=stream=>new Response(stream,{headers:{'content-type':'application/json; charset=utf-8'}});
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};

test('scoped reader preserves exact IUPAC and unknown version; validated handoff precedes confirmed EOF',async()=>{
 const {readReferenceRegionResponse}=await library(),events=[],bytes=encode(body);let allocation;
 const result=await readReferenceRegionResponse(response(new ReadableStream({start(controller){for(const byte of bytes)controller.enqueue(Uint8Array.of(byte));controller.close();}})),{expected,onValidatedResult:(value,cost)=>{events.push('validated');allocation=cost;assert.ok(Object.isFrozen(value));},onReaderCleanup:value=>events.push(value.status)});
 assert.deepEqual(result,body);assert.equal(result.sequence.at(-1),'N');assert.equal(result.sourceVersion,undefined);assert.equal(allocation.frameBytes,bytes.byteLength);assert.deepEqual(events,['validated','confirmed']);
});

test('wrong locus/length/source or JSON numeric/duplicate failures cannot reach handoff',async()=>{
 const {readReferenceRegionResponse}=await library();for(const value of [{...body,chrom:'chr2'},{...body,sequence:'N'},{...body,source:'other'},'RAW:{"genome":"hg38","genome":"other"}','RAW:{"numeric":1e999}']){let adopted=0;const raw=typeof value==='string'?value.slice(4):JSON.stringify(value);await assert.rejects(readReferenceRegionResponse(response(raw),{expected,onValidatedResult:()=>adopted++}));assert.equal(adopted,0);}
});

test('maximum100kb valid canonical DNA and all known metadata survive without invented source version',async()=>{
 const {readReferenceRegionResponse}=await library(),dna='ACGTRYSWKMBDHVN'.repeat(Math.ceil(100000/14)).slice(0,100000),value={...body,end:100000,sequence:dna},result=await readReferenceRegionResponse(response(JSON.stringify(value)),{expected:{...expected,end:100000}});
 assert.deepEqual(result,value);assert.equal(result.sourceVersion,undefined);assert.equal(result.sequence.length,100000);
 await assert.rejects(readReferenceRegionResponse(response(JSON.stringify(body)),{expected:{...expected,source:{...expected.source,version:'pinned-v1'}}}));
});

test('oversized body refuses before handoff and confirms only owned cancellation fulfillment',async()=>{
 const {readReferenceRegionResponse}=await library();let cancelled=0,adopted=0,cleanup;
 const native=new ReadableStream({start(controller){controller.enqueue(new Uint8Array(1024*1024+1));},cancel(){cancelled++;}});
 await assert.rejects(readReferenceRegionResponse(response(native),{expected,onValidatedResult:()=>adopted++,onReaderCleanup:value=>cleanup=value}),{name:'ResourceLimitError'});await flush();assert.equal(adopted,0);assert.equal(cancelled,1);assert.equal(native.locked,false);assert.equal(cleanup.status,'confirmed');
});

test('abort is prompt while cancellation is held and cannot confirm cleanup early',async()=>{
 const {readReferenceRegionResponse}=await library(),controller=new AbortController();let finishCancel,cancelled=0;const receipts=[];
 const native=new ReadableStream({cancel(){cancelled++;return new Promise(resolve=>finishCancel=resolve);}}),pending=readReferenceRegionResponse(response(native),{expected,signal:controller.signal,onReaderCleanup:value=>receipts.push(value.status)});pending.catch(()=>{});
 try{await flush();controller.abort();await assert.rejects(pending,{name:'AbortError'});assert.equal(cancelled,1);assert.ok(!receipts.includes('confirmed'));finishCancel();await flush();assert.ok(receipts.includes('confirmed'));assert.equal(native.locked,false);}
 finally{controller.abort();finishCancel?.();await pending.catch(()=>{});}
});

test('synchronous handoff abort observes later rejection without delaying AbortError',async()=>{
 const {readReferenceRegionResponse}=await library(),controller=new AbortController();let rejectLate;const receipts=[];
 const pending=readReferenceRegionResponse(response(JSON.stringify(body)),{expected,signal:controller.signal,onValidatedResult:()=>{controller.abort();return new Promise((_,reject)=>rejectLate=reject);},onReaderCleanup:value=>receipts.push(value.status)});pending.catch(()=>{});
 try{await assert.rejects(pending,{name:'AbortError'});rejectLate(Error('private late callback'));await flush();assert.ok(receipts.includes('confirmed'));}
 finally{controller.abort();rejectLate?.(Error('owned teardown'));await pending.catch(()=>{});}
});

test('mutable expected identity cannot redefine held response authority',async()=>{
 const {readReferenceRegionResponse}=await library(),authority=structuredClone(expected);let stream,adopted=0;
 const pending=readReferenceRegionResponse(response(new ReadableStream({start(controller){stream=controller;}})),{expected:authority,onValidatedResult:()=>adopted++});pending.catch(()=>{});
 authority.chrom='chr2';authority.source.assembly='mm39';stream.enqueue(encode({...body,genome:'mm39',chrom:'chr2'}));stream.close();await assert.rejects(pending);assert.equal(adopted,0);
});

test('cleanup observer throwing/rejecting never replaces exact result or becomes unhandled',async()=>{
 const {readReferenceRegionResponse}=await library();for(const fail of [()=>{throw Error('private observer');},()=>Promise.reject(Error('private async observer'))]){const diagnostics=[];const result=await readReferenceRegionResponse(response(JSON.stringify(body)),{expected,onReaderCleanup:fail,onCleanupObserverFailure:value=>diagnostics.push(value)});await flush();assert.deepEqual(result,body);assert.deepEqual(diagnostics,[{code:'CLEANUP_OBSERVER_FAILED'}]);}
});

test('failed releaseLock never confirms cleanup or replaces otherwise exact parsed result',async()=>{
 const {readReferenceRegionResponse}=await library(),bytes=encode(body),receipts=[];let read=0;
 const input={ok:true,headers:new Headers({'content-type':'application/json'}),body:{getReader(){return {async read(){return ++read===1?{done:false,value:bytes}:{done:true};},cancel:async()=>{},releaseLock(){throw Error('owned lock failure');}};}}};
 const result=await readReferenceRegionResponse(input,{expected,onReaderCleanup:value=>receipts.push(value)});assert.deepEqual(result,body);assert.deepEqual(receipts,[{status:'unconfirmed',reason:'release-lock-failed'}]);
});

test('HTTP refusal does not await held body cancel or erase its status/retry classification',async()=>{
 const {readReferenceRegionResponse}=await library();let finishCancel,cancelled=0;const receipts=[];
 const native=new ReadableStream({cancel(){cancelled++;return new Promise(resolve=>finishCancel=resolve);}}),input=new Response(native,{status:503,headers:{'content-type':'application/json','retry-after':'2'}});
 try{await assert.rejects(readReferenceRegionResponse(input,{expected,onReaderCleanup:value=>receipts.push(value.status)}),error=>error.status===503&&error.retryAfterMs===2000);assert.equal(cancelled,1);assert.deepEqual(receipts,[]);finishCancel();await flush();assert.deepEqual(receipts,['confirmed']);}
 finally{finishCancel?.();}
});

test('preaborted response never acquires a reader and rejected cancel cannot confirm release',async()=>{
 const {readReferenceRegionResponse}=await library(),controller=new AbortController(),receipts=[];let gets=0,cancels=0;controller.abort();
 const input={ok:true,headers:new Headers({'content-type':'application/json'}),body:{getReader(){gets++;throw Error('must not acquire');},cancel(){cancels++;return Promise.reject(Error('owned cancellation rejected'));}}};
 await assert.rejects(readReferenceRegionResponse(input,{expected,signal:controller.signal,onReaderCleanup:value=>receipts.push(value)}),{name:'AbortError'});await flush();assert.equal(gets,0);assert.equal(cancels,1);assert.deepEqual(receipts,[{status:'unconfirmed',reason:'cancel-rejected'}]);
});
