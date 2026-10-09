import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evidenceCoverageLabel} from '../shared/evidence.js';
test('empty evidence distinguishes pending, failure, partial, unavailable and returned absence',()=>{
  for(const status of ['waiting','loading'])assert.match(evidenceCoverageLabel({status,features:[]}),/not yet evaluated/);
  assert.match(evidenceCoverageLabel({status:'failed'}),/coverage unknown/);
  assert.match(evidenceCoverageLabel({status:'partial'}),/not evaluated absence/);
  assert.match(evidenceCoverageLabel({status:'unavailable',error:'assembly mismatch'}),/assembly mismatch/);
  assert.match(evidenceCoverageLabel({status:'complete',features:[]}),/No returned observations/);
  assert.equal(evidenceCoverageLabel({status:'complete',features:[{value:0}]}),'');
});
