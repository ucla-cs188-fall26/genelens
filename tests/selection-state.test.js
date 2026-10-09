import test from 'node:test';
import assert from 'node:assert/strict';
import {retainExactSelectionState} from '../shared/selection-state.js';

test('exact shallow range and plain selected target reuse prior references',()=>{
  const range={start:4,end:4},target={name:'Selected sequence',kind:'Selection',start:104,end:104};
  assert.equal(retainExactSelectionState(range,{end:4,start:4}),range);
  assert.equal(retainExactSelectionState(target,{...target}),target);
});
test('changed range, absolute source coordinates, feature and extra metadata are replaced',()=>{
  const range={start:4,end:4},changed={start:5,end:5};
  assert.equal(retainExactSelectionState(range,changed),changed);
  const target={name:'Selected sequence',kind:'Selection',start:104,end:104},shifted={...target,start:204,end:204};
  assert.equal(retainExactSelectionState(target,shifted),shifted);
  for(const previous of [{...target,kind:'Gene'},{...target,resumeMapping:{revision:'old'}},{...target,anchor:undefined},{...target,[Symbol('metadata')]:true}])assert.equal(retainExactSelectionState(previous,target),target);
  assert.equal(retainExactSelectionState(null,target),target);
});
test('functional updater deduplicates against latest batched value, not a stale closure',()=>{
  const initial={start:1,end:1},next={start:2,end:2};
  const updates=[previous=>retainExactSelectionState(previous,next),previous=>retainExactSelectionState(previous,{start:2,end:2})];
  assert.equal(updates.reduce((state,update)=>update(state),initial),next);
  assert.notEqual(retainExactSelectionState({start:-0,end:0},{start:0,end:0}).start,-0);
  const nan={start:NaN,end:0};assert.equal(retainExactSelectionState(nan,{...nan}),nan);
});
