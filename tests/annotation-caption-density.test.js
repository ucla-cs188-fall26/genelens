import test from 'node:test';
import assert from 'node:assert/strict';
import {planAnnotationCaptions} from '../shared/annotation-caption-density.js';
const bounds={left:0,top:0,right:800,bottom:500},candidate=(id,x,y=100,width=100)=>({id,x,y,z:0,width,height:24});
test('caption planner independently enforces load budget and actual rectangle separation',()=>{
 const candidates=[candidate('a',80),candidate('overlap',100),candidate('b',240),candidate('c',400)];
 const plan=planAnnotationCaptions(candidates,{bounds,limit:2});assert.deepEqual(plan.ids,['a','b']);assert.equal(plan.rectangles.length,2);assert.ok(plan.rectangles[0].left+plan.rectangles[0].width<=plan.rectangles[1].left);
 assert.deepEqual(candidates.map(item=>item.id),['a','overlap','b','c']);
});
test('bounds, unknown dimensions, long captions and obstacles collapse rather than clip labels',()=>{
 const candidates=[candidate('left',0),candidate('too-wide',400,100,900),{...candidate('unknown',200),width:0},candidate('blocked',300),candidate('safe',600)];
 assert.deepEqual(planAnnotationCaptions(candidates,{bounds,limit:24,obstacles:[{left:250,top:70,width:100,height:60}]}).ids,['safe']);
});
test('camera-projected depth and changed coordinates produce a new deterministic presentation only',()=>{
 const records=[candidate('a',80),candidate('b',240)],before=structuredClone(records);assert.deepEqual(planAnnotationCaptions(records,{bounds,limit:6}).ids,['a','b']);
 assert.deepEqual(planAnnotationCaptions([{...records[0],z:2},{...records[1],x:0}],{bounds,limit:6}).ids,[]);assert.deepEqual(records,before);
});
test('invalid budget fails closed and marker ceiling bounds candidate processing',()=>{
 assert.deepEqual(planAnnotationCaptions([candidate('a',80)],{bounds,limit:undefined}).ids,[]);
 const records=Array.from({length:51},(_,index)=>candidate(String(index),index*20+10,100,1));assert.ok(planAnnotationCaptions(records,{bounds:{...bounds,right:2000},limit:100}).ids.length<=50);assert.ok(!planAnnotationCaptions(records,{bounds:{...bounds,right:2000},limit:100}).ids.includes('50'));
});
