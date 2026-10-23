import test from 'node:test';
import assert from 'node:assert/strict';
import {EVIDENCE_PROGRESS_LIMITS} from '../shared/evidence-progress-wire.js';
import {evidenceReservationFromLimits,createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
import {createEvidencePayloadOwnership} from '../src/evidence-payload-ownership.js';
import {estimateEvidenceProjection,estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
const library=()=>import('../shared/evidence-runtime-policy.js'),Mi=1024*1024;
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},fields=Object.keys(zero);

test('explicit named policy is immutable and preserves literal original accepted wire limits',async()=>{
 const {evidenceRuntimePolicy}=await library(),policy=evidenceRuntimePolicy('desktop-wire-logical-v1');
 assert.equal(policy.units,'logical-accounting-v1');assert.equal(policy.wireLimits,EVIDENCE_PROGRESS_LIMITS);assert.deepEqual(policy.wireLimits,{maxFrameBytes:8*Mi,maxTotalBytes:32*Mi,terminalReserveBytes:64*1024,maxPageFrames:7,maxRowsPerPage:5000,maxObservedRows:35000,maxFinalRows:20000});
 assert.deepEqual(policy.evidence.readerPolicy,{priority:'evidence',reservation:evidenceReservationFromLimits(EVIDENCE_PROGRESS_LIMITS)});
 assert.deepEqual(policy.evidence.readerPolicy.reservation,{readers:1,transientBytes:440*Mi,retainedBytes:80*Mi,rowSlots:180000,keySlots:320*Mi});
 assert.deepEqual(policy.evidence.capacity,{readers:2,transientBytes:1536*Mi,retainedBytes:1024*Mi,rowSlots:4194304,keySlots:1280*Mi});
 assert.deepEqual(policy.evidence.cachePolicy,{maxEntries:96,maxBytes:32*Mi});assert.deepEqual(policy.evidence.projectionPolicy,{kind:'logical-v1',priority:'evidence'});
 assert.throws(()=>{policy.evidence.capacity.readers=20;},TypeError);assert.throws(()=>{policy.reference.priorityByPurpose['visible-sequence']='evidence';},TypeError);assert.equal(evidenceRuntimePolicy('desktop-wire-logical-v1'),policy);
 for(const value of [undefined,null,'auto','smaller',{},''])assert.throws(()=>evidenceRuntimePolicy(value),TypeError);
});

test('aggregate is checked E plus P, with visible-reference reserve that ordinary evidence cannot use',async()=>{
 const {evidenceRuntimePolicy}=await library(),p=evidenceRuntimePolicy('desktop-wire-logical-v1');
 assert.deepEqual(p.reference.capacity,{readers:2,transientBytes:128*Mi,retainedBytes:128*Mi,rowSlots:65536,keySlots:16*Mi});
 assert.deepEqual(p.reference.foregroundReserve,{readers:1,transientBytes:64*Mi,retainedBytes:36*Mi,rowSlots:16384,keySlots:4*Mi});
 for(const key of fields){assert.equal(p.aggregate.capacity[key],p.evidence.capacity[key]+p.reference.capacity[key]);assert.equal(p.aggregate.foregroundReserve[key],p.reference.foregroundReserve[key]);assert.ok(p.aggregate.capacity[key]-p.aggregate.foregroundReserve[key]>=p.evidence.capacity[key]);}
 assert.deepEqual(p.reference.transportLimits,{maxBodyBytes:Mi,maxDepth:64,maxRequestBases:100000});
 assert.deepEqual(p.reference.priorityByPurpose,{'visible-sequence':'foreground','motif-halo':'evidence','transcript-flank':'evidence',prefetch:'evidence'});assert.equal(p.reference.priorityByPurpose['priority:999'],undefined);
});

test('actual approved estimator admits a legal full-width five-terminal projection plus two decoders and envelope',async()=>{
 const {evidenceRuntimePolicy}=await library(),p=evidenceRuntimePolicy('desktop-wire-logical-v1'),sessionToken={},ledger=createEvidenceResourceLedger({actorId:'test',sessionToken,isCurrent:()=>true,capacity:p.evidence.capacity,foregroundReserve:zero}),scope={ledger,actorId:'test',sessionToken},inputs=[];
 try{
  for(let page=0;page<5;page++){const features=Object.freeze(Array.from({length:20000},(_,i)=>Object.freeze({id:'record-'+i,start:i,end:i+1}))),data=Object.freeze({id:'source',features,sourceVersion:'v1',sourceVersions:Object.freeze(['v1'])});
   const cost={...zero,retainedBytes:16*Mi,rowSlots:20000},ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...cost,readers:1}});await ticket.ready;
   const ownership=createEvidencePayloadOwnership({...scope,pin:ticket.retain({token:data,cost}),payload:data,allocation:{kind:'wire',role:'terminal',frameBytes:8*Mi,rows:20000}});ticket.finish();ticket.release();inputs.push({data,ownership});
  }
  const projection=estimateEvidenceProjection({scope,inputs,intentUnits:Mi,aliasCount:1,binCount:128}),envelope=estimateEvidenceEnvelope({intentUnits:Mi,aliasCount:1024});
  assert.equal(projection.counts.rows,100000);assert.equal(projection.counts.pageSlots,5);assert.equal(projection.counts.frameBytes,40*Mi);
  for(const key of fields){const amount=2*p.evidence.readerPolicy.reservation[key]+projection.reservation[key]+envelope.reservation[key];assert.ok(Number.isSafeInteger(amount));assert.ok(amount<=p.evidence.capacity[key],key+' headroom');}
  assert.throws(()=>estimateEvidenceEnvelope({intentUnits:Number.MAX_SAFE_INTEGER,aliasCount:1024}),{name:'ResourceLimitError'});
 }finally{for(const input of inputs)input.ownership.release();ledger.dispose();assert.deepEqual(ledger.diagnostics().used,zero);}
});
