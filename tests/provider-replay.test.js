import test from 'node:test';
import assert from 'node:assert/strict';
import {observeProviderReplay} from '../server/provider-replay.js';
import {historicalProviderJobs,historicalStructureEvidence} from '../shared/provider-replay.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {archiveSupplement} from '../shared/archive-format.js';
import {initialState} from '../shared/model.js';
import {testAF3ProviderConfiguration} from './helpers/alphafold-provider-fixture.js';
import {prepareAF3ProviderSubmission} from '../server/alphafold-submission-preparation.js';
const fixture=()=>({workspace:{id:'w',revision:2},job:{id:'job',input:{name:'original',sequences:[{protein:{sequence:'MPEPTIDE'}}]},inputHash:'immutable-hash',createdAt:10,status:'submitting'}});

test('historical jobs and inert archive roundtrip retain the original provider declaration, never a later replacement',async()=>{
 const {job}=fixture(),state=initialState(),workspace={id:'contract-archive',revision:0,initial:state,state:structuredClone(state),events:[],alphafoldJobs:[job],proteinSearchJobs:[]},config=testAF3ProviderConfiguration();
 const prepared=prepareAF3ProviderSubmission({sequence:'ACGT'},config,config.providerContract,1);
 job.input=prepared.input;job.providerContract=prepared.providerContract;observeProviderReplay(workspace,job,{at:10});
 const recorded=structuredClone(job.providerContract);
 job.providerContract=structuredClone(recorded);job.providerContract.manifest.model.name='A later declaration is not historical evidence';job.status='running';observeProviderReplay(workspace,job,{at:20});
 assert.deepEqual(historicalProviderJobs([job],{revision:0,at:21})[0].providerContract,recorded);
 const bundle=JSON.parse(JSON.stringify(await createProjectArchive(workspace)));assert.equal(await verifyProjectArchive(bundle),true);validateProjectBundle(bundle);
 const archived=archiveSupplement(bundle.archive,'alphafoldJobs');assert.deepEqual(historicalProviderJobs(archived,{revision:0,at:21})[0].providerContract,recorded);assert.equal(bundle.archive.replay.executeScientificRequests,false);
});

