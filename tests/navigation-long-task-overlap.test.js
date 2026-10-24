import test from 'node:test';
import assert from 'node:assert/strict';
import {createNavigationTimingRecorder} from '../shared/navigation-timing.js';
function fixture(){let at=100;const now=()=>at,recorder=createNavigationTimingRecorder({now}),owner=recorder.activate();return {now,recorder,owner,set:value=>{at=value;},read:()=>recorder.snapshot(owner)};}
test('delayed long-task delivery records only actual overlap with each navigation lifetime',()=>{
 const f=fixture(),observation=f.recorder.longTaskObserver(f.owner,{clock:f.now,startedAt:95});
 f.set(110);const first=f.recorder.begin(f.owner,{intervalSize:96});f.set(130);f.recorder.finalize(first);
 f.set(140);f.recorder.begin(f.owner,{intervalSize:200});f.set(160);assert.equal(observation.onTask(105,50),true);
 const [a,b]=f.read().samples;assert.equal(a.longTasks.count,1);assert.equal(a.longTasks.totalOverlapMs,20);assert.equal(b.longTasks.totalOverlapMs,15);assert.equal(a.longTasks.maxOverlapMs,20);assert.equal(a.longTasks.countsAreLowerBounds,true);assert.match(a.longTasks.scope,/no causal/);
 assert.equal(a.stages['exact-bases'],null);assert.equal(a.stages['base-picking-ready'],null);assert.equal(a.stages['enabled-layers-complete'],null);f.recorder.dispose();
});
test('unavailable clocks retired observers and previous owners cannot invent overlap evidence',()=>{
 const f=fixture();f.recorder.begin(f.owner,{intervalSize:96});assert.equal(f.read().samples[0].longTasks,null);
 assert.equal(f.recorder.longTaskObserver(f.owner,{clock:()=>100,startedAt:100}),null);const observation=f.recorder.longTaskObserver(f.owner,{clock:f.now,startedAt:100});assert.equal(observation.onTask(99,70),false);assert.equal(observation.onTask(100,49),false);assert.equal(f.read().samples[0].longTasks.count,0);
 observation.dispose();assert.equal(observation.onTask(110,60),false);f.recorder.activate();assert.equal(observation.onTask(120,60),false);f.recorder.dispose();
});
test('replacement windows preserve observed totals without claiming continuous or causal coverage',()=>{
 const f=fixture();f.recorder.begin(f.owner,{intervalSize:96});const first=f.recorder.longTaskObserver(f.owner,{clock:f.now,startedAt:100});f.set(170);assert.equal(first.onTask(110,50),true);const before=f.read().samples[0];
 f.set(180);const second=f.recorder.longTaskObserver(f.owner,{clock:f.now,startedAt:180});assert.equal(first.onTask(110,50),false);f.set(240);assert.equal(second.onTask(180,50),true);const after=f.read().samples[0];assert.equal(before.longTasks.count,1);assert.equal(after.longTasks.count,2);assert.equal(after.longTasks.totalOverlapMs,100);assert.equal(after.longTasks.countsAreLowerBounds,true);f.recorder.dispose();
});

test('retired navigation keeps only its original overlap instead of receiving a replacement navigation task',()=>{
 const f=fixture(),observation=f.recorder.longTaskObserver(f.owner,{clock:f.now,startedAt:100}),old=f.recorder.begin(f.owner,{intervalSize:96});
 f.set(110);f.recorder.retire(old,'obsolete');f.set(120);f.recorder.begin(f.owner,{intervalSize:500});f.set(160);observation.onTask(105,50);
 const [a,b]=f.read().samples;assert.equal(a.status,'retired');assert.equal(a.longTasks.totalOverlapMs,5);assert.equal(b.longTasks.totalOverlapMs,35);
 observation.onTask(120,50);assert.equal(f.read().samples[0].longTasks.count,1);assert.equal(f.read().samples[1].longTasks.count,2);f.recorder.dispose();
});
