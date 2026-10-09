import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeLinkedFields,editedInputOwnership} from '../shared/analysis-binding.js';

test('a late linked preparation cannot populate omitted fields of an imported dataset',()=>{
  const input={targets:['external-target'],candidates:[{id:'external-pair'}]},ownership={$dataset:'user-supplied',targets:'user-supplied',candidates:'user-supplied'};
  const result=mergeLinkedFields(input,{sequence:'OLD_WORKSPACE_DNA',targets:['old-target'],candidates:[]},ownership);
  assert.deepEqual(result.values,input);assert.deepEqual(result.ownership,ownership);
  assert.equal(Object.hasOwn(result.values,'sequence'),false);
  // Explicit relinking drops the dataset ownership marker and restores derivation.
  assert.equal(mergeLinkedFields(input,{sequence:'ACGT'},{}).values.sequence,'ACGT');
});

test('valid import replaces an incomplete draft without losing ownership of omitted fields',()=>{
  const next={targets:['external']};
  const ownership=editedInputOwnership('{"sequence":',JSON.stringify(next),{sequence:'linked'},true);
  assert.equal(ownership.$dataset,'user-supplied');
  assert.equal(ownership.targets,'user-supplied');
  assert.deepEqual(mergeLinkedFields(next,{sequence:'OLD',targets:['old']},ownership).values,next);
});

test('manual draft recovery pins supplied fields and incomplete edits do not produce ownership',()=>{
  assert.deepEqual(editedInputOwnership('{', '{"sequence":"ACGT"}',{}),{sequence:'user-supplied'});
  assert.throws(()=>editedInputOwnership('{}','{',{}));
  assert.deepEqual(editedInputOwnership('{"sequence":"ACGT","length":20}','{"sequence":"ACGT","length":21}',{sequence:'linked'}),{sequence:'linked',length:'user-supplied'});
});
