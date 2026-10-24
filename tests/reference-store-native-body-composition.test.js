import test from 'node:test';
import assert from 'node:assert/strict';
import {createReferenceSequenceStore} from '../shared/reference-sequence-store.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {fetchReferenceRegion} from '../src/reference-region-client.js';
const Mi=1024*1024,zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},capacity={readers:3,transientBytes:192*Mi,retainedBytes:128*Mi,rowSlots:65536,keySlots:16*Mi},foregroundReserve={readers:1,transientBytes:64*Mi,retainedBytes:36*Mi,rowSlots:16384,keySlots:4*Mi};
const resources={nativeReservation:{readers:1,transientBytes:64*Mi,retainedBytes:2*Mi,rowSlots:8192,keySlots:4*Mi},storeReservation:{...zero,retainedBytes:32*Mi,rowSlots:8192},priorityByPurpose:{'visible-sequence':'foreground','motif-halo':'evidence','transcript-flank':'evidence',prefetch:'evidence'},serverClassByPurpose:{'visible-sequence':'foreground','motif-halo':'background','transcript-flank':'background',prefetch:'prefetch'}};
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
async function fixture(run){
 const original=globalThis.fetch,sessionToken={},governor=createEvidenceResourceGovernor({capacity,foregroundReserve}),ledger=createGovernedEvidenceResourceLedger({governor,actorId:'actor',sessionToken,isCurrent:()=>true,capacity,foregroundReserve}),requests=[],leases=[];let store;
 try{
  globalThis.fetch=async(url,{signal})=>{const request={url,signal,cancels:0};requests.push(request);const body=new ReadableStream({start(controller){request.controller=controller;},cancel(){request.cancels++;return new Promise(resolve=>request.finishCancel=resolve);}});request.body=body;return new Response(body,{headers:{'content-type':'application/json'}});};
  store=createReferenceSequenceStore({actorId:'actor',sessionToken,resources:{ledger,...resources},request:fetchReferenceRegion});
  const acquire=purpose=>{const lease=store.acquire({source:{provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},chrom:'chr1',start:0,end:16,consumerId:purpose,generation:{},purpose});leases.push(lease);return lease;};
  const deliver=(request,sequence='N'.repeat(16),patch={})=>{request.controller.enqueue(new TextEncoder().encode(JSON.stringify({genome:'hg38',chrom:'chr1',start:0,end:16,sequence,source:'UCSC',tracks:[],warnings:[],fetchedAt:'2026-10-23T00:00:00Z',...patch})));request.controller.close();request.closed=true;};
  await run({governor,ledger,store,requests,acquire,deliver});
 }finally{
  try{for(const lease of leases)lease.release();store?.dispose();for(const request of requests)request.finishCancel?.();await flush();ledger.dispose();governor.dispose();assert.deepEqual(governor.diagnostics().used,zero);assert.ok(requests.every(request=>!request.body.locked));}
  finally{globalThis.fetch=original;}
 }
}

test('actual fetch/client/native reader/store adopt once while other two real body cancellations stay charged',()=>fixture(async f=>{
 const a=f.acquire('prefetch');await flush();const b=f.acquire('motif-halo');await flush();const c=f.acquire('visible-sequence');await flush();assert.equal(f.requests.length,3);assert.equal(f.governor.diagnostics().used.readers,3);
 f.deliver(f.requests[1]);const values=await Promise.all([a.ready,b.ready,c.ready]);await flush();assert.ok(values.every(value=>value.status==='ready'&&value.sequence==='N'.repeat(16)));assert.equal(f.store.stats().entries,1);assert.equal(f.governor.diagnostics().used.readers,2);assert.ok(f.requests[0].signal.aborted);assert.ok(f.requests[2].signal.aborted);assert.equal(f.requests[0].cancels,1);assert.equal(f.requests[2].cancels,1);
 f.requests[0].finishCancel();await flush();assert.equal(f.governor.diagnostics().used.readers,1);f.requests[2].finishCancel();await flush();assert.equal(f.governor.diagnostics().used.readers,0);assert.equal(f.governor.diagnostics().used.retainedBytes,32*Mi);
}));

test('two actual current native bodies observed before resolution cannot race conflicting bytes into ready',()=>fixture(async f=>{
 const a=f.acquire('prefetch');await flush();const b=f.acquire('visible-sequence');await flush();assert.equal(f.requests.length,2);f.deliver(f.requests[0],'N'.repeat(16));f.deliver(f.requests[1],'A'.repeat(16));const values=await Promise.all([a.ready,b.ready]);await flush();assert.ok(values.every(value=>value.status==='failed'&&value.sequence===undefined));assert.equal(f.store.stats().entries,0);assert.equal(f.governor.diagnostics().used.readers,0);
}));
