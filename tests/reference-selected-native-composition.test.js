import test from 'node:test';
import assert from 'node:assert/strict';
import {createReferenceSequenceStore} from '../shared/reference-sequence-store.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {fetchReferenceRegion} from '../src/reference-region-client.js';
const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const flush=async()=>{for(let i=0;i<120;i++)await Promise.resolve();};
async function fixture(run,{selectedFailure=false}={}){
 const previous=globalThis.fetch,scope={actorId:'actor',sessionToken:{}},governor=createEvidenceResourceGovernor(policy.aggregate),ledger=createGovernedEvidenceResourceLedger({...scope,...policy.reference,governor,isCurrent:()=>current}),requests=[],leases=[];let current=true,store;
 try{
  globalThis.fetch=async(raw,{signal})=>{const url=new URL(raw,'http://fixture'),request={url,signal};requests.push(request);if(selectedFailure&&url.searchParams.has('context'))throw TypeError('Controlled contextual transport failure');request.body=new ReadableStream({start(controller){request.controller=controller;},cancel(){request.cancelled=true;return new Promise(resolve=>request.finishCancel=resolve);}});return new Response(request.body,{headers:{'content-type':'application/json'}});};
  store=createReferenceSequenceStore({...scope,isCurrent:()=>current,resources:{...policy.reference,ledger},dependencyScope:{workspaceId:'work',isCurrent:()=>current},request:fetchReferenceRegion});
  const acquire=(id,patch={})=>{const lease=store.acquire({source:{provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},chrom:'chr1',start:0,end:16,consumerId:id,generation:{},purpose:'transcript-flank',...patch});leases.push(lease);return lease;};
  const selected=(id='selected',patch={})=>acquire(id,{dependency:{context:'transcript-tool',token:{},isCurrent:()=>current},...patch});
  const deliver=(request,sequence='N'.repeat(16),version='v1')=>{request.controller.enqueue(new TextEncoder().encode(JSON.stringify({genome:'hg38',chrom:'chr1',start:0,end:16,source:'UCSC',sourceVersion:version,sequence,tracks:[],warnings:[],fetchedAt:'2026-10-24T00:00:00Z'})));request.controller.close();request.closed=true;};
  await run({store,governor,ledger,requests,acquire,selected,deliver,retire:()=>{current=false;store.dispose();}});
 }finally{try{for(const lease of leases)lease.release();store?.dispose();for(const request of requests)request.finishCancel?.();await flush();ledger.dispose();governor.dispose();assert.deepEqual(governor.diagnostics().used,zero);assert.ok(requests.every(request=>!request.body?.locked));}finally{globalThis.fetch=previous;}}
}
test('saturated actual ordinary P bodies admit selected P2 and exclusive P1; selected aliases share and held cancel remains charged',()=>fixture(async f=>{
 f.acquire('prefetch',{purpose:'prefetch'});await flush();const ordinary=f.acquire('ordinary');await flush();const selected=f.selected(),alias=f.selected('alias');await flush();const visible=f.acquire('visible',{purpose:'visible-sequence'});await flush();assert.equal(f.requests.length,4);assert.equal(f.governor.diagnostics().used.readers,4);assert.deepEqual(f.requests.map(request=>request.url.searchParams.get('context')),[null,null,'transcript-tool',null]);assert.equal(f.requests[2].url.searchParams.get('workspaceId'),'work');assert.equal(f.requests[2].url.searchParams.get('purpose'),'transcript-flank');selected.release();assert.equal(f.requests[2].signal.aborted,false);alias.release();await flush();assert.equal(f.requests[2].signal.aborted,true);assert.equal(f.governor.diagnostics().used.readers,4);f.requests[2].finishCancel();await flush();assert.equal(f.governor.diagnostics().used.readers,3);f.deliver(f.requests[1]);assert.equal((await ordinary.ready).status,'ready');assert.equal((await visible.ready).status,'ready');await flush();assert.equal(f.store.stats().entries,1);assert.equal(f.governor.diagnostics().used.readers,2);
}));
test('selected native transport failure leaves actual ordinary body and verified result alive',()=>fixture(async f=>{
 const ordinary=f.acquire('ordinary');await flush();const selected=f.selected();await flush();assert.equal(f.requests.length,2);assert.equal(f.requests[0].signal.aborted,false);assert.equal(f.governor.diagnostics().used.readers,1);f.deliver(f.requests[0]);assert.equal((await ordinary.ready).sequence,'N'.repeat(16));assert.equal((await selected.ready).status,'ready');assert.equal(f.store.stats().entries,1);
},{selectedFailure:true}));
test('actual observed conflicting contextual version or DNA cannot adopt a ready chunk',async()=>{
 for(const conflict of ['version','DNA'])await fixture(async f=>{const ordinary=f.acquire('ordinary');await flush();const selected=f.selected();await flush();f.deliver(f.requests[0]);f.deliver(f.requests[1],conflict==='DNA'?'A'.repeat(16):'N'.repeat(16),conflict==='version'?'v2':'v1');const results=await Promise.all([ordinary.ready,selected.ready]);assert.ok(results.every(value=>value.status==='failed'&&!value.sequence));assert.equal(f.store.stats().entries,0);});
});
test('selected token ABA and actor retirement never borrow replacement cleanup',()=>fixture(async f=>{
 const old=f.selected();await flush();old.release();await flush();const next=f.selected('replacement');await flush();assert.equal(f.requests.length,2);assert.equal(f.governor.diagnostics().used.readers,2);f.requests[0].finishCancel();await flush();assert.equal(f.governor.diagnostics().used.readers,1);assert.equal(f.requests[1].signal.aborted,false);f.retire();await flush();assert.equal(f.requests[1].signal.aborted,true);assert.equal(f.governor.diagnostics().used.readers,1);f.requests[1].finishCancel();await flush();assert.equal(f.governor.diagnostics().used.readers,0);await next.ready;
}));
test('reentrant selected resource notification retires unstarted admission without a native cleanup callback',()=>fixture(async f=>{
 let lease;lease=f.selected('reentrant',{onUpdate:()=>{if(f.governor.diagnostics().used.readers===1)lease?.release();}});await flush();assert.equal(f.requests.length,0);assert.equal(f.governor.diagnostics().used.readers,0);
}));
