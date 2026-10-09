import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePretrained,pretrainedHistory} from '../shared/pretrained-input.js';

test('omitted and explicit pretrained defaults resolve to the same executed input',()=>{
  const implicit=validatePretrained({mode:'chat',prompt:'Explain DNA.'});
  const explicit=validatePretrained({mode:'chat',prompt:'Explain DNA.',messages:[],maxTokens:128,temperature:0,model:'HuggingFaceTB/SmolLM2-135M-Instruct'});
  assert.deepEqual(implicit,explicit);
  assert.equal(implicit.temperature,0);
  assert.equal(implicit.maxTokens,128);
});

test('pretrained input owns a copy of history and excludes request metadata',()=>{
  const request={mode:'chat',prompt:'Continue.',messages:[{role:'user',content:'Earlier question',privateField:'not model input'}],computation:{requestId:'request'},requesterApplication:{name:'browser'}};
  const input=validatePretrained(request);
  request.messages[0].content='Changed draft';
  request.messages.push({role:'assistant',content:'Later answer'});
  assert.deepEqual(input.messages,[{role:'user',content:'Earlier question'}]);
  assert.equal(Object.hasOwn(input,'computation'),false);
  assert.equal(Object.hasOwn(input,'requesterApplication'),false);
});

test('pretrained input rejects incompatible models and history instead of silently adapting them',()=>{
  assert.throws(()=>validatePretrained({mode:'base',prompt:'DNA',model:'HuggingFaceTB/SmolLM2-135M-Instruct'}),/allowlisted/);
  assert.throws(()=>validatePretrained({mode:'base',prompt:'DNA',messages:[]}),/history/);
  assert.throws(()=>validatePretrained({mode:'chat',prompt:'DNA',messages:[{role:'tool',content:'untrusted'}]}),/history/);
  assert.throws(()=>validatePretrained({mode:'chat',prompt:'DNA',temperature:NaN}),/Temperature/);
});

test('pretrained replay only exposes completed records in the supplied historical state',()=>{
  const record={id:'old',kind:'pretrained',manifest:{status:'completed',inputs:{mode:'chat',prompt:'Old question'}},result:{text:'Old answer'}};
  const future={...record,id:'future',result:{text:'Future answer'}};
  const historical={analyses:[record,{...record,id:'unknown',manifest:{...record.manifest,status:'unknown'}},{...record,id:'legacy',manifest:undefined},{...record,id:'different',kind:'other'}]};
  const current={analyses:[...historical.analyses,future]};
  assert.deepEqual(pretrainedHistory(historical).map(item=>item.id),['old']);
  assert.deepEqual(pretrainedHistory(current).map(item=>item.id),['old','future']);
  assert.deepEqual(pretrainedHistory({analyses:[]}),[]);
  assert.deepEqual(pretrainedHistory(undefined),[]);
  assert.equal(record.result.text,'Old answer');
});
