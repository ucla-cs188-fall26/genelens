import test from 'node:test';import assert from 'node:assert/strict';
import {createRecoveryRetryController,retryableRecoveryError} from '../shared/recovery-retry-controller.js';
function harness(run){const timers=new Map(),states=[];let id=0,allowed=true;const controller=createRecoveryRetryController({run,canRun:()=>allowed,onState:s=>states.push(s),setTimer:(fn,delay)=>{timers.set(++id,{fn,delay});return id;},clearTimer:id=>timers.delete(id)});return {controller,timers,states,set allowed(value){allowed=value;},async tick(){const [key,timer]=timers.entries().next().value;timers.delete(key);await timer.fn();}};}
test('only network/408/429/5xx failures retry, never pause/conflict/permanent HTTP errors',()=>{
 for(const error of [new Error('network'),{status:408},{status:429},{status:500},{status:503},{status:599}])assert.equal(retryableRecoveryError(error),true);
 for(const error of [null,{status:400},{status:401},{status:403},{status:404},{status:409},{status:600},{status:503,conflict:{}},{syncPaused:true},{name:'AbortError'}])assert.equal(retryableRecoveryError(error),false);
});
test('transient failure schedules finite retries; repeated notifications never reset budget',async()=>{
 const attempts=[],h=harness(async attempt=>{attempts.push(attempt);return {status:'pending',retryable:true};});
 h.controller.notifyFailure({status:503});const snapshot=h.controller.state();assert.equal(snapshot.nextDelay,1000);assert.strictEqual(h.controller.state(),snapshot);
 for(let i=0;i<10;i++)h.controller.notifyFailure({status:503});assert.equal(h.timers.size,1);
 await h.tick();assert.equal(h.controller.state().nextDelay,2000);await h.tick();assert.equal(h.controller.state().nextDelay,4000);await h.tick();
 assert.deepEqual(attempts,[1,2,3]);assert.equal(h.controller.state().status,'exhausted');h.controller.notifyFailure({status:503});assert.equal(h.timers.size,0);
 h.controller.start();assert.equal(h.controller.state().attempt,0);assert.equal(h.timers.size,1);h.controller.dispose();
});
test('success stops retry and retains dispatched attempt count',async()=>{
 const h=harness(async()=>({status:'saved'}));h.controller.notifyFailure({status:503});await h.tick();assert.deepEqual(h.controller.state(),{status:'idle',attempt:1,nextDelay:null});assert.equal(h.timers.size,0);
 h.controller.notifyFailure({status:503});assert.equal(h.controller.state().attempt,0);assert.equal(h.controller.state().nextDelay,1000,'a later failed operation gets a fresh episode after successful drain');
});
test('stop cancels timer; stale in-flight completion cannot reschedule newer episode',async()=>{
 let resolve;const h=harness(()=>new Promise(r=>resolve=r));h.controller.start();const pending=h.tick();assert.equal(h.controller.state().status,'retrying');h.controller.stop();h.controller.start();
 resolve({status:'pending',retryable:true});await pending;assert.equal(h.timers.size,1);assert.equal(h.controller.state().attempt,0);h.controller.stop();assert.equal(h.timers.size,0);
});
test('new failure during successful drain keeps its retry without resetting the episode budget',async()=>{
 let resolve;const h=harness(()=>new Promise(r=>resolve=r));h.controller.notifyFailure({status:503});const active=h.tick();
 h.controller.notifyFailure({status:503});resolve({status:'saved'});await active;
 assert.deepEqual(h.controller.state(),{status:'waiting',attempt:1,nextDelay:2000});assert.equal(h.timers.size,1);
 h.controller.dispose();
});
test('guards are checked at dispatch; conflicts and permanent failures never reschedule',async()=>{
 let calls=0;const h=harness(async()=>{calls++;return {status:'conflict'};});h.controller.start();h.allowed=false;await h.tick();assert.equal(calls,0);assert.equal(h.controller.state().status,'paused');
 h.allowed=true;h.controller.start();await h.tick();assert.equal(h.controller.state().status,'conflict');assert.equal(h.timers.size,0);
 h.controller.start({status:'pending',retryable:false});assert.equal(h.controller.state().status,'permanent');assert.equal(h.timers.size,0);
});
test('reentrant stop during retrying notification prevents dispatch; broken display callback is isolated',async()=>{
 let callback,calls=0,controller;controller=createRecoveryRetryController({run:async()=>{calls++;return {status:'saved'};},setTimer:fn=>{callback=fn;return 1;},clearTimer(){},onState:state=>{if(state.status==='retrying')controller.stop();throw Error('display');}});
 controller.start();await callback();assert.equal(calls,0);assert.equal(controller.state().status,'paused');controller.dispose();
});
