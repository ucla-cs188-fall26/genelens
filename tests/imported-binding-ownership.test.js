import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeLinkedFields} from '../shared/analysis-binding.js';

test('a late linked preparation cannot populate omitted fields of an imported dataset',()=>{
  const input={targets:['external-target'],candidates:[{id:'external-pair'}]},ownership={$dataset:'user-supplied',targets:'user-supplied',candidates:'user-supplied'};
  const result=mergeLinkedFields(input,{sequence:'OLD_WORKSPACE_DNA',targets:['old-target'],candidates:[]},ownership);
  assert.deepEqual(result.values,input);assert.deepEqual(result.ownership,ownership);
  assert.equal(Object.hasOwn(result.values,'sequence'),false);
  // Explicit relinking drops the dataset ownership marker and restores derivation.
  assert.equal(mergeLinkedFields(input,{sequence:'ACGT'},{}).values.sequence,'ACGT');
});
