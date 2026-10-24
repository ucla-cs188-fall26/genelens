import test from 'node:test';
import assert from 'node:assert/strict';
const library=()=>import('../src/reference-region-client.js');
const query={source:{provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},chrom:'chr1',start:0,end:4};
const body={genome:'hg38',chrom:'chr1',start:0,end:4,sequence:'NGCN',source:'UCSC',tracks:[],warnings:[],fetchedAt:'2026-10-23T00:00:00Z'};
const response=()=>new Response(JSON.stringify(body),{headers:{'content-type':'application/json'}});
const flush=async()=>{for(let i=0;i<60;i++)await Promise.resolve();};

test('scoped client forwards exact finite purpose URL and actual signal without account/priority claims',async()=>{
 const {fetchReferenceRegion}=await library(),original=globalThis.fetch,calls=[];try{globalThis.fetch=async(url,options)=>{calls.push({url,options});return response();};
  for(const purpose of ['visible-sequence','motif-halo','transcript-flank','prefetch']){const controller=new AbortController(),events=[];const value=await fetchReferenceRegion({...query,purpose,signal:controller.signal,principal:'spoof',priority:999,onValidatedResult:()=>events.push('body'),onReaderCleanup:receipt=>events.push(receipt.status)});assert.deepEqual(value,body);assert.deepEqual(events,['body','confirmed']);const call=calls.at(-1),url=new URL(call.url,'http://fixture');assert.equal(url.pathname,'/api/region');assert.deepEqual([...url.searchParams.keys()].sort(),['chrom','end','genome','purpose','start','tracks']);assert.equal(url.searchParams.get('purpose'),purpose);assert.equal(url.searchParams.get('tracks'),'false');assert.equal(call.options.signal,controller.signal);}
 }finally{globalThis.fetch=original;}
});

test('invalid purpose/hub or preabort refuses before fetch with explicit no-body cleanup',async()=>{
 const {fetchReferenceRegion}=await library(),original=globalThis.fetch;let calls=0;try{globalThis.fetch=async()=>{calls++;return response();};const controller=new AbortController();controller.abort();
  for(const patch of [{purpose:'priority:999'},{purpose:'visible-sequence',source:{...query.source,hubUrl:'https://example.invalid/hub'}},{purpose:'visible-sequence',signal:controller.signal}]){let cleanup;await assert.rejects(fetchReferenceRegion({...query,...patch,onReaderCleanup:value=>cleanup=value}));assert.deepEqual(cleanup,{status:'confirmed',reason:'no-body'});}
  assert.equal(calls,0);
 }finally{globalThis.fetch=original;}
});

test('held fetch cannot redefine captured expected source and stale returned body cancellation remains charged until fulfilled',async()=>{
 const {fetchReferenceRegion}=await library(),original=globalThis.fetch;let resolveFetch,finishCancel,cancels=0,current=true;const receipts=[],authority=structuredClone(query);
 try{globalThis.fetch=()=>new Promise(resolve=>resolveFetch=resolve);const pending=fetchReferenceRegion({...authority,purpose:'visible-sequence',isCurrent:()=>current,onReaderCleanup:value=>receipts.push(value.status)});pending.catch(()=>{});authority.source.assembly='mm39';current=false;const native=new ReadableStream({cancel(){cancels++;return new Promise(resolve=>finishCancel=resolve);}});resolveFetch(new Response(native,{headers:{'content-type':'application/json'}}));await assert.rejects(pending,{name:'AbortError'});assert.equal(cancels,1);assert.deepEqual(receipts,[]);finishCancel();await flush();assert.deepEqual(receipts,['confirmed']);
 }finally{finishCancel?.();globalThis.fetch=original;}
});

test('fetch transport rejection reports no acquired body but preserves retry classification',async()=>{
 const {fetchReferenceRegion}=await library(),original=globalThis.fetch;let cleanup;try{globalThis.fetch=async()=>{throw TypeError('controlled connection loss');};await assert.rejects(fetchReferenceRegion({...query,purpose:'visible-sequence',onReaderCleanup:value=>cleanup=value}),error=>error.transportFailure===true);assert.deepEqual(cleanup,{status:'confirmed',reason:'no-body'});}finally{globalThis.fetch=original;}
});
