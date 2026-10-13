import test from 'node:test';
import assert from 'node:assert/strict';
import {numericSketchPayload} from '../shared/numeric-sketch.js';

const input={state:{sequence:'ACGT',start:0},view:{center:2,span:4},range:{start:0,end:4},camera:{quaternion:[0,0,0,1]},shape:'pen'};
const parse=text=>numericSketchPayload({...input,text});

test('numeric sketch rejects omitted, extra and nonfinite coordinates instead of inventing zeros',()=>{
 for(const text of [', 2; 3,','0, 2; 3,',', 2; 3, 0','0,,2; 3,0','0, ,2; 3,0','0 1 2; 3 0','0,1,2; 3,0',' ; \n ','NaN,2;3,0','Infinity,2;3,0','1e309,2;3,0','1001,2;3,0','0,2;3,-1001']){
  assert.throws(()=>parse(text),/Enter (two finite scene coordinates|2)/,text);
 }
});

test('numeric sketch preserves explicit zero and supported comma, whitespace and scientific notation formats',()=>{
 const expected=[[0,2,.5],[3,0,.5]];
 for(const text of ['0, 2; 3, 0','0 2;3 0',' 0 , 2 \n 3 , 0 ','0\t2;3\t0','0e0,2e0;3E+0,-0']){
  const payload=parse(text);
  assert.equal(payload.points.length,2,text);
  payload.points.forEach((point,index)=>point.forEach((value,axis)=>assert.equal(value===expected[index][axis],true,text)));
  assert.deepEqual(payload.anchor,{start:0,end:4});
  assert.deepEqual(payload.plane.quaternion,input.camera.quaternion);
 }
 assert.deepEqual(parse('-1e3,+1000;0,0').points,[[-1000,1000,.5],[0,0,.5]]);
});
