import test from 'node:test';
import assert from 'node:assert/strict';
import {historyPosition} from '../shared/history-position.js';

test('historical provider cutoff uses the selected event, not latest workspace revision or time', () => {
  const work={id:'w',createdAt:100,revision:99,updatedAt:999,events:[{id:'a',revision:3,time:200},{id:'b',revision:7,time:300}]};
  assert.equal(historyPosition(work,null),null);
  assert.deepEqual({...historyPosition(work,0),key:null},{key:null,revision:0,at:100});
  assert.deepEqual({...historyPosition(work,1),key:null},{key:null,revision:3,at:200});
  assert.notEqual(historyPosition(work,1).key,historyPosition(work,2).key);
});

test('missing, malformed or out-of-range historical metadata does not fabricate a cutoff', () => {
  const work={id:'w',events:[{id:'a'},{id:'b',revision:2,time:'2026-10-09T00:00:00.000Z'}]};
  assert.equal(historyPosition(work,0).at,null);
  assert.equal(historyPosition(work,1).at,null);
  assert.equal(historyPosition(work,1).revision,null);
  assert.equal(historyPosition(work,2).at,1791504000000);
  for(const count of [-1,3,1.5,undefined]) {
    assert.equal(historyPosition(work,count).at,null);
    assert.equal(historyPosition(work,count).revision,null);
  }
});
