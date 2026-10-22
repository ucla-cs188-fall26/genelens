import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createSequenceBaseLookup,referenceCoordinateAvailable} from '../shared/sequence-navigation.js';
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
 const keep=acquire(store,0,256,{consumerId:'retained'});await keep.ready;
 for(let index=0;index<20;index++){const lease=acquire(store,index*256,index*256+256);await lease.ready;lease.release();}
 assert.ok(store.stats().bytes<=4096);assert.equal(keep.snapshot().sequence,'N'.repeat(256));assert.equal(store.lookup({...scope,start:0,end:256}).status,'ready');keep.release();assert.notEqual(store.lookup({...scope,start:0,end:256}).status,'ready');assert.equal(store.lookup({...scope,start:19*256,end:20*256}).status,'ready');assert.ok(store.stats().reservedSnapshotBytes<=store.stats().maxSnapshotBytes);store.dispose();
});
test('ten obsolete locus releases do not cancel a second subscriber still using the original task',async()=>{
 const requests=[],pending=[],store=await create(request=>{requests.push(request);const held=deferred();pending.push(held);return held.promise;});
 const keep=acquire(store,0,10,{consumerId:'halo'});let current=acquire(store,0,10);await Promise.resolve();
 for(let locus=1;locus<=10;locus++){current.release();current=acquire(store,locus*100,locus*100+10);await Promise.resolve();}
 assert.equal(requests[0].signal.aborted,false);assert.equal(requests.slice(1,-1).every(request=>request.signal.aborted),true);
 pending[0].resolve(payload(requests[0]));assert.equal((await keep.ready).status,'ready');current.release();keep.release();store.dispose();for(let index=1;index<pending.length;index++)pending[index].resolve(payload(requests[index]));
});
test('branded partial coverage retains exact independent slices, rejects forged/locus/actor payloads and retires old readers',async()=>{
 const store=await create(async args=>payload(args,args.start===0?'NR':'YA'));
 for(const [start,end]of [[0,2],[4,6]]){const lease=acquire(store,start,end);await lease.ready;lease.release();}
 const coverage=store.coverage({...scope,start:0,end:6}),project={genome:'hg38',chrom:'chr1',start:100,sequence:''},reference={genome:'hg38',chrom:'chr1',start:0,end:6,referenceCoverage:coverage},lookup=createSequenceBaseLookup(project,reference,{actorId:'actor'});
 assert.equal(coverage.status,'partial');assert.deepEqual(coverage.missing,[{start:2,end:4}]);assert.deepEqual([0,1,2,3,4,5].map(p=>lookup(p).base??null),['N','R',null,null,'Y','A']);assert.equal(referenceCoordinateAvailable(3,project,reference,{actorId:'actor'}),true,'gap retains coordinate interval authority, not an exact base');
 assert.equal(coverage.provenance[0].sequenceHash,createHash('sha256').update('NR').digest('hex'));assert.ok(Object.isFrozen(coverage.slices[0].provenance));assert.throws(()=>{coverage.slices[0].sequence='AA';},TypeError);
 for(const candidate of [{...reference,referenceCoverage:structuredClone(coverage)},{...reference,genome:'hg19'},{...reference,chrom:'chr2'}])assert.equal(createSequenceBaseLookup(project,candidate,{actorId:'actor'})(0).status,'unloaded');
 assert.equal(createSequenceBaseLookup(project,reference,{actorId:'other'})(0).status,'unloaded');store.dispose();assert.equal(lookup(0).status,'unloaded');
});
test('overlapping acquisition never overwrites verified bases with an overbroad conflicting response',async()=>{
 let count=0;const store=await create(async args=>++count===1?payload(args,'A'.repeat(args.end-args.start)):{...payload(args),start:5,end:15,sequence:'C'.repeat(10)});
 const first=acquire(store,0,10);await first.ready;first.release();const next=acquire(store,5,15),result=await next.ready;assert.notEqual(result.status,'ready');assert.equal(store.lookup({...scope,start:0,end:10}).sequence,'A'.repeat(10));assert.deepEqual(store.lookup({...scope,start:5,end:15}).missing,[{start:10,end:15}]);next.release();store.dispose();
});
test('provider version conflict in overlapping demand retires previously branded same-scope readers',async()=>{
 let count=0;const store=await create(async args=>({...payload(args),sourceVersion:++count===1?'v1':'v2'})),first=acquire(store,0,10);await first.ready;first.release();
 const coverage=store.coverage({...scope,start:0,end:10}),lookup=createSequenceBaseLookup({genome:'hg38',chrom:'chr1',start:100,sequence:''},{genome:'hg38',chrom:'chr1',start:0,end:10,referenceCoverage:coverage},{actorId:'actor'});assert.equal(lookup(5).base,'N');
 const second=acquire(store,5,15);assert.equal((await second.ready).status,'failed');assert.equal(store.lookup({...scope,start:0,end:15}).status,'failed');assert.equal(lookup(5).status,'unloaded');second.release();store.dispose();
});
test('bounds on pending tasks, consumers and retained snapshots fail before issuing excess demand',async()=>{
 const held=deferred();let calls=0;const store=await create(args=>{calls++;return held.promise;},{maxPending:1,maxConsumers:1});
 const lease=acquire(store,0,10);assert.throws(()=>acquire(store,20,30),/budget/);await Promise.resolve();assert.equal(calls,1);lease.release();held.resolve({});await lease.ready;assert.equal(store.stats().consumers,0);assert.equal(store.stats().reservedSnapshotBytes,0);store.dispose();
 const small=await create(async args=>payload(args),{maxSnapshotBytes:1});assert.throws(()=>acquire(small,0,10),/snapshot budget/);assert.equal(small.stats().pending,0);small.dispose();
});
test('already aborted acquisition never starts; transport failure is finite and independently observable',async()=>{
 let calls=0;const store=await create(()=>{calls++;throw Error('controlled transport failure');}),controller=new AbortController();controller.abort();const cancelled=acquire(store,0,4,{signal:controller.signal});assert.equal((await cancelled.ready).status,'cancelled');await Promise.resolve();assert.equal(calls,0);
 const failed=acquire(store,0,4);assert.equal((await failed.ready).status,'failed');assert.equal(failed.snapshot().status,'failed');assert.match(failed.snapshot().error,/controlled/);failed.release();assert.equal(store.stats().pending,0);store.dispose();
});
test('provider hub and pinned version identities never silently fall back to standard or unverified source',async()=>{
 for(const bodyPatch of [{hubUrl:'https://example.invalid/private-hub.txt'},{source:'SYNTHETIC'}]){const store=await create(async args=>({...payload(args),...bodyPatch})),lease=acquire(store,0,4);assert.equal((await lease.ready).status,'failed');lease.release();store.dispose();}
 const store=await create(async args=>payload(args)),lease=acquire(store,0,4,{source:{...source,version:'pinned-v1'}});assert.equal((await lease.ready).status,'failed');lease.release();store.dispose();
});
