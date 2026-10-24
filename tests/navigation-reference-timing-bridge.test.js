import test from 'node:test';
import assert from 'node:assert/strict';
import {createNavigationTimingRecorder} from '../shared/navigation-timing.js';
import {createReferenceSequenceStore} from '../shared/reference-sequence-store.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {fetchReferenceRegion} from '../src/reference-region-client.js';

const metadata={intervalSize:4,lodFrom:'sequence',lodTo:'sequence',source:'ucsc-reference'};
async function fixture(run,{differentClock=false,foreignGeneration=false,clonePlan=false,rewindClock=false}={}){
 let tick=100;const now=()=>++tick,policy=evidenceRuntimePolicy('desktop-wire-logical-v1'),scope={actorId:'bridge',sessionToken:{}},governor=createEvidenceResourceGovernor(policy.aggregate),ledger=createGovernedEvidenceResourceLedger({governor,...scope,isCurrent:()=>true,...policy.reference});
 const recorder=createNavigationTimingRecorder({now}),owner=recorder.activate(),handle=recorder.begin(owner,metadata),prior=globalThis.fetch;let lease;
 const store=createReferenceSequenceStore({...scope,isCurrent:()=>true,resources:{...policy.reference,ledger},timingNow:differentClock?()=>now():now,request:fetchReferenceRegion});
 try{
  globalThis.fetch=async()=>new Response(JSON.stringify({genome:'hg38',chrom:'chr1',start:0,end:4,sequence:'ACGT',source:'UCSC',tracks:[],warnings:[],fetchedAt:'2026-10-23T00:00:00Z'}),{headers:{'content-type':'application/json'}});
  assert.equal(typeof recorder.referenceObservers,'function');const observers=recorder.referenceObservers(handle);
  if(rewindClock)tick=10;
  const query={source:{provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},chrom:'chr1',start:0,end:4};
  store.coverage({...query,onTiming:observers.onTiming});
  lease=store.acquire({...query,consumerId:'viewport',purpose:'visible-sequence',...observers,...(foreignGeneration?{generation:{}}:{}),...(clonePlan?{onTimingPlan:plan=>observers.onTimingPlan({...plan})}:{})});await lease.ready;
  await run({recorder,owner,handle,store,query,observers,read:()=>recorder.snapshot(owner).samples[0]});
 }finally{lease?.release();store.dispose();ledger.dispose();governor.dispose();recorder.dispose();globalThis.fetch=prior;}
}
test('actual branded required windows retain original times in a separate navigation namespace',()=>fixture(async f=>{
 const sample=f.read();assert.equal(sample.requiredReference.status,'complete');assert.equal(sample.requiredReference.winningRecordingComplete,true);assert.ok(sample.requiredReference.winningWindows.network.start>=0);assert.ok(sample.requiredReference.winningWindows.decode.end>sample.requiredReference.winningWindows.network.end);assert.equal(sample.durations.network,null,'inclusive physical windows must not fill incompatible singular stage slots');assert.equal(sample.segments.cache,'cold');
 assert.equal(f.recorder.finalize(f.handle),true);const closed=f.read();f.observers.onTiming('cache-hit');assert.deepEqual(f.read(),closed);assert.equal(JSON.stringify(closed).includes('hg38'),false);assert.equal(JSON.stringify(closed).includes('chr1'),false);
}));
test('numerically similar clocks cannot qualify a required-window proof',()=>fixture(async f=>{assert.equal(f.read().requiredReference.status,'unavailable');assert.equal(f.read().requiredReference.reason,'clock-or-generation-mismatch');},{differentClock:true}));
for(const option of ['foreignGeneration','clonePlan'])test(`${option} cannot substitute a different lease into a navigation`,()=>fixture(async f=>{assert.equal(f.read().requiredReference.status,'unavailable');assert.equal(f.read().requiredReference.reason,'clock-or-generation-mismatch');},{[option]:true}));
test('physical times before the actual intent are unavailable rather than clamped to zero',()=>fixture(async f=>{const value=f.read().requiredReference;assert.equal(value.status,'invalid');assert.equal(value.reason,'physical-time-before-intent');assert.equal(value.winningRecordingComplete,false);assert.equal(value.winningWindows.network,null);},{rewindClock:true}));
test('cache-only current lease keeps physical endpoints null and retired callbacks cannot cross owners',()=>fixture(async f=>{
 const handle=f.recorder.begin(f.owner,metadata),observers=f.recorder.referenceObservers(handle),lease=f.store.acquire({...f.query,consumerId:'cached',purpose:'visible-sequence',...observers});await lease.ready;
 const sample=f.recorder.snapshot(f.owner).samples[1];assert.equal(sample.requiredReference.winningRecordingComplete,true);assert.equal(sample.requiredReference.winningWindows.network,null);const next=f.recorder.activate();observers.onTiming('cache-hit');assert.equal(f.recorder.snapshot(next).samples.length,0);lease.release();
}));
test('picking preparation and actual drawn letters retain independent observed order',()=>{
 let at=0;const recorder=createNavigationTimingRecorder({now:()=>at}),owner=recorder.activate(),handle=recorder.begin(owner,metadata);at=2;assert.equal(recorder.mark(handle,'base-picking-ready'),true);at=5;assert.equal(recorder.mark(handle,'exact-bases'),true);assert.equal(recorder.snapshot(owner).samples[0].durations.basePicking,2);recorder.dispose();
});
