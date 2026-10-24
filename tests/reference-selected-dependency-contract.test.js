import test from 'node:test';
import assert from 'node:assert/strict';
import {createReferenceSequenceStore} from '../shared/reference-sequence-store.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected');
const source={provider:'UCSC',assembly:'hg38',hubUrl:null,version:'v1'};
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
async function fixture(run){
 let current=true;const scope={actorId:'actor',sessionToken:{}},governor=createEvidenceResourceGovernor(policy.aggregate),ledger=createGovernedEvidenceResourceLedger({...scope,governor,...policy.reference,isCurrent:()=>current}),requests=[],leases=[];
 const store=createReferenceSequenceStore({...scope,isCurrent:()=>current,resources:{...policy.reference,ledger},dependencyScope:{workspaceId:'work',isCurrent:()=>current},request:options=>new Promise((resolve,reject)=>{
  const request={options,cleanup:()=>options.onReaderCleanup?.({status:'confirmed',reason:'controlled-cancel'}),complete:async()=>{const value=Object.freeze({genome:'hg38',chrom:'chr1',start:options.start,end:options.end,sequence:'N'.repeat(options.end-options.start),source:'UCSC',sourceVersion:'v1',tracks:Object.freeze([]),warnings:Object.freeze([]),fetchedAt:'2026-10-24T00:00:00Z'});await options.onValidatedResult(value,{frameBytes:512,rows:0,bases:value.sequence.length});request.cleanup();resolve(value);}};requests.push(request);options.signal.addEventListener('abort',()=>reject(new DOMException('Controlled retirement','AbortError')),{once:true});
 })});
 const acquire=(id,patch={})=>{const lease=store.acquire({source,chrom:'chr1',start:0,end:16,consumerId:id,generation:{},purpose:'transcript-flank',...patch});leases.push(lease);return lease;};
 try{await run({store,ledger,governor,requests,acquire,retire:()=>{current=false;}});}finally{for(const lease of leases)lease.release();store.dispose();for(const request of requests)request.cleanup();await flush();ledger.dispose();governor.dispose();assert.deepEqual(governor.diagnostics().used,zero);}
}
test('ordinary transcript reads retain original shared body and verified genuine N coverage',()=>fixture(async f=>{
 const a=f.acquire('a'),b=f.acquire('b');await flush();assert.equal(f.requests.length,1);assert.equal(f.requests[0].options.dependencyContext,undefined);await f.requests[0].complete();for(const lease of [a,b]){const value=await lease.ready;assert.equal(value.status,'ready');assert.equal(value.sequence,'N'.repeat(16));assert.equal(value.sourceVersion,'v1');}
}));
test('selected transcript dependency creates separately charged contextual delivery alongside already-dispatched ordinary body',()=>fixture(async f=>{
 const ordinary=f.acquire('ordinary');await flush();const selected=f.acquire('selected',{dependency:{context:'transcript-tool',token:{},isCurrent:()=>true}});await flush();assert.equal(f.requests.length,2,'selection must create real server demand, not mutate dispatched purpose');assert.equal(f.governor.diagnostics().used.readers,2);assert.deepEqual(f.requests[1].options.dependencyContext,{context:'transcript-tool',workspaceId:'work'});assert.equal(f.requests[1].options.purpose,'transcript-flank');selected.release();assert.equal(f.requests[1].options.signal.aborted,true);assert.equal(f.requests[0].options.signal.aborted,false);assert.equal(f.governor.diagnostics().used.readers,2);f.requests[1].cleanup();await flush();assert.equal(f.governor.diagnostics().used.readers,1);await f.requests[0].complete();assert.equal((await ordinary.ready).status,'ready');
}));
test('reference public acquire rejects caller transport context rather than passing it through an unaccounted body',()=>fixture(async f=>{
 assert.throws(()=>f.acquire('forged',{dependencyContext:{context:'transcript-tool',workspaceId:'other'}}),/context|transport/i);await flush();assert.equal(f.requests.length,0);
}));
test('selected transcript context cannot promote motif halo or uncurrent chosen-model token',()=>fixture(async f=>{
 for(const patch of [{purpose:'motif-halo',dependency:{context:'transcript-tool',token:{},isCurrent:()=>true}},{dependency:{context:'transcript-tool',token:{},isCurrent:()=>false}}])assert.throws(()=>f.acquire('invalid',patch),/context|dependency|current/i);await flush();assert.equal(f.requests.length,0);
}));
