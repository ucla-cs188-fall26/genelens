import test from 'node:test';
import assert from 'node:assert/strict';
const moduleURL=new URL('../shared/reference-sequence-store.js',import.meta.url);
const source={provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},scope={source,chrom:'chr1'},sessionToken={};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const payload=(request,sequence='N'.repeat(request.end-request.start))=>({genome:'hg38',chrom:request.chrom,start:request.start,end:request.end,sequence,source:'UCSC',fetchedAt:'2026-10-22T00:00:00.000Z'});
async function create(request,options={}){const {createReferenceSequenceStore}=await import(moduleURL);return createReferenceSequenceStore({actorId:'actor',sessionToken,request,...options});}
const acquire=(store,start,end,extra={})=>store.acquire({...scope,start,end,consumerId:'viewport',generation:{},purpose:'visible-sequence',...extra});

test('new store contract synchronously reuses validated contained and adjacent sequence with explicit unverified provenance',async()=>{
 const requests=[],store=await create(async request=>{requests.push(request);return payload(request);});
 await acquire(store,0,100).ready;const first=store.lookup({...scope,start:10,end:20});assert.equal(first.status,'ready');assert.equal(first.sequence,'N'.repeat(10));assert.equal(first.provenance[0].versionStatus,'unverified');assert.match(first.provenance[0].sequenceHash,/^[a-f0-9]{64}$/);assert.equal(first.provenance[0].fetchedAt,'2026-10-22T00:00:00.000Z');
 await acquire(store,100,110).ready;assert.equal(store.lookup({...scope,start:90,end:110}).sequence,'N'.repeat(20));await acquire(store,20,30).ready;assert.equal(requests.length,2);store.dispose();
});
test('coalesced subscribers preserve live demand and last release aborts once without late admission',async()=>{
 const held=deferred(),requests=[],store=await create(request=>{requests.push(request);return held.promise;}),a=acquire(store,0,20),b=acquire(store,0,20,{consumerId:'halo',generation:{},purpose:'motif-halo'});
 await Promise.resolve();assert.equal(requests.length,1);a.release();assert.equal(requests[0].signal.aborted,false);b.release();assert.equal(requests[0].signal.aborted,true);held.resolve(payload(requests[0]));await Promise.all([a.ready,b.ready]);assert.notEqual(store.lookup({...scope,start:0,end:20}).status,'ready');store.dispose();
});
test('wrong identity, short and invalid DNA cannot become ready; valid N is not a missing span',async()=>{
 for(const mutate of [body=>({...body,genome:'hg19'}),body=>({...body,chrom:'chr2'}),body=>({...body,sequence:'A'}),body=>({...body,sequence:'????'})]){
  const store=await create(async request=>mutate(payload(request)));const result=await acquire(store,0,4).ready;assert.equal(result.status,'failed');assert.notEqual(store.lookup({...scope,start:0,end:4}).status,'ready');store.dispose();
 }
 const store=await create(async request=>payload(request));await acquire(store,0,4).ready;assert.deepEqual(store.lookup({...scope,start:0,end:8}).missing,[{start:4,end:8}]);assert.equal(store.lookup({...scope,start:0,end:4}).sequence,'NNNN');store.dispose();
});
test('actor sessions and version contexts do not share entries',async()=>{
 let requests=0;const request=async args=>{requests++;return payload(args);},store=await create(request,{maxBytes:2048});const lease=acquire(store,0,4);await lease.ready;lease.release();assert.notEqual(store.lookup({...scope,source:{...source,version:'v2'},start:0,end:4}).status,'ready');
 const other=await create(request,{actorId:'other',sessionToken:{}});assert.notEqual(other.lookup({...scope,start:0,end:4}).status,'ready');assert.equal(requests,1);assert.ok(store.stats().bytes<=2048);store.dispose();other.dispose();
});
test('byte-budget eviction removes inactive LRU sequence without hiding a live consumer target',async()=>{
 const store=await create(async args=>payload(args),{maxBytes:4096});
 for(let index=0;index<20;index++){const lease=acquire(store,index*256,index*256+256);await lease.ready;lease.release();}
 assert.ok(store.stats().bytes<=4096);assert.notEqual(store.lookup({...scope,start:0,end:256}).status,'ready');assert.equal(store.lookup({...scope,start:19*256,end:20*256}).status,'ready');store.dispose();
});
test('ten obsolete locus releases do not cancel a second subscriber still using the original task',async()=>{
 const requests=[],pending=[],store=await create(request=>{requests.push(request);const held=deferred();pending.push(held);return held.promise;});
 const keep=acquire(store,0,10,{consumerId:'halo'});let current=acquire(store,0,10);await Promise.resolve();
 for(let locus=1;locus<=10;locus++){current.release();current=acquire(store,locus*100,locus*100+10);await Promise.resolve();}
 assert.equal(requests[0].signal.aborted,false);assert.equal(requests.slice(1,-1).every(request=>request.signal.aborted),true);
 pending[0].resolve(payload(requests[0]));assert.equal((await keep.ready).status,'ready');current.release();keep.release();store.dispose();for(let index=1;index<pending.length;index++)pending[index].resolve(payload(requests[index]));
});
