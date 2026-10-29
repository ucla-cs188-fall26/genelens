import test from 'node:test';import assert from 'node:assert/strict';
import {createClassifierNumericCapture} from '../server/classifier-numeric-diagnostic.js';
const stages=['numpy-begin','numpy-end','sklearn-begin','sklearn-end','libsvm-begin','libsvm-end','artifact-begin','artifact-end','npz-begin','npz-end','validation-begin','validation-end'],prefix='BIOLENS_CLASSIFIER_NUMERIC ',line=(stage,elapsedMs)=>prefix+JSON.stringify({stage,elapsedMs})+'\n';
test('numeric phase capture separates exact dependency artifact NPZ and validation stages with bounded copies',()=>{
 const capture=createClassifierNumericCapture();for(const [index,stage]of stages.entries()){const value=line(stage,index);capture.feed(value.slice(0,11));capture.feed(value.slice(11).replace('\n','\r\n'));}capture.finish();const status=capture.status();assert.equal(status.complete,true);assert.equal(status.last.stage,'validation-end');assert.deepEqual(status.records,stages.map((stage,index)=>({stage,elapsedMs:index})));status.records[0].stage='mutated';assert.equal(capture.status().records[0].stage,'numpy-begin');
});
test('numeric capture rejects extra data order invalid clocks and overlong lines without retaining values',()=>{
 for(const value of [prefix+'{"stage":"numpy-begin","elapsedMs":0,"sample":"PRIVATE"}\n',line('sklearn-begin',0),line('numpy-begin',-1),prefix+'x'.repeat(10000)+'\n']){const capture=createClassifierNumericCapture();capture.feed(value);capture.finish();const status=capture.status();assert.equal(status.last,null);assert.ok(status.records.length<=12);assert.equal(JSON.stringify(status).includes('PRIVATE'),false);assert.ok(JSON.stringify(status).length<2048);}
 const capture=createClassifierNumericCapture();capture.feed(line('numpy-begin',2)+line('numpy-end',1));capture.finish();assert.equal(capture.status().last,null);capture.feed(line('numpy-end',3));assert.equal(capture.status().last,null);
});
