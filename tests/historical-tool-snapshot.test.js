import test from 'node:test';
import assert from 'node:assert/strict';
import {historicalPanelScope,historicalToolSnapshot} from '../shared/historical-tool-snapshot.js';
const early={id:'early',kind:'motif',input:{pattern:'AAA'},result:{marker:'early'}},late={id:'late',kind:'motif',input:{pattern:'CCC'},result:{marker:'late'}};
test('seeking earlier cannot reuse selected future historical event',()=>{
  assert.equal(historicalToolSnapshot([early,late],'motif','late').record,late);
  assert.equal(historicalToolSnapshot([early],'motif','late').record,early);
  assert.equal(historicalToolSnapshot([],'motif','late').result,null);
  assert.equal(historicalToolSnapshot([early,late],'motif','late').record,late);
});
test('snapshot preserves exact original input/output and older same-revision choice',()=>{
  const before=JSON.stringify([early,late]);const selected=historicalToolSnapshot([early,late],'motif','early');
  assert.equal(selected.input,early.input);assert.equal(selected.result,early.result);assert.equal(JSON.stringify([early,late]),before);
  assert.equal(historicalToolSnapshot([early,late],'rare','late').record,null);
});
test('replay revision scopes isolate fields while retaining live and same-revision identities',()=>{
  assert.equal(historicalPanelScope('optimization',false,9),'optimization');
  assert.notEqual(historicalPanelScope('optimization',true,2),historicalPanelScope('optimization',true,3));
  assert.equal(historicalPanelScope('research',true,2),historicalPanelScope('research',true,2));
  assert.notEqual(historicalPanelScope('research',true,null,[early]),historicalPanelScope('research',true,null,[early,late]));
});
