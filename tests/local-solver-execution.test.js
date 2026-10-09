import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createLocalSolverExecutor,executeSolver,localSolverOutcome} from '../server/local-solver-execution.js';
import {dispatchComputation} from '../server/computation-policy.js';
import {analysisExecutionStatus,restoreComputationManifest} from '../shared/analysis-run.js';
import {examples} from '../shared/examples.js';

function dispatch(execute,input={}) {
  const workspace={id:crypto.randomUUID()};
  return {workspace,promise:dispatchComputation({workspace,userId:'u',action:'optimization',provider:'local-optimizer',input,authorization:{requestId:crypto.randomUUID()},persist:async()=>{},execute})};
}

test('real local solver completion is independent of mathematical feasibility and preserves status',async()=>{
  for(const [kind,input,expected] of [
    ['minimal-guides',examples['minimal-guides'],'Optimal'],
    ['minimal-guides',{...examples['minimal-guides'],maxGuides:5},'Infeasible'],
    ['breeding',examples.breeding,'Feasible route'],
    ['breeding',{parents:[{id:'p',haplotypes:['0','0']}],target:'1',generations:1},'No route found'],
  ]) {
    const {workspace,promise}=dispatch(()=>executeSolver(kind,input),{kind,input});
    const result=await promise;
    assert.equal(result.status,expected);
    assert.equal(result.executionState,'completed');
    assert.equal(analysisExecutionStatus(JSON.parse(JSON.stringify(result))),'completed');
    assert.equal(workspace.computationRuns[0].status,'completed');
    if(expected==='Infeasible') {assert.equal(result.feasible,false);assert.deepEqual(result.selected,[]);}
  }
});

test('untrusted provider fields cannot impersonate the local adapter completion proof',async()=>{
  const {workspace,promise}=dispatch(async()=>({status:'Infeasible',executionState:'completed'}));
  await promise;
  assert.equal(workspace.computationRuns[0].status,'unknown');
  assert.equal(localSolverOutcome({executionState:'completed'}),undefined);
});

test('local timeout is failed only after worker termination is confirmed',async()=>{
  let terminateFinished=false;
  class Worker extends EventEmitter {
    postMessage() {}
    async terminate(){await new Promise(resolve=>setTimeout(resolve,2));terminateFinished=true;}
  }
  const execute=createLocalSolverExecutor({createWorker:()=>new Worker(),timeoutMs:2});
  const {workspace,promise}=dispatch(()=>execute('motif',{}));
  await assert.rejects(promise,/time limit/);
  assert.equal(terminateFinished,true);
  assert.equal(workspace.computationRuns[0].status,'failed');
});

test('failed termination and external HTTP failures remain unknown, not permission to retry',async()=>{
  class Worker extends EventEmitter {postMessage(){}async terminate(){throw new Error('cannot confirm termination');}}
  const execute=createLocalSolverExecutor({createWorker:()=>new Worker(),timeoutMs:2});
  for(const callback of [()=>execute('motif',{}),async()=>{throw Object.assign(new Error('proxy failure'),{status:503});}]) {
    const {workspace,promise}=dispatch(callback);
    await assert.rejects(promise);
    assert.equal(workspace.computationRuns[0].status,'unknown');
  }
});

test('worker reported error is failed after confirmed stop and does not leak capacity',async()=>{
  class Worker extends EventEmitter {postMessage(){queueMicrotask(()=>this.emit('message',{error:'invalid problem'}));}async terminate(){return 0;}}
  const execute=createLocalSolverExecutor({createWorker:()=>new Worker()});
  for(let i=0;i<3;i++) {
    const {workspace,promise}=dispatch(()=>execute('bad',{}));
    await assert.rejects(promise,/invalid problem/);
    assert.equal(workspace.computationRuns[0].status,'failed');
  }
});

test('durability rejection before execute is definitely failed with no worker submission',async()=>{
  const workspace={id:crypto.randomUUID()};let executions=0;
  await assert.rejects(dispatchComputation({workspace,userId:'u',action:'optimization',provider:'local-optimizer',input:{},authorization:{requestId:crypto.randomUUID()},persist:async()=>{throw new Error('cannot persist reservation');},execute:async()=>{executions++;}}),/cannot persist/);
  assert.equal(executions,0);assert.equal(workspace.computationRuns[0].status,'failed');
});

test('final ledger save failure preserves known execution and reconciles original output without rerun',async()=>{
  const workspace={id:crypto.randomUUID()};let saves=0,executions=0,lastSaved;
  const args={workspace,userId:'u',action:'optimization',provider:'local-optimizer',input:{kind:'minimal-guides',input:{...examples['minimal-guides'],maxGuides:5}},authorization:{requestId:crypto.randomUUID()},persist:async()=>{if(++saves===3)throw new Error('disk unavailable');lastSaved=structuredClone(workspace);},execute:async()=>{executions++;return executeSolver('minimal-guides',{...examples['minimal-guides'],maxGuides:5});}};
  await assert.rejects(dispatchComputation(args),/disk unavailable/);
  const record=workspace.computationRuns[0];
  assert.equal(record.status,'completed');assert.equal(record.output.status,'Infeasible');
  assert.equal(record.output.feasible,false);assert.equal(record.error,null);
  assert.equal(record.persistenceError.status,'unconfirmed');
  assert.equal(lastSaved.computationRuns[0].status,'running');
  // The run GET returns this live record, not a claim the failed save succeeded.
  const restored=await restoreComputationManifest(JSON.parse(JSON.stringify(record)));
  assert.equal(restored.status,'completed');assert.equal(restored.persistenceError.message,'disk unavailable');
  assert.deepEqual(restored.executionApplication,record.output.executionApplication);
  assert.deepEqual(await dispatchComputation(args),record.output);
  assert.equal(executions,1);assert.equal(saves,3);
});
