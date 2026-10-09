import test from 'node:test';
import assert from 'node:assert/strict';
import {createReducedMotionStore,settleMotionTransition} from '../shared/reduced-motion-store.js';

test('OS motion changes notify all consumers with one bounded subscription',()=>{
  const handlers=new Set();let added=0,removed=0;
  const query={matches:false,addEventListener(type,fn){assert.equal(type,'change');added++;handlers.add(fn);},removeEventListener(type,fn){assert.equal(type,'change');removed++;handlers.delete(fn);}};
  const store=createReducedMotionStore(()=>query);let a=0,b=0;
  assert.equal(store.getSnapshot(),false);
  const stopA=store.subscribe(()=>a++),stopB=store.subscribe(()=>b++);
  assert.equal(added,1);query.matches=true;handlers.forEach(fn=>fn());
  assert.equal(store.getSnapshot(),true);assert.deepEqual([a,b],[1,1]);
  stopA();assert.equal(removed,0);query.matches=false;handlers.forEach(fn=>fn());
  assert.deepEqual([a,b],[1,2]);stopB();assert.equal(removed,1);assert.equal(handlers.size,0);
  const stopAgain=store.subscribe(()=>{});assert.equal(added,2);stopAgain();assert.equal(handlers.size,0);
});
test('reduced motion settles an in-flight transition without changing its target',()=>{
  const active={from:'straight',to:'helix',t:.3};
  assert.deepEqual(settleMotionTransition(active,'helix',true),{from:'helix',to:'helix',t:1});
  assert.equal(settleMotionTransition(active,'helix',false),active);
  const settled={from:'helix',to:'helix',t:1};
  assert.equal(settleMotionTransition(settled,'helix',true),settled);
  assert.deepEqual(settleMotionTransition(active,'coarse',true),{from:'coarse',to:'coarse',t:1});
  assert.deepEqual(settleMotionTransition(active,'coarse',false),{from:'straight',to:'coarse',t:0});
});
test('missing media-query environment is a stable false snapshot',()=>{
  const store=createReducedMotionStore(()=>null);assert.equal(store.getSnapshot(),false);store.subscribe(()=>{})();
});
