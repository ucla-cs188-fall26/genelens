import test from 'node:test';
import assert from 'node:assert/strict';
import {reserveComputation,dispatchComputation} from '../server/computation-policy.js';
import {findOutstandingAnalysis,inputHash,unresolvedRunBlocksSubmission} from '../shared/analysis-run.js';
const input={kind:'motif',input:{sequence:'ACGT',pattern:'AC'}},action='optimization',provider='local-optimizer';
const request=id=>({action,provider,input,authorization:{requestId:id}});
test('cross-ID outstanding requests are rejected atomically, user isolation and terminal deliberate reruns preserved',()=>{
  for(const status of ['reserved','running','submitted','unknown']){
    const workspace={id:'w'};const {run}=reserveComputation(workspace,'alice',request('first-request'));run.status=status;
    assert.equal(reserveComputation(workspace,'alice',request('first-request')).existing,true);
    assert.throws(()=>reserveComputation(workspace,'alice',request('second-request')),/outstanding/);
    assert.equal(reserveComputation(workspace,'bob',request('other-user-request')).existing,false);
    run.status='completed';assert.equal(reserveComputation(workspace,'alice',request('terminal-rerun')).existing,false);
  }
});
test('two concurrent fresh IDs cannot execute twice even if both browser preflights saw no prior run',async()=>{
  const workspace={id:'race'},args={workspace,userId:'alice',action,provider,input,persist:async()=>{}};let count=0,release;
  const gate=new Promise(resolve=>release=resolve);
  const first=dispatchComputation({...args,authorization:{requestId:'first-race-request'},execute:async()=>{count++;await gate;return {status:'completed'};}});
  await assert.rejects(dispatchComputation({...args,authorization:{requestId:'second-race-request'},execute:async()=>{count++;return {};}}),/outstanding/);
  release();await first;assert.equal(count,1);assert.equal(workspace.computationRuns.length,1);
});
test('reload preflight restores exact outstanding original, including running and unknown, without an execution callback',async()=>{
  const record={id:'original-request',workspaceId:'w',action,provider,input,inputHash:await inputHash(input),status:'running'};let reads=0;
  const args={workspaceId:'w',action,provider,module:'motif',input:input.input,readSummaries:async()=>({runs:[record]}),readRun:async id=>{reads++;assert.equal(id,record.id);return record;}};
  const restored=await findOutstandingAnalysis(args);assert.equal(restored.id,record.id);assert.equal(restored.status,'running');assert.equal(unresolvedRunBlocksSubmission(restored,input.input),true);assert.equal(reads,1);
  record.status='unknown';assert.equal((await findOutstandingAnalysis(args)).status,'unknown');
  record.status='completed';assert.equal(await findOutstandingAnalysis(args),null);
  record.status='running';await assert.rejects(findOutstandingAnalysis({...args,readRun:async()=>({...record,workspaceId:'foreign'})}),/could not be verified/);
  await assert.rejects(findOutstandingAnalysis({...args,readSummaries:async()=>[]}),/Cannot verify/);
});
