import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {createEvidenceSharedReader} from '../src/evidence-shared-reader.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const reservation={readers:1,transientBytes:8192,retainedBytes:65536,rowSlots:256,keySlots:4096};
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
test('actual shared-reader observers wait for aggregate admission and old cleanup alone unblocks a new session',async()=>{
 const governor=createEvidenceResourceGovernor({capacity:reservation,foregroundReserve:zero}),runs=[],factories=[],ledgers=[],leases=[];
 function factory(){
  const scope={actorId:'verified-actor',sessionToken:{}},ledger=createGovernedEvidenceResourceLedger({...scope,governor,isCurrent:()=>true,capacity:reservation,foregroundReserve:zero});ledgers.push(ledger);
  const reader=createEvidenceSharedReader({...scope,resourceLedger:ledger,resourcePolicy:{reservation,priority:'evidence'},isCurrent:()=>true,request:options=>new Promise((resolve,reject)=>{
   runs.push(options);options.signal.addEventListener('abort',()=>reject(new DOMException('Owned reader aborted.','AbortError')),{once:true});
  })});factories.push(reader);return reader;
 }
 const input={intent:{id:'visible',source:'UCSC',catalogId:'catalog',sourceTrack:'catalog',assembly:'hg38'},assembly:'hg38',chrom:'chr1',tile:{start:0,end:16}};
 try{
  const first=factory().acquire(input);leases.push(first);await flush();assert.equal(runs.length,1);first.release();await assert.rejects(first.ready,{name:'AbortError'});assert.equal(runs[0].signal.aborted,true);
  const second=factory().acquire(input);leases.push(second);const states=[],unsubscribe=second.subscribeResource(state=>states.push(state.status));
  try{await flush();assert.equal(runs.length,1,'new child local admission cannot start native work');assert.equal(second.snapshot().status,'waiting');assert.deepEqual(states,['waiting']);assert.equal(governor.diagnostics().used.readers,1);
   runs[0].onReaderCleanup({status:'confirmed'});await flush();assert.equal(runs.length,2);assert.equal(second.snapshot().status,'admitted');assert.deepEqual(states,['waiting','admitted']);assert.equal(governor.diagnostics().used.readers,1);
   runs[0].onReaderCleanup({status:'confirmed'});assert.equal(governor.diagnostics().used.readers,1,'late old cleanup cannot finish replacement');
   second.release();await assert.rejects(second.ready,{name:'AbortError'});assert.equal(governor.diagnostics().used.readers,1);runs[1].onReaderCleanup({status:'confirmed'});await flush();assert.deepEqual(governor.diagnostics().used,zero);
  }finally{unsubscribe();}
 }finally{
  for(const lease of leases)lease.release();for(const reader of factories)reader.dispose();for(const run of runs)run.onReaderCleanup({status:'confirmed'});await flush();for(const ledger of ledgers)ledger.dispose();governor.dispose();assert.deepEqual(governor.diagnostics().used,zero);
 }
});
