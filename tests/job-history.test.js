import test from 'node:test';
import assert from 'node:assert/strict';
import { observeJobStatus, MAX_STATUS_HISTORY } from '../server/job-history.js';
import { dispatchComputation, reconcileComputationJob } from '../server/computation-policy.js';

test('status history records observations without fabricated legacy events and bounds retained transitions',()=>{
  const job={id:'legacy',status:'completed',createdAt:1,updatedAt:2};
  assert.equal(observeJobStatus(job,{at:100,source:'reconciliation'}),true);
  assert.deepEqual(job.statusHistory.map(item=>[item.status,item.observedAt]),[['completed',100]]);
  assert.equal(observeJobStatus(job,{at:200}),false);assert.equal(job.snapshotObservedAt,200);
  for(let i=0;i<100;i++){job.status=i%2?'running':'queued';observeJobStatus(job,{at:300+i});}
  assert.equal(job.statusHistory.length,MAX_STATUS_HISTORY);
  assert.equal(job.statusHistory[0].observedAt,100);
  assert.equal(job.statusHistoryOmitted,101-MAX_STATUS_HISTORY);
  assert.equal(job.statusHistory.at(-1).observedAt,399);
});
test('durable lifecycle preserves immutable input and distinct terminal, unknown and reconciled snapshots',async()=>{
  for(const terminal of ['completed','failed','cancelled']){
    const workspace={id:crypto.randomUUID()},input={sequence:'ACGT'};let executions=0;
    const args={workspace,userId:'u',action:'alphafold3',provider:'configured-af3',input,authorization:{requestId:'request_001'},persist:async()=>{},execute:async()=>{executions++;return {id:'remote',status:'queued'};}};
    await dispatchComputation(args);const run=workspace.computationRuns[0];
    input.sequence='TTTT';assert.equal(run.input.sequence,'ACGT');
    reconcileComputationJob(workspace,{id:'remote',status:'running'});
    reconcileComputationJob(workspace,{id:'remote',status:terminal});
    const length=run.statusHistory.length;
    reconcileComputationJob(workspace,{id:'remote',status:terminal});
    assert.equal(run.statusHistory.length,length);
    assert.deepEqual(run.statusHistory.map(item=>item.status),['reserved','running','submitted','submitted',terminal]);
    assert.deepEqual(run.statusHistory.slice(2).map(item=>item.providerStatus),['queued','running',terminal]);
    assert.equal(executions,1);assert.ok(run.statusHistory.every(item=>Number.isFinite(item.observedAt)));
  }
  const workspace={id:crypto.randomUUID()};
  await dispatchComputation({workspace,userId:'u',action:'alphafold3',provider:'configured-af3',input:{sequence:'ACGT'},authorization:{requestId:'request_002'},persist:async()=>{},execute:async()=>({id:'remote',status:'failed',error:'Submission may have reached the backend; check it before retrying.'})});
  const run=workspace.computationRuns[0];assert.equal(run.statusHistory.at(-1).status,'unknown');
  reconcileComputationJob(workspace,{id:'remote',status:'completed'});
  assert.equal(run.statusHistory.at(-1).status,'completed');assert.equal(run.error,null);
  assert.equal(run.statusHistory.at(-2).status,'unknown');
});
