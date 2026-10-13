import test from 'node:test';
import assert from 'node:assert/strict';
import {BufferAttribute} from 'three';
import {WebGLAttributes} from 'three/src/renderers/webgl/WebGLAttributes.js';
import {writeDirtyFloatComponent} from '../shared/dirty-float-attribute.js';
test('Float32 equality avoids false dirty values from higher precision color math',()=>{
  const attribute=new BufferAttribute(new Float32Array(12),3),value=.123456789;assert.equal(writeDirtyFloatComponent(attribute,3,value),true);const ranges=structuredClone(attribute.updateRanges);assert.equal(writeDirtyFloatComponent(attribute,3,value),false);assert.equal(attribute.array[3],Math.fround(value));assert.deepEqual(attribute.updateRanges,ranges);
});
test('separated writes merge pending ranges without dropping changes before a renderer upload',()=>{
  const attribute=new BufferAttribute(new Float32Array(24),3);attribute.addUpdateRange(18,3);attribute.addUpdateRange(6,3);writeDirtyFloatComponent(attribute,1,.5);assert.deepEqual(attribute.updateRanges,[{start:1,count:20}]);writeDirtyFloatComponent(attribute,23,.75);assert.deepEqual(attribute.updateRanges,[{start:1,count:23}]);assert.equal(attribute.version,0,'caller controls the one upload version bump');attribute.needsUpdate=true;assert.equal(attribute.version,1);
  attribute.clearUpdateRanges();writeDirtyFloatComponent(attribute,15,.2);assert.deepEqual(attribute.updateRanges,[{start:15,count:1}]);
});
test('actual Three upload lifecycle clears initial bufferData ranges and next upload is partial, preserving callbacks',()=>{
  const uploads=[],callbacks=[],gl={FLOAT:5126,ARRAY_BUFFER:34962,createBuffer:()=>({}),bindBuffer(){},bufferData(type,array,usage){uploads.push({kind:'data',type,values:Array.from(array),usage});},bufferSubData(type,byteOffset,array,start,count){uploads.push({kind:'sub',type,byteOffset,start,count,values:Array.from(array.slice(start,start+count))});}};
  const renderer=WebGLAttributes(gl),attribute=new BufferAttribute(new Float32Array(12),3);attribute.onUpload(function(){callbacks.push(this);});
  for(let i=0;i<12;i++)writeDirtyFloatComponent(attribute,i,.1+i/100);attribute.needsUpdate=true;assert.deepEqual(attribute.updateRanges,[{start:0,count:12}]);renderer.update(attribute,gl.ARRAY_BUFFER);assert.equal(uploads[0].kind,'data');assert.deepEqual(attribute.updateRanges,[]);assert.equal(callbacks.length,1);assert.equal(callbacks[0],attribute);
  for(let i=3;i<6;i++)writeDirtyFloatComponent(attribute,i,.8+i/100);attribute.needsUpdate=true;renderer.update(attribute,gl.ARRAY_BUFFER);assert.deepEqual(uploads[1],{kind:'sub',type:gl.ARRAY_BUFFER,byteOffset:12,start:3,count:3,values:Array.from(attribute.array.slice(3,6))});assert.deepEqual(attribute.updateRanges,[]);assert.equal(callbacks.length,2);
  writeDirtyFloatComponent(attribute,1,.7);attribute.needsUpdate=true;writeDirtyFloatComponent(attribute,9,.9);attribute.needsUpdate=true;assert.deepEqual(attribute.updateRanges,[{start:1,count:9}]);renderer.update(attribute,gl.ARRAY_BUFFER);assert.equal(uploads[2].start,1);assert.equal(uploads[2].count,9);assert.deepEqual(attribute.updateRanges,[]);assert.equal(callbacks.length,3);
});
