import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatchRecoveryOperation} from '../src/recovery-operation-dispatch.js';
const request=id=>({workspaceId:'join-work',userId:'join-actor',id,revision:1,type:'edit',payload:{start:0,end:2,sequence:'GA'}});
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};

test('registration precedes synchronous reentrant delivery; compact differences do not duplicate original request',async()=>{
 const raw=request('reentrant'),gate=deferred();let inner,calls=0;
 const outer=dispatchRecoveryOperation({...raw,compact:true},()=>{
  calls++;inner=dispatchRecoveryOperation(raw,()=>assert.fail('reentrant duplicate sender'));return gate.promise;
 });
 assert.equal(inner,outer);assert.equal(calls,1);
 const response={event:{id:raw.id}};gate.resolve(response);assert.equal(await outer,response);
 assert.equal(await dispatchRecoveryOperation(raw,()=>{calls++;return response;}),response);
 assert.equal(calls,2,'settled record is retired; a later explicit retry is not silently suppressed');
});

test('same identity with changed original metadata fails closed, while distinct actors and workspaces never share response',async()=>{
 const raw=request('exact'),gate=deferred(),pending=dispatchRecoveryOperation(raw,()=>gate.promise);
 try{
  for(const changed of [{revision:2},{type:'rename',payload:{name:'other'}},{payload:{...raw.payload,sequence:'TC'}}]){
   assert.throws(()=>dispatchRecoveryOperation({...raw,...changed},()=>assert.fail('conflicting sender')),/different content/);
  }
  assert.equal(await dispatchRecoveryOperation({...raw,userId:'other-actor'},()=>Promise.resolve('actor-response')),'actor-response');
  assert.equal(await dispatchRecoveryOperation({...raw,workspaceId:'other-work'},()=>Promise.resolve('workspace-response')),'workspace-response');
 }finally{gate.resolve('original-response');}
 assert.equal(await pending,'original-response');
});

test('shared failure remains the exact original error and frees dispatch ownership for explicit recovery',async()=>{
 const raw=request('failed'),gate=deferred(),failure=Object.assign(Error('original failure'),{status:503});
 const first=dispatchRecoveryOperation(raw,()=>gate.promise),joined=dispatchRecoveryOperation(raw,()=>assert.fail('duplicate failed sender'));
 assert.equal(first,joined);const rejected=assert.rejects(first,error=>error===failure);gate.reject(failure);await rejected;
 assert.equal(await dispatchRecoveryOperation(raw,()=>Promise.resolve('recovered')),'recovered');
 const thrown=Error('synchronous sender failure');
 await assert.rejects(dispatchRecoveryOperation(request('throws'),()=>{throw thrown;}),error=>error===thrown);
 assert.equal(await dispatchRecoveryOperation(request('throws'),()=>Promise.resolve('next')),'next');
});
