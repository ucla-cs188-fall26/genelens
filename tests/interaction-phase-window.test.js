import test from 'node:test';
import assert from 'node:assert/strict';
import {interactionPhaseWindow} from '../problems/v4/interaction-phase-window.js';

test('phase window retains late unlabeled work and overlapping renders without inventing operation ownership',()=>{
  const records=[
    {type:'render',operationId:'other',start:8,end:12},
    {type:'commit',operationId:'Studio-key-0',time:13},
    {type:'trigger',operationId:null,label:'automatic-result-publication',time:18},
    {type:'render',operationId:null,start:19,end:25},
    {type:'commit',operationId:'Studio-key-0',time:21},
    {type:'render',operationId:null,start:5,end:9},
  ];
  const before=structuredClone(records),actual=interactionPhaseWindow(records,10,20);
  assert.deepEqual(actual.map(row=>row.operationId),['other','Studio-key-0',null,null]);
  assert.deepEqual(actual.map(row=>[row.afterNativeEventMs,row.endAfterNativeEventMs]),[[-2,2],[3,3],[8,8],[9,15]]);
  assert.deepEqual(records,before);
});

test('worker receive uses main clock; boundary observations and invalid evidence remain explicit',()=>{
  const worker={type:'worker',operationId:null,mainReceive:15,received:9999,workerTimeOrigin:1234,duration:7};
  assert.equal(interactionPhaseWindow([worker],10,20)[0].afterNativeEventMs,5);
  assert.deepEqual(interactionPhaseWindow([{type:'render',start:20,end:20}],10,20).map(row=>row.afterNativeEventMs),[10]);
  assert.deepEqual(interactionPhaseWindow([],10,20),[]);
  assert.throws(()=>interactionPhaseWindow([],20,10),/Invalid interaction/);
  assert.throws(()=>interactionPhaseWindow([{type:'commit',time:NaN}],10,20),/Invalid phase/);
  assert.throws(()=>interactionPhaseWindow([{type:'render',start:15,end:14}],10,20),/Invalid phase/);
});
