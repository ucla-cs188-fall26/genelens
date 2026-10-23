import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeLinkedDraft} from '../shared/analysis-binding.js';

test('primer-only linked context changes preserve unknown raw JSON tokens and omissions',()=>{
 const text='{ "unknown":9007199254740993,"duplicate":1,"duplicate":2,"step":5,"candidates":[] }';
 const derived={sequence:'ACGT',targets:['selected-target'],candidates:[{id:'original',forward:'AC',reverse:'GT'}]};
 const result=mergeLinkedDraft(text,derived,{}, {preservePrimerRaw:true});
 assert.ok(result.text.includes('"unknown":9007199254740993,"duplicate":1,"duplicate":2'));
 assert.deepEqual(JSON.parse(result.text).candidates,derived.candidates);assert.equal('length'in JSON.parse(result.text),false);
 for(const key of Object.keys(derived))assert.equal(result.ownership[key],'linked');
 assert.equal(mergeLinkedDraft(result.text,derived,result.ownership,{preservePrimerRaw:true}).text,result.text);
});
test('primer raw merge retains exact imported omissions and individually pinned fields',()=>{
 const text=' {"unknown":9007199254740993,"candidates":[{"id":"manual"}]} ';
 const derived={sequence:'ACGT',targets:['selected-target'],candidates:[]};
 assert.equal(mergeLinkedDraft(text,derived,{$dataset:'user-supplied'},{preservePrimerRaw:true}).text,text);
 const result=mergeLinkedDraft(text,derived,{candidates:'user-supplied'},{preservePrimerRaw:true});
 assert.ok(result.text.includes('"unknown":9007199254740993'));assert.deepEqual(JSON.parse(result.text).candidates,[{id:'manual'}]);
 assert.equal(result.ownership.candidates,'user-supplied');
});
