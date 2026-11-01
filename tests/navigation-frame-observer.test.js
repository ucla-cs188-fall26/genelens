import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {observeNavigationFrame} from '../src/navigation-frame-observer.js';
import {createNavigationViewTiming} from '../shared/navigation-view-timing.js';

test('actual scene callback records frame work once and separately from base and layer readiness',()=>{
 let now=10;const timing=createNavigationViewTiming({isCurrent:()=>true,now:()=>now}),view={span:96},cap=timing.recordView(view,{span:1000}),scene=new THREE.Scene(),calls=[];
 scene.onAfterRender=function(...args){calls.push([this,...args]);now=24;return 'original-result';};const original=scene.onAfterRender,observer=observeNavigationFrame({scene,measurement:cap});
 now=12;observer.begin();now=18;assert.equal(scene.onAfterRender('renderer',scene,'camera'),'original-result');assert.equal(calls[0][0],scene);assert.deepEqual(calls[0].slice(1),['renderer',scene,'camera']);
 const sample=timing.snapshot().samples[0];assert.equal(sample.durations.criticalFrame,12);assert.equal(sample.stages['exact-bases'],null);assert.equal(sample.stages['base-picking-ready'],null);assert.equal(sample.stages['enabled-layers-complete'],null);
 observer.begin();scene.onAfterRender();assert.equal(timing.snapshot().counters.rejectedEvents,0);observer.dispose();assert.equal(scene.onAfterRender,original);timing.dispose();
});
test('retirement and callback replacement cannot mark another scene or overwrite a newer callback',()=>{
 const scene=new THREE.Scene(),marks=[];let current=true;const observer=observeNavigationFrame({scene,measurement:{isCurrent:()=>current,mark:stage=>{marks.push(stage);return true;}}}),callback=scene.onAfterRender;
 observer.begin();callback.call(new THREE.Scene());assert.deepEqual(marks,['critical-frame-start']);current=false;callback.call(scene);assert.deepEqual(marks,['critical-frame-start']);const newer=()=>{};scene.onAfterRender=newer;observer.dispose();assert.equal(scene.onAfterRender,newer);current=true;callback.call(scene);observer.begin();assert.deepEqual(marks,['critical-frame-start']);
});
test('diagnostic and original callback failures retain original renderer behavior',()=>{
 const scene=new THREE.Scene();scene.onAfterRender=()=>{throw Error('original renderer callback');};const observer=observeNavigationFrame({scene,measurement:{isCurrent:()=>true,mark:()=>{throw Error('diagnostic');}}});observer.begin();assert.throws(()=>scene.onAfterRender(),/original renderer callback/);observer.dispose();
 const another=observeNavigationFrame({scene,measurement:{isCurrent:()=>{throw Error('retired');}}});assert.doesNotThrow(()=>another.begin());another.dispose();
});

test('a refused frame marker is attempted once rather than retried on every render',()=>{
 const scene=new THREE.Scene(),marks=[];
 const observer=observeNavigationFrame({scene,measurement:{isCurrent:()=>true,mark:stage=>{marks.push(stage);return false;}}});
 for(let frame=0;frame<100;frame++){observer.begin();scene.onAfterRender();}
 assert.deepEqual(marks,['critical-frame-start']);observer.dispose();
});

test('opt-in draw join follows ONLY accepted original after-render mark and isolates diagnostic throws',()=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'performance'),oldFlag=globalThis.__BIOLENS_INPUT_PRESENTATION_DRAW_TRACE__;
 try{
  const trace=[],stages=[];let currentCalls=0,accept=true;
  Object.defineProperty(globalThis,'performance',{configurable:true,value:{mark:name=>{trace.push(name);throw Error('observer unavailable');}}});
  const create=()=>{const scene=new THREE.Scene();const observer=observeNavigationFrame({scene,measurement:{isCurrent:()=>{currentCalls++;return true;},mark:stage=>{stages.push(stage);return stage!=='critical-frame-end'||accept;}}});return {scene,observer};};
  globalThis.__BIOLENS_INPUT_PRESENTATION_DRAW_TRACE__=false;let pair=create();pair.observer.begin();pair.scene.onAfterRender();assert.deepEqual(trace,[]);assert.equal(currentCalls,2);pair.observer.dispose();
  globalThis.__BIOLENS_INPUT_PRESENTATION_DRAW_TRACE__=true;accept=false;pair=create();pair.observer.begin();pair.scene.onAfterRender();assert.deepEqual(trace,[]);pair.observer.dispose();
  accept=true;pair=create();const before=currentCalls;pair.observer.begin();assert.doesNotThrow(()=>pair.scene.onAfterRender());pair.scene.onAfterRender();assert.equal(currentCalls-before,2);assert.deepEqual(trace,['biolens-navigation:scene-after-render']);pair.observer.dispose();assert.equal(stages.filter(x=>x==='critical-frame-end').length,3);
 }finally{Object.defineProperty(globalThis,'performance',descriptor);if(oldFlag===undefined)delete globalThis.__BIOLENS_INPUT_PRESENTATION_DRAW_TRACE__;else globalThis.__BIOLENS_INPUT_PRESENTATION_DRAW_TRACE__=oldFlag;}
});
