import {createClassifierNumericCapture} from '../server/classifier-numeric-diagnostic.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFile} from 'node:fs/promises';
import * as shutdown from '../server/python-shutdown.js';
import {createClassifierStageCapture} from '../server/classifier-stage-diagnostic.js';
import {createClassifierImportCapture} from '../server/classifier-import-diagnostic.js';

const tick=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
function fixture(){
 const child=Object.assign(new EventEmitter(),{pid:123,exitCode:null,signalCode:null,stdout:new EventEmitter(),stderr:new EventEmitter(),stdin:Object.assign(new EventEmitter(),{end(){}})});
 const timers=new Map();let serial=0;
 return {child,timers,schedule(fn,ms){const id=++serial;timers.set(id,{fn,ms});return id;},unschedule(id){timers.delete(id);},exit(){child.signalCode='SIGKILL';child.emit('exit',null,'SIGKILL');child.emit('close',null,'SIGKILL');}};
}
test('bounded singleton cleanup waits for exit, not stop issuance, and removes listeners',async()=>{
 const f=fixture();let settled=false;
 const task=shutdown.stopOwnedPythonWithDeadline(f.child,async()=>{},{setTimeout:f.schedule,clearTimeout:f.unschedule}).then(()=>{settled=true;});
 await tick();assert.equal(settled,false);assert.equal([...f.timers.values()][0].ms,5000);f.exit();await task;
 assert.equal(f.child.listenerCount('exit'),0);assert.equal(f.child.listenerCount('error'),0);assert.equal(f.timers.size,0);
});
test('bounded cleanup observes synchronous exit and reports finite unconfirmed failure',async()=>{
 const f=fixture();await shutdown.stopOwnedPythonWithDeadline(f.child,()=>f.exit(),{setTimeout:f.schedule,clearTimeout:f.unschedule});assert.equal(f.timers.size,0);
 const g=fixture();const task=shutdown.stopOwnedPythonWithDeadline(g.child,async()=>{},{setTimeout:g.schedule,clearTimeout:g.unschedule});const rejected=assert.rejects(task,/termination unconfirmed/);
 await tick();[...g.timers.values()][0].fn();await rejected;assert.equal(g.child.listenerCount('exit'),0);assert.equal(g.child.listenerCount('error'),0);assert.equal(g.timers.size,0);g.exit();
});
test('bounded cleanup preserves stop error and does not stop another owned child',async()=>{
 const f=fixture(),other=fixture();const failure=new Error('kill denied');await assert.rejects(shutdown.stopOwnedPythonWithDeadline(f.child,()=>{throw failure;},{setTimeout:f.schedule,clearTimeout:f.unschedule}),error=>error===failure);
 assert.equal(f.timers.size,0);assert.equal(f.child.listenerCount('exit'),0);assert.equal(other.child.listenerCount('exit'),0);
});
test('cleanup deadline also bounds hung stop command and keeps exit scope explicit',async()=>{
 const f=fixture();const task=shutdown.stopOwnedPythonWithDeadline(f.child,()=>new Promise(()=>{}),{setTimeout:f.schedule,clearTimeout:f.unschedule});const rejected=assert.rejects(task,/termination unconfirmed/);
 await tick();[...f.timers.values()][0].fn();await rejected;assert.equal(f.child.listenerCount('exit'),0);assert.equal(f.child.listenerCount('error'),0);assert.equal(f.timers.size,0);
 const exited=fixture();exited.child.exitCode=0;await shutdown.stopOwnedPythonWithDeadline(exited.child,()=>assert.fail('already exited child must not be stopped'));
 const unspawned=fixture();unspawned.child.pid=undefined;await shutdown.stopOwnedPythonWithDeadline(unspawned.child,()=>assert.fail('unspawned child must not be stopped'));
 const exitedDuringStop=fixture();const hung=shutdown.stopOwnedPythonWithDeadline(exitedDuringStop.child,()=>{exitedDuringStop.exit();return new Promise(()=>{});},{setTimeout:exitedDuringStop.schedule,clearTimeout:exitedDuringStop.unschedule});const hungRejected=assert.rejects(hung,/termination unconfirmed/);await tick();[...exitedDuringStop.timers.values()][0].fn();await hungRejected;assert.equal(exitedDuringStop.timers.size,0);assert.equal(exitedDuringStop.child.listenerCount('exit'),0);
 const failed=fixture();await assert.rejects(shutdown.stopOwnedPythonWithDeadline(failed.child,()=>failed.child.emit('error',new Error('stop emitted error')),{setTimeout:failed.schedule,clearTimeout:failed.unschedule}),/stop emitted error/);assert.equal(failed.timers.size,0);
 const scheduler=fixture();await assert.rejects(shutdown.stopOwnedPythonWithDeadline(scheduler.child,async()=>{},{setTimeout(){throw new Error('timer unavailable');},clearTimeout:scheduler.unschedule}),/timer unavailable/);assert.equal(scheduler.child.listenerCount('exit'),0);assert.equal(scheduler.child.listenerCount('error'),0);
});

