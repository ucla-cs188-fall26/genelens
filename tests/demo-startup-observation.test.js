import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createDemoStartupObservation} from './helpers/demo-startup-observation.js';

test('disabled original-demo observation leaves environment, clocks and emitters untouched',()=>{
 const observation=createDemoStartupObservation({enabled:false,get readClock(){assert.fail('no disabled clock access');},get write(){assert.fail('no disabled writer access');},get cwd(){assert.fail('no disabled path access');}}),child=new EventEmitter(),environment=Object.freeze({HOST:'127.0.0.1',PORT:'0',BIOLENS_SERVER_STARTUP_DIAGNOSTIC:'0'});
 assert.equal(observation,null);observation?.attach(child);observation?.spawn();assert.equal(observation?observation.environment(environment):environment,environment);assert.deepEqual(child.eventNames(),[]);
});
test('enabled observation scopes preload to its child environment and never mutates the parent',()=>{
 const original={HOST:'127.0.0.1',PORT:'0',NODE_OPTIONS:'--trace-warnings',BIOLENS_SERVER_STARTUP_DIAGNOSTIC:'0',BIOLENS_SERVER_SOCKET_DIAGNOSTIC:'0'},snapshot={...original},parent=process.env.NODE_OPTIONS;
 const observation=createDemoStartupObservation({enabled:true,write(){},readClock:()=>1}),child=observation.environment(original);assert.equal(child.BIOLENS_SERVER_STARTUP_DIAGNOSTIC,'1');assert.match(child.NODE_OPTIONS,/^--trace-warnings --import=file:/);assert.match(child.NODE_OPTIONS,/startup-diagnostic-preload\.js$/);assert.equal(child.BIOLENS_SERVER_SOCKET_DIAGNOSTIC,'0');assert.deepEqual(original,snapshot);assert.equal(process.env.NODE_OPTIONS,parent);observation.finish();
});
test('bounded phase parser emits only allowlisted monotonic measurements and cleans its exact listeners',()=>{
 let clock=0;const output=[],child=new EventEmitter(),observation=createDemoStartupObservation({enabled:true,write:value=>output.push(value),readClock:()=>++clock});observation.spawn();observation.attach(child);child.emit('spawn');
 observation.stderr('PRIVATE C:/secret/account original body\nBIOLENS_SERVER_');observation.stderr('STARTUP {"stage":"preload","uptimeMs":1,"private":"SECRET"}\n');
 for(let n=0;n<100;n++)observation.stderr('BIOLENS_SERVER_STARTUP {"stage":"preload","uptimeMs":1}\n');
 observation.stderr('PRIVATE'.repeat(5000)+'\n');observation.stderr('BIOLENS_SERVER_STARTUP {"stage":"lineage-begin","uptimeMs":10}\nBIOLENS_SERVER_STARTUP {"stage":"PRIVATE","uptimeMs":11}\nBIOLENS_SERVER_STARTUP {"stage":"walk-end","uptimeMs":-1}\n');observation.stdout();observation.stdout();observation.healthAttempt();observation.readiness(true);child.emit('exit');observation.finish();observation.finish();
 assert.equal(output.length,1);assert.doesNotMatch(output[0],/PRIVATE|SECRET|secret|account|original body/);const {phases}=JSON.parse(output[0]);assert.deepEqual(phases.map(value=>value.stage),['parent-spawn','parent-process-start','parent-first-stderr','preload','lineage-begin','parent-first-stdout','parent-health-first-attempt','parent-health-ready','parent-child-exit']);assert.ok(phases.every((value,index)=>Number.isFinite(value.parentMs)&&(!index||value.parentMs>=phases[index-1].parentMs)));assert.deepEqual(phases.filter(value=>value.childUptimeMs!==undefined).map(value=>value.childUptimeMs),[1,10]);assert.deepEqual(child.eventNames(),[]);
});
test('diagnostic clock and sink failures never change the original fixture control flow',()=>{
 const child=new EventEmitter(),observation=createDemoStartupObservation({enabled:true,readClock(){throw Error('SIMULATED unavailable clock');},write(){throw Error('SIMULATED closed diagnostic sink');}});assert.doesNotThrow(()=>{observation.spawn();observation.attach(child);child.emit('spawn');observation.stderr('BIOLENS_SERVER_STARTUP {"stage":"preload","uptimeMs":1}\n');observation.stdout();observation.healthAttempt();observation.readiness(false);observation.finish();});assert.deepEqual(child.eventNames(),[]);
});
