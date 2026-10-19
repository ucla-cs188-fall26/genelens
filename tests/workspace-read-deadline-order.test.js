import test from 'node:test';
import assert from 'node:assert/strict';
import {createCommittedWorkspaceReader} from '../server/workspace-committed-reader.js';

for(const elapsed of [10,11])test(`writer wait reports elapsed deadline at ${elapsed}ms even before abort timer callback runs`,async()=>{
 let now=0,release,serial=0,opens=0;const timers=new Map(),writer=new Promise(resolve=>{release=resolve;});
 const reader=createCommittedWorkspaceReader({io:{open(){opens++;assert.fail('Writer intent forbids physical opens');}},leases:{blocked:()=>writer},getDescriptor:()=>({path:'A'}),limits:{deadlineMs:10},runtime:{now:()=>now,setTimer:(callback,ms)=>{timers.set(++serial,{callback,ms});return serial;},clearTimer:id=>timers.delete(id)}});
 const pending=reader.read('A');assert.equal(timers.size,2);
 now=elapsed;release();
 assert.deepEqual(await pending,{status:'unavailable',reason:'deadline'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(opens,0);assert.equal(reader.stats().active,0);assert.equal(timers.size,0);
});
