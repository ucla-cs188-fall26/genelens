import test from 'node:test';
import assert from 'node:assert/strict';
import {LineGeometry} from 'three-stdlib';
import {writeSourceSpanLine} from '../shared/source-span-line.js';
const endpoints=geometry=>[...geometry.attributes.instanceStart.array];
test('admitted source line uses exact original clipped float32 points and stable buffers across numeric windows',()=>{
 const actual=new LineGeometry().setPositions([0,0,0,0,0,0]),buffer=actual.attributes.instanceStart.array;
 try{for(let index=0;index<1000;index++){const center=index/7-30,span=17+(index%13),view={active:true,center,span,min:center-span/2,max:center+span/2},segment={start:-12.5,end:75.25},visible=segment.end>view.min&&segment.start<view.max;assert.equal(writeSourceSpanLine(actual,segment,view),visible);if(!visible)continue;
  const x=coordinate=>(coordinate-center)/span*22,original=new LineGeometry().setPositions([x(Math.max(view.min,segment.start)),0,0,x(Math.min(view.max,segment.end)),0,0]);try{assert.deepEqual(endpoints(actual),endpoints(original));assert.deepEqual(actual.boundingBox,original.boundingBox);assert.deepEqual(actual.boundingSphere,original.boundingSphere);}finally{original.dispose();}assert.equal(actual.attributes.instanceStart.array,buffer);
 }}finally{actual.dispose();}
});
test('separate source fragments never draw across a mapped gap or invalidated surface',()=>{
 const geometry=new LineGeometry().setPositions([0,0,0,0,0,0]),view={active:true,center:5,span:4,min:3,max:7};try{assert.equal(writeSourceSpanLine(geometry,{start:0,end:2},view),false);assert.equal(writeSourceSpanLine(geometry,{start:8,end:12},view),false);assert.equal(writeSourceSpanLine(geometry,{start:0,end:12},{...view,active:false}),false);}finally{geometry.dispose();}
});