// Execute the actual promise adapter body with only the process/timer boundary
// injected. No process, model inference, scientific input or filesystem writes.
const classifierSource=await readFile(new URL('../server/ancestry-classifier.js',import.meta.url),'utf8');
function adapter(f,stop){
 const source=classifierSource;
 const start=source.indexOf(' return new Promise((resolve,reject)=>{',source.indexOf('const operation=execute||'));
 const end=source.indexOf('\n });});',start);assert.ok(start>0&&end>start);
 const body=source.slice(start,end)+'\n });';
 const run=new Function('spawn','trackPython','stopPython','stopOwnedPythonWithDeadline','setTimeout','clearTimeout','runtime','script','directory','body','createClassifierStageCapture','createClassifierImportCapture','createClassifierNumericCapture',body);
 return run(()=>f.child,child=>child,stop,shutdown.stopOwnedPythonWithDeadline,f.schedule,f.unschedule,{exe:'injected',args:[]},'script','directory',{},createClassifierStageCapture,createClassifierImportCapture,createClassifierNumericCapture);
}
test('actual classifier timeout retains original cause but cannot settle before owned exit',async()=>{
 const f=fixture();let settled=false;const task=adapter(f,async()=>{});const rejected=assert.rejects(task,/Classifier inference timeout\./).then(()=>{settled=true;});
 await tick();const inference=[...f.timers.values()].find(timer=>timer.ms===30000);assert.ok(inference);inference.fn();await tick();assert.equal(settled,false,'kill issuance is not observed exit');
 f.exit();await rejected;assert.equal(f.timers.size,0);
});
test('actual classifier timeout reports bounded cleanup unconfirmed and overflow shares barrier',async()=>{
 for(const overflow of [false,true]){
  const f=fixture();const task=adapter(f,async()=>{});const rejected=assert.rejects(task,error=>/Process cleanup unconfirmed/.test(error.message)&&error.message.includes(overflow?'output exceeds bound':'inference timeout'));
  await tick();if(overflow)f.child.stdout.emit('data','x'.repeat(100001));else [...f.timers.values()].find(timer=>timer.ms===30000).fn();await tick();
  const cleanup=[...f.timers.values()].find(timer=>timer.ms===5000);assert.ok(cleanup);cleanup.fn();await rejected;assert.equal(f.timers.size,0);f.exit();
 }
});
test('actual classifier cleanup error preserves original timeout and late close cannot resolve success',async()=>{
 const f=fixture();const task=adapter(f,async()=>{throw new Error('kill denied');});const rejected=assert.rejects(task,/Classifier inference timeout\. Process cleanup unconfirmed: kill denied/);
 await tick();[...f.timers.values()].find(timer=>timer.ms===30000).fn();await rejected;assert.equal(f.timers.size,0);f.child.stdout.emit('data','{"classification":"EUR"}');f.exit();
});
