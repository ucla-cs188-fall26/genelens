import test from 'node:test';
import assert from 'node:assert/strict';
import {EVIDENCE_PROGRESS_LIMITS} from '../shared/evidence-progress-wire.js';
import {evidenceReservationFromLimits,createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
import {createEvidencePayloadOwnership,createEvidenceCompositeOwnership,registerEvidencePayloadView} from '../src/evidence-payload-ownership.js';
import {estimateEvidenceProjection,estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
const library=()=>import('../shared/evidence-runtime-policy.js'),Mi=1024*1024;
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},fields=Object.keys(zero);

test('explicit named policy is immutable and preserves literal original accepted wire limits',async()=>{
 const {evidenceRuntimePolicy}=await library(),policy=evidenceRuntimePolicy('desktop-wire-logical-v1');
 assert.equal(policy.units,'logical-accounting-v1');assert.equal(policy.wireLimits,EVIDENCE_PROGRESS_LIMITS);assert.deepEqual(policy.wireLimits,{maxFrameBytes:8*Mi,maxTotalBytes:32*Mi,terminalReserveBytes:64*1024,maxPageFrames:7,maxRowsPerPage:5000,maxObservedRows:35000,maxFinalRows:20000});
 assert.deepEqual(policy.evidence.readerPolicy,{priority:'evidence',reservation:evidenceReservationFromLimits(EVIDENCE_PROGRESS_LIMITS)});
 assert.deepEqual(policy.evidence.readerPolicy.reservation,{readers:1,transientBytes:440*Mi,retainedBytes:80*Mi,rowSlots:180000,keySlots:320*Mi});
 assert.deepEqual(policy.evidence.capacity,{readers:2,transientBytes:12288*Mi,retainedBytes:8192*Mi,rowSlots:1073741824,keySlots:10240*Mi});
 assert.deepEqual(policy.evidence.cachePolicy,{maxEntries:96,maxBytes:32*Mi});assert.deepEqual(policy.evidence.projectionPolicy,{kind:'logical-v1',priority:'evidence'});
 assert.throws(()=>{policy.evidence.capacity.readers=20;},TypeError);assert.throws(()=>{policy.reference.priorityByPurpose['visible-sequence']='evidence';},TypeError);assert.equal(evidenceRuntimePolicy('desktop-wire-logical-v1'),policy);
 for(const value of [undefined,null,'auto','smaller',{},''])assert.throws(()=>evidenceRuntimePolicy(value),TypeError);
});

test('aggregate is checked E plus P, with visible-reference reserve that ordinary evidence cannot use',async()=>{
 const {evidenceRuntimePolicy}=await library(),p=evidenceRuntimePolicy('desktop-wire-logical-v1');
 assert.equal(p.revision,'p-reader3-20261023');assert.deepEqual(p.reference.capacity,{readers:3,transientBytes:192*Mi,retainedBytes:128*Mi,rowSlots:65536,keySlots:16*Mi});
 assert.deepEqual(p.reference.foregroundReserve,{readers:1,transientBytes:64*Mi,retainedBytes:36*Mi,rowSlots:16384,keySlots:4*Mi});
 for(const key of fields){assert.equal(p.aggregate.capacity[key],p.evidence.capacity[key]+p.reference.capacity[key]);assert.equal(p.aggregate.foregroundReserve[key],p.reference.foregroundReserve[key]);assert.ok(p.aggregate.capacity[key]-p.aggregate.foregroundReserve[key]>=p.evidence.capacity[key]);}
 assert.deepEqual(p.reference.transportLimits,{maxBodyBytes:Mi,maxDepth:64,maxRequestBases:100000});
 assert.deepEqual(p.reference.priorityByPurpose,{'visible-sequence':'foreground','motif-halo':'evidence','transcript-flank':'evidence',prefetch:'evidence'});assert.equal(p.reference.priorityByPurpose['priority:999'],undefined);
 assert.deepEqual(p.reference.serverClassByPurpose,{'visible-sequence':'foreground','motif-halo':'background','transcript-flank':'background',prefetch:'prefetch'});
});

test('two separately charged lower-class deliveries leave the actual third P1 reservation available',async()=>{
 const {evidenceRuntimePolicy}=await library(),p=evidenceRuntimePolicy('desktop-wire-logical-v1'),sessionToken={},governor=createEvidenceResourceGovernor(p.aggregate),ledger=createGovernedEvidenceResourceLedger({governor,actorId:'actor',sessionToken,isCurrent:()=>true,capacity:p.reference.capacity,foregroundReserve:p.reference.foregroundReserve}),tickets=[];let storePin;
 try{
  const store=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:p.reference.storeReservation});tickets.push(store);await store.ready;storePin=store.retain({token:Object.freeze({}),cost:p.reference.storeReservation});store.finish();
  const lower=[];for(const purpose of ['prefetch','motif-halo']){const ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:p.reference.priorityByPurpose[purpose],reservation:p.reference.nativeReservation});tickets.push(ticket);lower.push(ticket);}
  for(let i=0;i<40;i++)await Promise.resolve();assert.equal(governor.diagnostics().used.readers,2);await Promise.all(lower.map(ticket=>ticket.ready));
  const visible=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:p.reference.nativeReservation});tickets.push(visible);await visible.ready;assert.equal(governor.diagnostics().used.readers,3);assert.equal(governor.diagnostics().used.transientBytes,192*Mi);
  assert.equal(p.aggregate.capacity.readers,5);assert.equal(p.aggregate.capacity.transientBytes,12480*Mi);
 }finally{for(const ticket of tickets){ticket.release();ticket.finish();}storePin?.release();ledger.dispose();governor.dispose();assert.deepEqual(governor.diagnostics().used,zero);}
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

