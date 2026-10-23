import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectTrainingInput,trainingPreviewPage} from '../shared/training-input-preview.js';
import {validateTraining} from '../server/training.js';

const pair=index=>({function:'Synthetic function '+index,dna:index%2?'acgtn':'TGCA',original:{index,unknown:'retained'}});
test('preview checks actual server shape rules without changing config/raw values/defaults',()=>{
 for(const patch of [{},{maxTokens:32.5},{steps:1},{learningRate:.000001},{steps:1.5},{maxTokens:31},{learningRate:.02},{pairs:[pair(0)]},{pairs:[{function:' ',dna:'ACGT'},pair(1)]},{pairs:[{function:'x',dna:'INVALID'},pair(1)]}]){
  const config={pairs:[pair(0),pair(1)],...patch},raw=JSON.stringify(config),snapshot=JSON.stringify(config),preview=inspectTrainingInput(raw);
  let accepted=true;try{validateTraining(config);}catch{accepted=false;}
  assert.equal(preview.valid,accepted,raw);assert.equal(JSON.stringify(config),snapshot);assert.equal(preview.raw,raw);assert.deepEqual(preview.config,config);assert.equal('steps'in preview.config,'steps'in config);assert.equal(preview.config.pairs[1]?.dna,config.pairs[1]?.dna);
 }
});
test('all validation rows remain pageable beyond1000 with original ordinals and no invented validation cap',()=>{
 const config={pairs:[pair(0),pair(1)],validationPairs:Array.from({length:1003},(_,index)=>pair(index)),unknown:{literal:'preserve'}},raw=JSON.stringify(config),preview=inspectTrainingInput(raw);
 assert.equal(preview.valid,true);assert.equal(preview.lists.validationPairs.count,1003);assert.equal(preview.lists.pairs.count,2);assert.equal(preview.checkedRows,1005);
 const page=trainingPreviewPage(preview,'validationPairs',40);assert.equal(page.pageCount,41);assert.deepEqual(page.rows.map(row=>row.ordinal),[1001,1002,1003]);assert.deepEqual(page.rows[2].original,config.validationPairs[1002]);assert.equal(page.rows[2].original,preview.config.validationPairs[1002],'No per-row JSON clone');assert.equal(preview.raw,raw);
});
test('incomplete JSON, absent/malformed/empty validation data and original falsy validation semantics are explicit',()=>{
 for(const raw of ['{','null','[]'])assert.equal(inspectTrainingInput(raw).valid,false);
 const absent=inspectTrainingInput(JSON.stringify({pairs:[pair(0),pair(1)]}));assert.equal(absent.lists.validationPairs.state,'omitted');
 const empty=inspectTrainingInput(JSON.stringify({pairs:[pair(0),pair(1)],validationPairs:[]}));assert.equal(empty.lists.validationPairs.state,'array');assert.equal(empty.lists.validationPairs.count,0);
 for(const value of [null,false,0,'']){const model={pairs:[pair(0),pair(1)],validationPairs:value};assert.equal(validateTraining(model),model);const preview=inspectTrainingInput(JSON.stringify(model));assert.equal(preview.valid,true);assert.equal(preview.lists.validationPairs.state,'server-empty-falsy');}
 for(const value of [{},true,'invalid'])assert.equal(inspectTrainingInput(JSON.stringify({pairs:[pair(0),pair(1)],validationPairs:value})).valid,false);
});
