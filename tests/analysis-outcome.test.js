import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileAnalysisFailure,analysisExecutionStatus,unresolvedRunBlocksSubmission,restoreComputationManifest} from '../shared/analysis-run.js';
const run={id:'request-123',workspaceId:'workspace-a',module:'motif',inputs:{sequence:'ACGT',pattern:'AC'},status:'running'};
const error=new Error('Response lost');

test('legacy durable snapshots without execution status never become completed',async()=>{
  const restored=await restoreComputationManifest({id:run.id,workspaceId:run.workspaceId,action:'optimization',input:{kind:run.module,input:run.inputs}});
  assert.equal(restored.status,'unknown');assert.equal(restored.finishedAt,null);
});
test('pre-dispatch failures are failed without attempting reconciliation; transport failures stay unknown',async()=>{
  let reads=0;
  assert.equal((await reconcileAnalysisFailure({run,error,dispatched:false,readRun:()=>{reads++;}})).status,'failed');assert.equal(reads,0);
  const unknown=await reconcileAnalysisFailure({run,error,dispatched:true,readRun:async()=>{throw error;}});
  assert.equal(unknown.status,'unknown');assert.equal(unknown.finishedAt,null);assert.equal(unknown.id,run.id);
  assert.equal(unresolvedRunBlocksSubmission(unknown,{...run.inputs}),true);
  assert.equal(unresolvedRunBlocksSubmission(unknown,{...run.inputs,pattern:'GT'}),false);
});
test('exact durable record wins; mismatched ownership or inputs never provide failure proof',async()=>{
  const record={id:run.id,workspaceId:run.workspaceId,action:'optimization',input:{kind:'motif',input:run.inputs},status:'unknown'};
  for(const status of ['unknown','failed','completed','running','cancelled']){
    const result=await reconcileAnalysisFailure({run,error,dispatched:true,action:'optimization',readRun:async()=>({...record,status})});
    assert.equal(result.status,status);assert.equal(result.reconciliation,'durable-ledger');
  }
  for(const patch of [{id:'other'},{workspaceId:'other'},{action:'research'},{input:{kind:'motif',input:{sequence:'AAAA'}}}])assert.equal((await reconcileAnalysisFailure({run,error,dispatched:true,action:'optimization',readRun:async()=>({...record,...patch,status:'failed'})})).status,'unknown');
});
test('HTTP status alone never proves rejection after dispatch; successful responses preserve execution states',async()=>{
  for(const status of [400,401,403,404,409,429,500,502,503,504])assert.equal((await reconcileAnalysisFailure({run,error:Object.assign(new Error('Unclear'),{status}),dispatched:true})).status,'unknown');
  for(const status of ['unknown','failed','running','cancelled'])assert.equal(analysisExecutionStatus({manifest:{status},status:'completed'}),status);
  assert.equal(analysisExecutionStatus({status:'optimal'}),'completed');assert.equal(analysisExecutionStatus({status:'unexpected'}),'unknown');
});
test('durable completion restores producer lineage, original times and coherent output instead of browser provenance',async()=>{
  const application={revision:'server-runtime'},requesterApplication={revision:'original-client'};
  const output={status:'completed',hits:[],executionApplication:application};
  const record={id:run.id,workspaceId:run.workspaceId,action:'optimization',input:{kind:run.module,input:run.inputs},context:{genome:'custom',chrom:'a',start:0,sequence:'ACGT'},status:'completed',createdAt:1000,updatedAt:2000,application,requesterApplication,output};
  const restored=await reconcileAnalysisFailure({run:{...run,application:{revision:'current-browser'}},error,dispatched:true,action:'optimization',readRun:async()=>record});
  assert.equal(restored.id,run.id);assert.deepEqual(restored.application,application);assert.deepEqual(restored.executionApplication,application);assert.deepEqual(restored.requesterApplication,requesterApplication);
  assert.equal(restored.createdAt,new Date(1000).toISOString());assert.equal(restored.finishedAt,new Date(2000).toISOString());assert.deepEqual(restored.output,output);assert.equal(restored.source.sequence,'ACGT');
  assert.equal(unresolvedRunBlocksSubmission(restored,run.inputs),false);
});