test('five qualified incomplete root+metadata inputs count80Mi and only actual5000-row pages each',async()=>{
 const {evidenceRuntimePolicy}=await library(),p=evidenceRuntimePolicy('desktop-wire-logical-v1'),sessionToken={},ledger=createEvidenceResourceLedger({actorId:'test',sessionToken,isCurrent:()=>true,capacity:p.evidence.capacity,foregroundReserve:zero}),scope={ledger,actorId:'test',sessionToken},inputs=[],handles=[];
 const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;};
 const fund=async(payload,role,rows)=>{const cost={...zero,retainedBytes:16*Mi,rowSlots:rows},ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...cost,readers:1}});await ticket.ready;const owner=createEvidencePayloadOwnership({...scope,pin:ticket.retain({token:payload,cost}),payload,allocation:{kind:'wire',role,frameBytes:8*Mi,rows}});ticket.finish();ticket.release();handles.push(owner);return owner;};
 try{
  for(let slot=0;slot<5;slot++){
   const page=freeze({start:slot*5000,end:(slot+1)*5000,depth:0,features:Array.from({length:5000},(_,i)=>({id:'row-'+slot+'-'+i,start:slot*5000+i,end:slot*5000+i+1})),returnedRows:5000,truncated:true,sourceVersion:'v1',fetchedAt:'observed'});
   const root=freeze({...page,id:'source',status:'partial',truncated:true,sourceVersions:['v1'],versionStatus:'consistent',retrievals:[{start:page.start,end:page.end,sourceVersion:'v1',fetchedAt:'observed'}],completeness:{complete:false,returned:5000,mappingIncomplete:false,invalidRows:0}});
   const rootOwner=await fund(page,'page',5000);registerEvidencePayloadView(rootOwner,root,{kind:'root',id:'source'},scope);
   const error=freeze({code:'COMPLETION_FAILED',message:'bounded metadata '+slot}),metadataOwner=await fund(error,'incomplete',0),ownership=createEvidenceCompositeOwnership([rootOwner,metadataOwner],scope);handles.push(ownership);
   const data=freeze({...root,completionError:error.message,completeness:{...root.completeness,complete:false}});registerEvidencePayloadView(ownership,data,{kind:'incomplete',base:root,error,id:'source'},scope);inputs.push({data,ownership});
  }
  // Allocation receipts deliberately use accepted frame maxima to prove
  // conservative LOGICAL headroom, not literal encoded fixture byte sizes.
  const actual=estimateEvidenceProjection({scope,inputs,intentUnits:Mi,aliasCount:1,binCount:128});
  assert.deepEqual(actual.counts,{frameBytes:80*Mi,rows:25000,versionEntries:10,pageSlots:5,intentUnits:Mi,aliasCount:1,binCount:128});
  assert.deepEqual(actual.reservation,{readers:0,transientBytes:340270080,retainedBytes:170400768,rowSlots:508544,keySlots:339747008});
  // Independent D80Mi/R100k/V10/P5 bound combines maxima that need not occur
  // in one legal page. Never forge20000 rows into a5000-row page to test it.
  const conservative={...actual.reservation,rowSlots:2008544},envelope=estimateEvidenceEnvelope({intentUnits:Mi,aliasCount:1024});
  for(const key of fields)assert.ok(2*p.evidence.readerPolicy.reservation[key]+conservative[key]+envelope.reservation[key]<=p.evidence.capacity[key],key+' independent-max headroom');
 }finally{for(const handle of handles)handle.release();ledger.dispose();assert.deepEqual(ledger.diagnostics().used,zero);}
});
