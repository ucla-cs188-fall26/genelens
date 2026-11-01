import test from 'node:test';
import assert from 'node:assert/strict';
import {Group} from 'three';
import {acknowledgeDetachedObservation} from '../src/scene-observation-ref-ack.js';
const tick=()=>new Promise(resolve=>queueMicrotask(resolve));
test('actual Three host stays unacknowledged until physical parent removal after ref cleanup',async()=>{
 const parent=new Group(),object=new Group(),token={},calls=[];parent.add(object);
 acknowledgeDetachedObservation(object,token,()=>null,value=>calls.push(value));await tick();assert.deepEqual(calls,[]);assert.equal(object.parent,parent);
 parent.remove(object);assert.deepEqual(calls,[token]);await tick();assert.deepEqual(calls,[token]);
});
test('actual already-detached host acknowledges after cleanup and never twice',async()=>{
 const object=new Group(),token={},calls=[];acknowledgeDetachedObservation(object,token,()=>null,value=>calls.push(value));assert.deepEqual(calls,[]);await tick();assert.deepEqual(calls,[token]);object.dispatchEvent({type:'removed'});assert.deepEqual(calls,[token]);
});
test('same-owner StrictMode ref rebind cancels old cleanup acknowledgment',async()=>{
 const parent=new Group(),object=new Group(),token={},calls=[];parent.add(object);let current=null;
 acknowledgeDetachedObservation(object,token,()=>current,value=>calls.push(value));current={object,token};await tick();parent.remove(object);assert.deepEqual(calls,[]);
});
test('new-owner commit on reused host acknowledges only the retired token',async()=>{
 const parent=new Group(),object=new Group(),old={},next={},calls=[];parent.add(object);let current=null;
 acknowledgeDetachedObservation(object,old,()=>current,value=>calls.push(value));current={object,token:next};await tick();assert.deepEqual(calls,[old]);assert.equal(object.parent,parent);parent.remove(object);assert.deepEqual(calls,[old]);
});
