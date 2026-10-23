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