test('legacy provider replay never gains a later declaration added after its original input observation',()=>{
 const {workspace,job}=fixture();observeProviderReplay(workspace,job,{at:10});
 const config=testAF3ProviderConfiguration();job.providerContract=prepareAF3ProviderSubmission({sequence:'ACGT'},config,config.providerContract,1).providerContract;job.status='running';observeProviderReplay(workspace,job,{at:20});
 assert.equal(historicalProviderJobs([job],{revision:2,at:21})[0].providerContract,undefined);
});
test('historical provider state requires both revision and observation time; never spreads later output',()=>{
  const {workspace,job}=fixture();observeProviderReplay(workspace,job,{at:10});job.remoteId='provider1';job.status='running';observeProviderReplay(workspace,job,{at:20});job.status='completed';job.results={value:'completed later'};observeProviderReplay(workspace,job,{at:30});
  assert.equal(historicalProviderJobs([job],{revision:2,at:25})[0].status,'running');assert.equal(historicalProviderJobs([job],{revision:2,at:25})[0].results,undefined);
  assert.deepEqual(historicalProviderJobs([job],{revision:1,at:100}),[]);assert.deepEqual(historicalProviderJobs([job],{revision:2,at:9}),[]);
  job.input.name='future draft';job.results.value='future mutation';job.error='future error';
  const past=historicalProviderJobs([job],{revision:2,at:31})[0];assert.equal(past.input.name,'original');assert.deepEqual(past.results,{value:'completed later'});assert.equal(past.error,undefined);assert.equal(past.remoteId,'provider1');
});
test('same-status changed outputs are stored; duplicate observations do not rewrite historical timestamps',()=>{
  const {workspace,job}=fixture();job.status='completed';job.results={score:1};observeProviderReplay(workspace,job,{at:10});observeProviderReplay(workspace,job,{at:20});assert.equal(job.replaySnapshots.length,1);assert.equal(job.replaySnapshots[0].observedAt,10);
  job.results={score:2};observeProviderReplay(workspace,job,{at:30});assert.equal(job.replaySnapshots.length,2);assert.equal(historicalProviderJobs([job],{revision:2,at:25})[0].results.score,1);
});
test('pre-dispatch failure, unknown outcome, cancellation and reconciliation retain observed chronology',()=>{
  const {workspace,job}=fixture();
  for(const [index,status] of ['submitting','failed','unknown','running','cancelled'].entries()){job.status=status;job.cancellation=status==='cancelled'?{status:'confirmed'}:null;observeProviderReplay(workspace,job,{at:10+index,source:['reservation','pre-dispatch-rejection','restart-recovery','provider-poll','cancellation-response'][index]});}
  for(const [index,status] of ['submitting','failed','unknown','running','cancelled'].entries())assert.equal(historicalProviderJobs([job],{revision:2,at:10.5+index})[0].status,status);
  assert.equal(historicalProviderJobs([job],{revision:2,at:15})[0].cancellation.status,'confirmed');
});
test('legacy jobs, missing cutoff metadata and incomplete snapshot identity stay unavailable, never backfilled',()=>{
  const {workspace,job}=fixture();job.status='completed';job.results={old:true};job.updatedAt=1;job.statusHistory=[{status:'completed',observedAt:1}];
  assert.deepEqual(historicalProviderJobs([job],{revision:2,at:100}),[]);observeProviderReplay(workspace,job,{at:100});assert.deepEqual(historicalProviderJobs([job],{revision:2,at:99}),[]);
  for(const cutoff of [null,{revision:null,at:100},{revision:2,at:null},{revision:2,at:'bad'}])assert.deepEqual(historicalProviderJobs([job],cutoff),[]);
});
test('bounded retention exposes a historical gap instead of carrying the first state through omitted transitions',()=>{
  const {workspace,job}=fixture();
  for(let at=1;at<=45;at++){job.status=at%2?'running':'queued';observeProviderReplay(workspace,job,{at});}
  assert.equal(job.replaySnapshots.length,32);assert.equal(job.replaySnapshotsOmitted,13);assert.equal(job.replaySnapshots[0].observedAt,1);
  assert.deepEqual(historicalProviderJobs([job],{revision:2,at:10}),[]);assert.equal(historicalProviderJobs([job],{revision:2,at:46})[0].status,'running');
});
test('oversized historical output is explicitly omitted and never substituted from current job',()=>{
  const {workspace,job}=fixture();job.status='completed';job.results={huge:'A'.repeat(300_000)};observeProviderReplay(workspace,job,{at:10});
  const past=historicalProviderJobs([job],{revision:2,at:11})[0];assert.equal(past.results,undefined);assert.match(past.outputUnavailable.sha256,/^[a-f0-9]{64}$/);assert(past.outputUnavailable.bytes>300_000);assert(Buffer.byteLength(JSON.stringify(job.replaySnapshots))<256_000);
});
test('huge error and nested cancellation metadata stay bounded with explicit status-only omission',()=>{
  const {workspace,job}=fixture();job.error='E'.repeat(2_100_000);job.pollError=job.error;job.cancellation={status:'unknown',nested:{message:job.error}};
  observeProviderReplay(workspace,job,{at:10});job.status='failed';observeProviderReplay(workspace,job,{at:20});
  assert(Buffer.byteLength(JSON.stringify({input:job.replayInput,snapshots:job.replaySnapshots}))<2_000_000);
  const past=historicalProviderJobs([job],{revision:2,at:21})[0];assert.equal(past.status,'failed');assert.equal(past.error,undefined);assert.equal(past.cancellation,undefined);assert.match(past.observationUnavailable.reason,/Only the reported status/);assert.match(past.observationUnavailable.sha256,/^[a-f0-9]{64}$/);
});
test('structure snapshots require retrieval completion time and original revision, not merely early origin capture',()=>{
  const rows=[{id:'past',recordedAt:new Date(10).toISOString(),origin:{revision:2}},{id:'future-completion',recordedAt:new Date(30).toISOString(),origin:{revision:2,capturedAt:new Date(1).toISOString()}},{id:'future-revision',recordedAt:new Date(5).toISOString(),origin:{revision:3}},{id:'legacy',origin:{revision:0}}];
  assert.deepEqual(historicalStructureEvidence(rows,{revision:2,at:20}).map(row=>row.id),['past']);assert.deepEqual(historicalStructureEvidence(rows,{revision:2,at:null}),[]);
});
test('coherent archive roundtrip retains provider snapshots as inert imported provenance',async()=>{
  const {job}=fixture(),state=initialState(),workspace={id:'archive-work',revision:0,initial:state,state:structuredClone(state),events:[],alphafoldJobs:[job],proteinSearchJobs:[]};observeProviderReplay(workspace,job,{at:10});job.status='completed';job.results={answer:42};observeProviderReplay(workspace,job,{at:20});
  const bundle=JSON.parse(JSON.stringify(await createProjectArchive(workspace)));assert.equal(await verifyProjectArchive(bundle),true);validateProjectBundle(bundle);
  // Matches import's inert archivedSnapshots path, not executable job lists.
  const imported={archivedSnapshots:bundle.archive};assert.equal(imported.alphafoldJobs,undefined);
  const stored=archiveSupplement(imported.archivedSnapshots,'alphafoldJobs');
  assert.equal(historicalProviderJobs(stored,{revision:0,at:15})[0].status,'submitting');assert.deepEqual(historicalProviderJobs(stored,{revision:0,at:21})[0].results,{answer:42});assert.equal(bundle.archive.replay.executeScientificRequests,false);
});
test('equal-millisecond observations and negative cutoffs cannot establish historical ordering',()=>{
  const {workspace,job}=fixture();observeProviderReplay(workspace,job,{at:10});job.status='completed';job.results={future:true};observeProviderReplay(workspace,job,{at:20});
  assert.deepEqual(historicalProviderJobs([job],{revision:2,at:10}),[]);assert.equal(historicalProviderJobs([job],{revision:2,at:20})[0].status,'submitting');assert.deepEqual(historicalProviderJobs([job],{revision:2,at:-1}),[]);
  assert.deepEqual(historicalStructureEvidence([{recordedAt:20,origin:{revision:2}}],{revision:2,at:20}),[]);
});
