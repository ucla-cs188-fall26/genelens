import test from 'node:test';
import assert from 'node:assert/strict';
import {createReferenceSequenceStore} from '../shared/reference-sequence-store.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected');
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const flush=async()=>{for(let i=0;i<120;i++)await Promise.resolve();};

test('selected store envelope funds four delivery-class references per pending task while legacy three-class floor is unchanged',async()=>{
 const scope={actorId:'actor',sessionToken:{}},governor=createEvidenceResourceGovernor(policy.aggregate),ledger=createGovernedEvidenceResourceLedger({...scope,...policy.reference,governor,isCurrent:()=>true}),stores=[],requests=[],leases=[];
 // Original maxConsumers4, maxPending1:4*(64+1)+4*1+3*1+64+1=332.
 const make=(rowSlots,selected)=>createReferenceSequenceStore({...scope,isCurrent:()=>true,maxConsumers:4,maxPending:1,resources:{...policy.reference,ledger,storeReservation:{...policy.reference.storeReservation,rowSlots}},...(selected?{dependencyScope:{workspaceId:'workspace',isCurrent:()=>true}}:{}),request:input=>new Promise((resolve,reject)=>{requests.push(input);input.signal.addEventListener('abort',()=>{input.onReaderCleanup({status:'confirmed',reason:'controlled-cancel'});reject(new DOMException('Retired','AbortError'));},{once:true});})});
 try{
  assert.throws(()=>make(332,true),/envelope|budget/i,'a fourth delivery reference cannot borrow the original three-class floor');
  const legacy=make(332,false);stores.push(legacy);legacy.dispose();await flush();
  const store=make(333,true);stores.push(store);await flush();
  for(const [index,purpose] of ['prefetch','motif-halo','transcript-flank','visible-sequence'].entries()){
   leases.push(store.acquire({source:{provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},chrom:'chr1',start:0,end:16,consumerId:'class-'+index,generation:{},purpose,...(index===2?{dependency:{context:'transcript-tool',token:{},isCurrent:()=>true}}:{})}));await flush();
  }
  assert.equal(requests.length,4,JSON.stringify({purposes:requests.map(row=>row.purpose),states:leases.map(lease=>lease.snapshot().resourceState)}));assert.deepEqual(requests.map(row=>row.purpose),['prefetch','motif-halo','transcript-flank','visible-sequence']);assert.equal(requests[2].dependencyContext.context,'transcript-tool');assert.equal(governor.diagnostics().used.readers,4);assert.equal(store.stats().pending,1,'four physical classes still share one canonical scientific task');
 }finally{for(const lease of leases)lease.release();for(const store of stores)store.dispose();await flush();ledger.dispose();governor.dispose();assert.deepEqual(governor.diagnostics().used,zero);}
});
