import test from 'node:test';
import assert from 'node:assert/strict';
import {evidenceWireResponse} from './helpers/evidence-wire-response.js';
const library=()=>import('../src/evidence-shared-reader.js');
const first={id:'alias-a',catalogId:'catalog',sourceTrack:'provider',assembly:'hg38',source:'UCSC',kind:'genes'},tile={start:0,end:16};
function transport(){const calls=[];return {calls,request:input=>new Promise((resolve,reject)=>calls.push({input,resolve,reject}))};}
const input=(intent=first,patch={})=>({intent,assembly:'hg38',chrom:'chr1',tile,...patch});
test('explicit actor/session factory shares canonical aliases while preserving UI IDs and concurrent refresh',async()=>{
 const {createEvidenceSharedReader}=await library(),f=transport(),factory=createEvidenceSharedReader({actorId:'actor',sessionToken:{},request:f.request}),a=factory.acquire(input()),b=factory.acquire(input({...first,id:'alias-b',kind:'signal'},{refresh:true}));
 assert.equal(f.calls.length,1);assert.equal(b.shared,true);f.calls[0].resolve({status:'empty',features:[],completeness:{complete:true}});assert.equal((await a.ready).id,'alias-a');assert.equal((await b.ready).id,'alias-b');assert.deepEqual(factory.diagnostics(),{resources:0,subscribers:0,disposed:false});factory.dispose();
});
test('one alias release cannot abort surviving consumer; last release aborts owned reader',async()=>{
 const {createEvidenceSharedReader}=await library(),f=transport(),factory=createEvidenceSharedReader({actorId:'actor',sessionToken:{},request:f.request}),a=factory.acquire(input()),b=factory.acquire(input({...first,id:'alias-b'}));a.release();await assert.rejects(a.ready,{name:'AbortError'});assert.equal(f.calls[0].input.signal.aborted,false);b.release();await assert.rejects(b.ready,{name:'AbortError'});assert.equal(f.calls[0].input.signal.aborted,true);f.calls[0].resolve({features:[],status:'empty'});await Promise.resolve();factory.dispose();
});
test('root observations reach each live alias exactly once; retired subscriber cannot adopt terminal',async()=>{
 const {createEvidenceSharedReader}=await library(),f=transport(),factory=createEvidenceSharedReader({actorId:'actor',sessionToken:{},request:f.request}),seen=[];let current=true;
 const a=factory.acquire(input(first,{isCurrent:()=>current,onRoot:page=>seen.push(page.id)})),b=factory.acquire(input({...first,id:'alias-b'},{onRoot:page=>seen.push(page.id)}));await f.calls[0].input.onRoot({features:[],status:'partial'});assert.deepEqual(seen,['alias-a','alias-b']);current=false;f.calls[0].resolve({features:[],status:'empty'});await assert.rejects(a.ready,{name:'AbortError'});assert.equal((await b.ready).id,'alias-b');factory.dispose();
});
test('hub/sample/pinned version/snapshot/contig/tile never share and disposed actor cannot revive on ABA',async()=>{
 const {createEvidenceSharedReader}=await library(),f=transport(),token={},factory=createEvidenceSharedReader({actorId:'actor',sessionToken:token,request:f.request}),leases=[factory.acquire(input())];
 for(const patch of [{hubUrl:'https://example.org/hub'},{sourceSample:'heart'},{sourceVersion:'v2'},{snapshotId:'snapshot'}])leases.push(factory.acquire(input({...first,...patch})));
 leases.push(factory.acquire(input(first,{chrom:'chr2'})),factory.acquire(input(first,{tile:{start:16,end:32}})));assert.equal(f.calls.length,7);factory.dispose();for(const lease of leases)await assert.rejects(lease.ready,{name:'AbortError'});assert.equal(f.calls.every(call=>call.input.signal.aborted),true);assert.throws(()=>factory.acquire(input()),/retired|disposed/i);
 const next=createEvidenceSharedReader({actorId:'actor',sessionToken:{},request:f.request}),lease=next.acquire(input());assert.equal(f.calls.length,8);for(const call of f.calls.slice(0,7))call.resolve({features:[],status:'empty'});f.calls[7].resolve({features:[],status:'empty'});assert.equal((await lease.ready).id,'alias-a');next.dispose();
});

test('default factory uses actual fetch and strict reader once for two aliases, retaining shared immutable rows',async()=>{
 const {createEvidenceSharedReader}=await library(),original=globalThis.fetch;let fetches=0;const roots=[];
 globalThis.fetch=async url=>{fetches++;return evidenceWireResponse(url,{sourceVersion:'v1',features:[{id:'original',start:1,end:4,value:0}]},{sourceTrack:'provider'});};
 const factory=createEvidenceSharedReader({actorId:'actor',sessionToken:{}});
 try{const a=factory.acquire(input(first,{onRoot:value=>roots.push(value)})),b=factory.acquire(input({...first,id:'alias-b'},{onRoot:value=>roots.push(value)}));const [left,right]=await Promise.all([a.ready,b.ready]);assert.equal(fetches,1);assert.deepEqual(roots.map(x=>x.id),['alias-a','alias-b']);assert.equal(left.features,right.features);assert.equal(left.features[0].id,'original');assert.equal(left.features[0].value,0);assert.equal(left.id,'alias-a');assert.equal(right.id,'alias-b');assert.ok(Object.isFrozen(left.features));assert.equal(factory.diagnostics().resources,0);}finally{factory.dispose();globalThis.fetch=original;}
});

test('same-factory last-release/reacquire ABA cannot publish an old resource into a new subscriber',async()=>{
 const {createEvidenceSharedReader}=await library(),f=transport(),factory=createEvidenceSharedReader({actorId:'actor',sessionToken:{},request:f.request}),a=factory.acquire(input()),seen=[];a.release();await assert.rejects(a.ready,{name:'AbortError'});const b=factory.acquire(input(first,{onRoot:value=>seen.push(value)}));assert.equal(f.calls.length,2);assert.equal(f.calls[0].input.isCurrent(),false);await assert.rejects(f.calls[0].input.onRoot({features:[],status:'partial'}),{name:'AbortError'});f.calls[0].resolve({features:[],status:'empty'});assert.deepEqual(seen,[]);f.calls[1].resolve({features:[],status:'empty'});assert.equal((await b.ready).id,'alias-a');factory.dispose();
});

test('retired subscriber receives AbortError rather than a late provider failure while current alias retains failure',async()=>{
 const {createEvidenceSharedReader}=await library(),f=transport(),factory=createEvidenceSharedReader({actorId:'actor',sessionToken:{},request:f.request});let current=true;
 const a=factory.acquire(input(first,{isCurrent:()=>current})),b=factory.acquire(input({...first,id:'alias-b'}));current=false;f.calls[0].reject(Error('Current provider failure'));await assert.rejects(a.ready,{name:'AbortError'});await assert.rejects(b.ready,/Current provider failure/);assert.equal(factory.diagnostics().resources,0);factory.dispose();
});
