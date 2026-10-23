import test from 'node:test';
import assert from 'node:assert/strict';
import {createActivityCancellationController} from '../src/activity-cancellation-controller.js';

function fixture(){
 const requests=[],refreshes=[],states=[];let context={owner:{},session:{},actorId:'a',actorEpoch:{},actorAvailable:true,readOnly:false,mutationsAllowed:true,workspace:{id:'w',owner:'a'},snapshot:{models:[{id:'m',workspaceId:'w',status:'training'}],computations:[]}};
 const options={readCommittedContext:()=>context,request:async(path,body)=>{requests.push({path,body});return {id:'m',workspaceId:'w',status:'cancelling',cancellation:{status:'requested'}};},refresh:async id=>refreshes.push(id),onState:value=>states.push(value)};
 return {options,requests,refreshes,states,get context(){return context;},set context(value){context=value;}};
}
test('owned explicit cancellation uses original endpoint and empty body with truthful requested status',async()=>{
 const f=fixture(),controller=createActivityCancellationController(f.options);await controller.cancel({kind:'models',id:'m'});
 assert.deepEqual(f.requests,[{path:'/workspaces/w/models/m/cancel',body:{}}]);assert.deepEqual(f.refreshes,['w']);assert.equal(f.states.at(-1).cancellationStatus,'requested');
});
test('state callback reentrancy cannot duplicate original request and retirement before POST blocks it',async()=>{
 const f=fixture();let controller,reentered=false;
 controller=createActivityCancellationController({...f.options,onState:value=>{f.states.push(value);if(!reentered){reentered=true;void controller.cancel({kind:'models',id:'m'});}}});
 await controller.cancel({kind:'models',id:'m'});assert.equal(f.requests.length,1);
 const retired=fixture();const blocked=createActivityCancellationController({...retired.options,onState:()=>{retired.context={...retired.context,actorAvailable:false};}});
 await blocked.cancel({kind:'models',id:'m'});assert.equal(retired.requests.length,0);
});
test('issued original request stands while retired ACK cannot refresh/adopt into replacement',async()=>{
 const f=fixture();let release;const held=new Promise(resolve=>release=resolve);
 const controller=createActivityCancellationController({...f.options,request:()=>held});const pending=controller.cancel({kind:'models',id:'m'});
 const prior=f.states.length;f.context={...f.context,owner:{},session:{}};release({id:'m',workspaceId:'w',status:'cancelled',cancellation:{status:'confirmed'}});await pending;
 assert.equal(f.states.length,prior);assert.deepEqual(f.refreshes,[]);
});
test('mismatched response or failed request never claims confirmation or retries',async()=>{
 const f=fixture();const controller=createActivityCancellationController({...f.options,request:async()=>({id:'foreign',status:'cancelled',cancellation:{status:'confirmed'}})});
 await controller.cancel({kind:'models',id:'m'});assert.equal(f.states.at(-1).phase,'unconfirmed');assert.deepEqual(f.refreshes,[]);
 let attempts=0;const failed=createActivityCancellationController({...f.options,request:()=>{attempts++;throw Error('network');}});await failed.cancel({kind:'models',id:'m'});assert.equal(attempts,1);assert.equal(f.states.at(-1).phase,'unconfirmed');
});
test('pre-POST mutation revocation and same-ID record replacement refuse after observer callbacks',async()=>{
 for(const mutate of [f=>f.context.mutationsAllowed=false,f=>f.context.readOnly=true,f=>f.context.snapshot.models=[{...f.context.snapshot.models[0]}]]){
  const f=fixture();const controller=createActivityCancellationController({...f.options,onState:state=>{if(state.phase==='pending')mutate(f);}});
  await controller.cancel({kind:'models',id:'m'});assert.equal(f.requests.length,0);
 }
});
function af3Fixture(){
 const f=fixture(),backend='a'.repeat(64);
 f.context={...f.context,snapshot:{jobs:[{id:'j',userId:'a',status:'running',backendKey:backend,remoteId:'remote',providerContract:{providerContractHash:'original-contract',manifest:{cancellation:{supported:true}}}}]},af3Config:{configured:true,providerIdentity:backend,cancellationSupported:true}};
 return f;
}
test('AF3 pre-POST backend/config mutation refuses without provider requests',async()=>{
 for(const mutate of [f=>f.context.af3Config.cancellationSupported=false,f=>{f.context.af3Config.providerIdentity='b'.repeat(64);f.context.snapshot.jobs[0].backendKey='b'.repeat(64);},f=>f.context.snapshot.jobs[0].remoteId='different']){
  const f=af3Fixture();const controller=createActivityCancellationController({...f.options,onState:state=>{if(state.phase==='pending')mutate(f);}});
  await controller.cancel({kind:'jobs',id:'j'});assert.equal(f.requests.length,0);
 }
});
test('every recorded response identity field must match original AF3 observation',async()=>{
 for(const key of ['id','userId','backendKey','remoteId','providerContract']){
  const f=af3Fixture(),original=structuredClone(f.context.snapshot.jobs[0]);
  const response={...original,status:'cancelled',cancellation:{status:'confirmed'},[key]:key==='providerContract'?{...original.providerContract,providerContractHash:'foreign-contract'}:'foreign'};
  const controller=createActivityCancellationController({...f.options,request:async()=>response});await controller.cancel({kind:'jobs',id:'j'});
  assert.equal(f.states.at(-1).phase,'unconfirmed',key);assert.deepEqual(f.refreshes,[]);
 }
 const f=fixture();const controller=createActivityCancellationController({...f.options,request:async()=>({id:'m',workspaceId:'foreign',status:'cancelled',cancellation:{status:'confirmed'}})});
 await controller.cancel({kind:'models',id:'m'});assert.equal(f.states.at(-1).phase,'unconfirmed');
});
test('requested/unknown/confirmed status is observed honestly; contradiction never claims confirmed',async()=>{
 for(const [status,cancellation,phase] of [['cancelling','requested','observed'],['running','unknown','observed'],['cancelled','confirmed','observed'],['running','confirmed','unconfirmed'],['completed','not-cancelled','observed']]){
  const f=fixture();const controller=createActivityCancellationController({...f.options,request:async()=>({id:'m',workspaceId:'w',status,cancellation:{status:cancellation}})});
  await controller.cancel({kind:'models',id:'m'});assert.equal(f.states.at(-1).phase,phase);
  if(phase==='observed'){assert.equal(f.states.at(-1).providerStatus,status);assert.equal(f.states.at(-1).cancellationStatus,cancellation);}
 }
});
test('refresh error preserves valid original observation and never resends cancellation',async()=>{
 const f=fixture();const controller=createActivityCancellationController({...f.options,refresh:async()=>{throw Error('offline refresh');}});
 await controller.cancel({kind:'models',id:'m'});assert.equal(f.requests.length,1);assert.equal(f.states.at(-1).phase,'observed');assert.equal(f.states.at(-1).cancellationStatus,'requested');assert.match(f.states.at(-1).refreshError,/offline refresh/);
});
test('held A→B→A new tokens return no private DTO and cannot refresh or adopt',async()=>{
 const f=fixture();let release;const held=new Promise(resolve=>release=resolve);
 const controller=createActivityCancellationController({...f.options,request:()=>held});const pending=controller.cancel({kind:'models',id:'m'}),count=f.states.length;
 f.context={...f.context,owner:{},session:{},actorEpoch:{}};f.context={...f.context,owner:{},session:{},actorEpoch:{}};
 release({id:'m',workspaceId:'w',status:'cancelled',cancellation:{status:'confirmed'},secret:'PRIVATE'});
 const result=await pending;assert.equal(JSON.stringify(result).includes('PRIVATE'),false);assert.equal(result.adopted,false);assert.equal(f.states.length,count);assert.deepEqual(f.refreshes,[]);
});
test('observer throw cannot leak pending slot; deliberate later request works and in-flight reentry cannot duplicate',async()=>{
 const f=fixture();let requests=0,controller;
 controller=createActivityCancellationController({...f.options,onState:()=>{throw Error('broken observer');},request:async()=>{requests++;return {id:'m',workspaceId:'w',status:'cancelling',cancellation:{status:'requested'}};}});
 await controller.cancel({kind:'models',id:'m'});await controller.cancel({kind:'models',id:'m'});assert.equal(requests,1);
 const other=fixture();let release;const held=new Promise(resolve=>release=resolve),calls=[];
 const owner=createActivityCancellationController({...other.options,request:(path)=>{calls.push(path);return held;}});
 const original=owner.cancel({kind:'models',id:'m'});await owner.cancel({kind:'models',id:'m'});assert.equal(calls.length,1);
 release({id:'m',workspaceId:'w',status:'cancelling',cancellation:{status:'requested'}});await original;
 await owner.cancel({kind:'models',id:'m'});assert.equal(calls.length,1);
});
test('observer retirement after valid observation prevents refresh and rejected observers are isolated',async()=>{
 const f=fixture();const controller=createActivityCancellationController({...f.options,onState:state=>{f.states.push(state);if(state.phase==='observed')f.context.mutationsAllowed=false;}});
 const result=await controller.cancel({kind:'models',id:'m'});assert.equal(result.issued,true);assert.equal(result.adopted,false);assert.deepEqual(f.refreshes,[]);
 const rejected=fixture();const asyncObserver=createActivityCancellationController({...rejected.options,onState:async()=>{throw Error('observer rejected');}});
 await asyncObserver.cancel({kind:'models',id:'m'});await asyncObserver.cancel({kind:'models',id:'m'});assert.equal(rejected.requests.length,1);
});
test('dispose prevents new dispatch while already-issued original settles without private return or refresh',async()=>{
 const f=fixture();let release;const held=new Promise(resolve=>release=resolve),calls=[];
 const controller=createActivityCancellationController({...f.options,request:path=>{calls.push(path);return held;}});
 const pending=controller.cancel({kind:'models',id:'m'});controller.dispose();await controller.cancel({kind:'models',id:'m'});assert.equal(calls.length,1);
 release({id:'m',workspaceId:'w',status:'cancelled',cancellation:{status:'confirmed'},private:'record'});
 assert.deepEqual(await pending,{issued:true,adopted:false});assert.deepEqual(f.refreshes,[]);
});
test('issued uncertain/requested result latches across owner rotations and fresh stale observations; no causal proof means no retry',async()=>{
 for(const response of [null,{id:'m',workspaceId:'w',status:'cancelling',cancellation:{status:'requested'}},{id:'foreign',status:'cancelled',cancellation:{status:'confirmed'}}]){
  const f=fixture();let calls=0;const controller=createActivityCancellationController({...f.options,request:()=>{calls++;if(response===null)throw Error('transport');return response;}});
  await controller.cancel({kind:'models',id:'m'});f.context={...f.context,owner:{},session:{},actorEpoch:{}};
  f.context.snapshot={...f.context.snapshot,models:[{...f.context.snapshot.models[0]}]};
  assert.equal(controller.capability({kind:'models',id:'m'}).allowed,false);assert.ok(controller.reconciliation({kind:'models',id:'m'}).message);
  // Even a newly allocated DTO/history is not an attempt-specific read fence.
  f.context.snapshot.models=[{...f.context.snapshot.models[0],cancellation:{status:'not-dispatched'},statusHistory:[{status:'training',observedAt:999}]}];
  await controller.cancel({kind:'models',id:'m'});assert.equal(calls,1);
 }
});
test('unissued prePOST refusal does not latch; current deliberate action may dispatch once permission restored',async()=>{
 const f=fixture();let revoke=true;
 const controller=createActivityCancellationController({...f.options,onState:state=>{if(revoke&&state.phase==='pending')f.context.mutationsAllowed=false;}});
 await controller.cancel({kind:'models',id:'m'});assert.equal(f.requests.length,0);
 revoke=false;f.context.mutationsAllowed=true;await controller.cancel({kind:'models',id:'m'});assert.equal(f.requests.length,1);
});
