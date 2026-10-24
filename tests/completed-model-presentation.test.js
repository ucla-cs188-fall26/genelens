import test from 'node:test';
import assert from 'node:assert/strict';
import {completedModelPresentation} from '../shared/completed-model-presentation.js';

const model=id=>({id,status:'complete',createdAt:1,completedAt:2,baseModel:'Recorded base',manifest:{modelVersion:'Recorded base + LoRA',inputHash:'a'.repeat(64),inputs:{name:'Not a model name',pairs:[{function:'private function',dna:'ACGT'},{function:'other',dna:'TGCA'}],validationPairs:[]}},metrics:{steps:20,pairs:2,validationPairs:0,baseModelRevision:'recorded-revision'}});
test('completed records retain original identity/version/dataset/completion without inferring human names or biological source',()=>{
 const record=model('original-A'),before=structuredClone(record),view=completedModelPresentation(record);
 assert.equal(view.id,record.id);assert.match(view.label,/original-A/);assert.match(view.label,/Recorded base/);assert.equal(view.name,null);assert.equal(view.baseRevision,'recorded-revision');assert.equal(view.method,'Recorded base + LoRA');assert.equal(view.trainingPairs,2);assert.equal(view.validationPairs,0);assert.equal(view.inputHash,'a'.repeat(64));assert.equal(view.completedAt,'1970-01-01T00:00:00.002Z');assert.equal(view.createdAt,'1970-01-01T00:00:00.001Z');assert.equal(view.steps,20);
 assert.doesNotMatch(view.label,/Not a model name|private function|ACGT|validated|efficacy/);assert.deepEqual(record,before);
 assert.notEqual(completedModelPresentation(model('original-A')).label,completedModelPresentation(model('original-B')).label,'same date and steps cannot erase original IDs');
});
test('missing/malformed legacy data stays unavailable; valid zero and declared names remain literal',()=>{
 const view=completedModelPresentation({id:'legacy',status:'complete',createdAt:1,metrics:{pairs:0,validationPairs:0,steps:0}});
 assert.equal(view.trainingPairs,0);assert.equal(view.validationPairs,0);assert.equal(view.steps,0);assert.equal(view.completedAt,null);assert.equal(view.baseRevision,null);assert.equal(view.baseModel,null);assert.match(view.label,/completion unavailable/);
 for(const value of [null,{},[],{id:'malformed',name:{},baseModel:[],createdAt:'yesterday',completedAt:Infinity,metrics:{pairs:'0',validationPairs:-1,steps:NaN},manifest:{inputHash:'bad'}}])assert.doesNotThrow(()=>completedModelPresentation(value));
 assert.equal(completedModelPresentation({...model('named'),name:'Actual recorded name'}).name,'Actual recorded name');
});
test('conflicting recorded input counts/hash/base never choose convenient metadata or fabricate agreement',()=>{
 const record=model('conflict');record.inputHash='b'.repeat(64);record.metrics.pairs=3;record.metrics.validationPairs=4;record.metrics.baseModel='Different recorded base';const view=completedModelPresentation(record);
 assert.equal(view.trainingPairs,null);assert.equal(view.validationPairs,null);assert.equal(view.inputHash,null);assert.equal(view.baseModel,null);assert.ok(view.issues.length>=4);assert.match(view.issues.join(' '),/conflict/i);
});
