import test from 'node:test';
import assert from 'node:assert/strict';
import {createReferenceSequenceStore,readReferenceSequenceCoverage} from '../shared/reference-sequence-store.js';
import {prepareReferenceStreamPresentation} from '../shared/reference-stream-presentation.js';
import {prepareReferenceStreamReceiver} from '../src/reference-stream-presentation-receiver.js';
import {fetchReferenceRegion} from '../src/reference-region-client.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const flush=async()=>{for(let i=0;i<120;i++)await Promise.resolve();};
async function fixture(rows,selected,run){
 const previous=globalThis.fetch,scope={actorId:'actor',sessionToken:{}},governor=createEvidenceResourceGovernor(policy.aggregate),ledger=createGovernedEvidenceResourceLedger({...scope,...policy.reference,governor,isCurrent:()=>true});let store,lease;
 try{
  globalThis.fetch=async()=>new Response(JSON.stringify({genome:'hg38',chrom:'chr1',start:0,end:16,sequence:'ACGT'.repeat(4),source:'UCSC',tracks:[],warnings:[],fetchedAt:'2026-10-30T00:00:00Z'}),{headers:{'content-type':'application/json'}});
  store=createReferenceSequenceStore({...scope,isCurrent:()=>true,maxConsumers:4,maxPending:1,resources:{...policy.reference,ledger,storeReservation:{...policy.reference.storeReservation,rowSlots:rows}},...(selected?{dependencyScope:{workspaceId:'workspace',isCurrent:()=>true}}:{}),request:fetchReferenceRegion});
  lease=store.acquire({source:{provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},chrom:'chr1',start:0,end:16,consumerId:'viewport',generation:{},purpose:'visible-sequence'});await lease.ready;await flush();
  await run({store,lease,ledger,governor,scope});
 }finally{lease?.release();store?.dispose();await flush();ledger.dispose();governor.dispose();globalThis.fetch=previous;assert.deepEqual(governor.diagnostics().used,zero);}
}
for(const [rows,selected]of[[332,false],[333,true]])test(`original ${rows}-row ${selected?'selected':'legacy'} store stays usable and denies unpaid typed bookkeeping before a ticket`,()=>fixture(rows,selected,async f=>{
 const coverage=f.lease.coverage(),before=f.ledger.diagnostics(),snapshot=f.store.stats().reservedSnapshotBytes;
 assert.ok(readReferenceSequenceCoverage(coverage,{actorId:'actor',genome:'hg38',chrom:'chr1'}));assert.equal(coverage.sequence,'ACGT'.repeat(4));
 await assert.rejects(prepareReferenceStreamPresentation(coverage),{name:'ResourceLimitError'});await assert.rejects(prepareReferenceStreamReceiver(coverage),{name:'ResourceLimitError'});await flush();
 assert.equal(f.store.stats().reservedSnapshotBytes,snapshot);assert.deepEqual(f.ledger.diagnostics().used,before.used);assert.equal(f.ledger.diagnostics().resources,before.resources,'unsupported typed entry creates no resource ticket');
 const again=f.store.lookup(coverage);assert.equal(again.status,'ready');assert.equal(again.sequence,coverage.sequence,'legacy covered lookup remains usable after typed refusal');
}));
for(const [rows,selected]of[[372,false],[373,true]])test(`declared ${rows}-row headroom supports typed presentation without altering the legacy floor`,()=>fixture(rows,selected,async f=>{
 let root,app,scene;try{root=await prepareReferenceStreamPresentation(f.lease.coverage());app=root.capture('app',Symbol('app'));scene=root.capture('scene',Symbol('scene'));assert.equal(app.value.sequence,'ACGT'.repeat(4));root.completePublication();app.release();app=null;assert.ok(scene.value);scene.release();scene=null;}finally{app?.release();scene?.release();root?.abandon();}
}));
