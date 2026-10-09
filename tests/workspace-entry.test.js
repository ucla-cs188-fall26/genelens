import test from 'node:test';
import assert from 'node:assert/strict';
import {withJoinedWorkspace} from '../shared/workspace-entry.js';

const joined={id:'destination',state:{name:'Authoritative name',sequence:'ACGT'},revision:7,updatedAt:123,owner:'owner',members:[{id:'owner'},{id:'new-member'}],roles:{'new-member':'viewer'},invite:'private-token'};
const summary={id:'destination',name:'Authoritative name',revision:7,updatedAt:123,owner:'owner',members:2};
test('successful new invitation contributes the destination without another network read',()=>{
  const previous=[{id:'old',name:'Previously available'}],before=structuredClone({previous,joined});
  assert.deepEqual(withJoinedWorkspace(previous,joined),[summary,...previous]);
  assert.deepEqual({previous,joined},before);
});
test('rejoining replaces and deduplicates stale destination summaries',()=>{
  const previous=[{id:'destination',name:'Old name',revision:1},{id:'other',name:'Other'},{id:'destination',name:'Duplicate'}];
  assert.deepEqual(withJoinedWorkspace(previous,joined),[summary,previous[1]]);
});
test('navigation summary does not change viewer permission or expose scientific document content',()=>{
  const [result]=withJoinedWorkspace([],joined);
  assert.deepEqual(Object.keys(result).sort(),['id','members','name','owner','revision','updatedAt']);
  assert.equal(joined.roles['new-member'],'viewer');assert.equal(joined.state.sequence,'ACGT');
  assert.equal(result.state,undefined);assert.equal(result.roles,undefined);assert.equal(result.invite,undefined);
});
