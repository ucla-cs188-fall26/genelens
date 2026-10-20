import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {stopOwnedPythonAndWait} from '../server/python-shutdown.js';
const child=()=>Object.assign(new EventEmitter(),{pid:123,exitCode:null,signalCode:null});
const tick=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
test('stop completion alone never certifies child exit',async()=>{
 const c=child();let complete=false;const task=stopOwnedPythonAndWait(new Set([c]),async()=>{}).then(()=>{complete=true;});await tick();assert.equal(complete,false);c.exitCode=0;c.emit('exit',0);await task;assert.equal(complete,true);assert.equal(c.listenerCount('exit'),0);
});
test('observation precedes synchronous stop exit',async()=>{
 const c=child();await stopOwnedPythonAndWait(new Set([c]),value=>{assert.equal(value,c);assert.equal(c.listenerCount('exit'),1);c.signalCode='SIGKILL';c.emit('exit',null,'SIGKILL');});assert.equal(c.listenerCount('error'),0);
});
test('live child error rejects without fabricating exit',async()=>{
 const c=child(),failure=new Error('kill denied');await assert.rejects(stopOwnedPythonAndWait(new Set([c]),()=>{c.emit('error',failure);}),value=>value===failure);assert.equal(c.exitCode,null);assert.equal(c.signalCode,null);assert.equal(c.listenerCount('exit'),0);
});
test('snapshot does not stop children registered after invocation',async()=>{
 const a=child(),b=child(),tracked=new Set([a]),stopped=[];const task=stopOwnedPythonAndWait(tracked,c=>{stopped.push(c);c.emit('exit',0);});tracked.add(b);await task;assert.deepEqual(stopped,[a]);assert.equal(b.listenerCount('exit'),0);
});
test('known exited or never spawned children require no signal',async()=>{
 const a=child(),b=child();a.exitCode=0;b.pid=undefined;await stopOwnedPythonAndWait(new Set([a,b]),()=>assert.fail('No signal'));assert.equal(a.listenerCount('exit'),0);
});
