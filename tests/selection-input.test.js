import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIntervalSelection } from '../shared/selection-input.js';
test('numeric interval-set input converts inclusive bases once and retains disjoint order', () => {
  assert.deepEqual(parseIntervalSelection('6-8, 1–3, 4', 8), [{start:0,end:3},{start:3,end:4},{start:5,end:8}]);
  assert.throws(() => parseIntervalSelection('1-4,4-6',8), /overlap/);
  for (const text of ['0-2','3-2','1-9','1-2,','chr1:1-2','1.5-2','']) assert.throws(() => parseIntervalSelection(text,8));
  assert.throws(() => parseIntervalSelection(Array(101).fill('1').join(','),8), /1–100/);
});
