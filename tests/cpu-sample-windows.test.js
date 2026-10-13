import test from 'node:test';
import assert from 'node:assert/strict';
import {operationCpuWindows,weightCpuSamples,chronologicalCpuSamples} from '../problems/v4/cpu-sample-windows.mjs';

test('out-of-order CPU timestamps retain every ID including duplicates without negative weights',()=>{
 const profile={startTime:1000,endTime:1030,samples:[1,2,3,4],timeDeltas:[10,20,-5,0]},before=structuredClone(profile);
 const result=chronologicalCpuSamples(profile);
 assert.deepEqual(result.samples.map(sample=>sample.id),[1,3,4,2]);
 assert.deepEqual(result.samples.map(sample=>sample.delta),[.01,.015,0,.005]);
 assert.equal(result.quality.retainedSamples,4);assert.equal(result.quality.negativeDeltas.length,1);assert.equal(result.quality.movedSamples,3);assert.deepEqual(profile,before);
 assert.throws(()=>chronologicalCpuSamples({startTime:0,endTime:1,samples:[1],timeDeltas:[]}),/Malformed/);
 assert.throws(()=>chronologicalCpuSamples({startTime:0,endTime:1,samples:[1],timeDeltas:[-1]}),/precedes/);
 assert.deepEqual(chronologicalCpuSamples({startTime:0,endTime:1,samples:[1],timeDeltas:[2]}).quality.outsideProfileBounds,[{index:0,id:1,timestampUs:2}]);
 assert.throws(()=>weightCpuSamples([{id:1,delta:-1,browserLow:0,browserHigh:1}],new Map(),[{start:0,endLow:2,endHigh:2}]),/Normalize/);
});

test('post-processing attribution keeps clock-edge uncertainty and native/idle frames',()=>{
 const op={duration:24,entries:[{startTime:100,processingStart:102,processingEnd:105}]},windows=operationCpuWindows(op),nodes=new Map([[1,{functionName:'(program)',lineNumber:-1,columnNumber:-1}],[2,{functionName:'render',url:'app.js',lineNumber:9,columnNumber:3}],[3,{functionName:'(idle)',lineNumber:-1,columnNumber:-1}]]);
 const samples=[{id:1,browserLow:103,browserHigh:106,delta:3},{id:2,browserLow:108,browserHigh:110,delta:2},{id:3,browserLow:120,browserHigh:123,delta:3},{id:2,browserLow:129,browserHigh:130,delta:1}];
 const weights=weightCpuSamples(samples,nodes,[windows[2]]);
 assert.equal(weights.certainSampleWeightMs,2);assert.equal(weights.possibleSampleWeightMs,8);
 assert.deepEqual(new Set(weights.frames.map(frame=>frame.function)),new Set(['(program)','render','(idle)']));
 assert.equal(weights.frames.find(frame=>frame.function==='render').line,10);
 assert.equal(weights.frames.find(frame=>frame.function==='render').column,4);
});

test('late processing end leaves quantization overlap possible without inventing certain post-work',()=>{
 const windows=operationCpuWindows({duration:16,entries:[{startTime:0,processingStart:10,processingEnd:15}]});
 const sample={id:1,browserLow:16,browserHigh:18,delta:2};
 const weights=weightCpuSamples([sample],new Map(),[windows[2]]);
 assert.equal(weights.certainSampleWeightMs,0);assert.equal(weights.possibleSampleWeightMs,2);
 assert.throws(()=>operationCpuWindows({duration:16,entries:[]}),/attributed/);
});
