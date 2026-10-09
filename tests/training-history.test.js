import test from 'node:test';
import assert from 'node:assert/strict';
import {trainingHistory} from '../shared/training-history.js';

test('training replay binds actual model dataset and generation input to historical records', () => {
  const config={pairs:[{function:'fixture',sequence:'ACGT'}],steps:12};
  const result={modelId:'m1',sequence:'ACGT',input:{modelId:'m1',function:'actual request',temperature:0.4,maxTokens:17}};
  const state={models:[{id:'m1',manifest:{inputs:config}},{id:'m2',manifest:{inputs:{steps:99}}}],designs:[result]};
  const snapshot=trainingHistory(state);
  assert.equal(snapshot.config,config);assert.equal(snapshot.result,result);
  assert.equal(snapshot.modelId,'m1');assert.equal(snapshot.functionText,'actual request');assert.equal(snapshot.temperature,0.4);
  assert.equal(trainingHistory({...state,models:[],designs:[]}).result,null);
});

test('legacy missing generation inputs remain unavailable rather than example defaults', () => {
  const result={modelId:'legacy',sequence:'AT'};
  const snapshot=trainingHistory({models:[{id:'legacy'}],designs:[result]});
  assert.equal(snapshot.config,null);assert.equal(snapshot.input,null);
  assert.equal(snapshot.functionText,'');assert.equal(snapshot.temperature,'');assert.equal(snapshot.result,result);
});
