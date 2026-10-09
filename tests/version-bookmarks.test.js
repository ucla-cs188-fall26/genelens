import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialState, applyAction, inverseAction, replay } from '../shared/model.js';
import { validateProjectBundle } from '../shared/import-format.js';
test('named versions retain revision, author and time and support reversible removal', () => {
  const event={id:'bookmark-1',type:'bookmark',userId:'alice',time:123,payload:{label:'  Before mutation  ',revision:4}};
  const state=applyAction(initialState(),event);
  assert.deepEqual(state.versionBookmarks,[{id:'bookmark-1',label:'Before mutation',revision:4,author:'alice',time:123}]);
  const removal={id:'remove-1',type:'removeBookmark',userId:'alice',time:124,payload:{id:'bookmark-1'}};
  const inverse=inverseAction(state,removal),removed=applyAction(state,removal);
  assert.deepEqual(removed.versionBookmarks,[]);
  const restored=applyAction(removed,{...inverse,id:'undo',userId:'alice',time:125});
  assert.equal(restored.versionBookmarks[0].id,'bookmark-1');assert.equal(restored.versionBookmarks[0].revision,4);
  assert.deepEqual(replay(initialState(),[event,removal]).versionBookmarks,[]);
  assert.throws(()=>applyAction(state,{...event,id:'bad',payload:{label:' ',revision:0}}),/label/);
  assert.throws(()=>applyAction(state,{...event,id:'bad',payload:{label:'Invalid',revision:-1}}),/revision/);
});
test('project bookmark snapshots enforce bounded valid identities and revisions', () => {
  const state={...initialState(),sequence:'AC',reference:'AC',start:0,end:2};
  assert.throws(()=>validateProjectBundle({state:{...state,versionBookmarks:[{id:'bad',label:'Bad',revision:-1,author:'alice',time:1}]}}),/bookmark/);
  assert.throws(()=>validateProjectBundle({state:{...state,versionBookmarks:Array(201).fill({id:'x',label:'X',revision:0,author:'alice',time:1})}}),/bookmark/);
 assert.throws(()=>validateProjectBundle({state:{...state,versionBookmarks:[{id:'missing-history',label:'Old version',revision:2,author:'alice',time:1}]}}),/unavailable project history/);
});
test('restoring an older DNA revision preserves named references into document history', () => {
  const old=initialState(),current=applyAction(old,{id:'version',type:'bookmark',userId:'alice',time:1,payload:{label:'Milestone',revision:0}});
  const restored=applyAction(current,{type:'restore',payload:{state:old,revision:0}});
  assert.deepEqual(restored.versionBookmarks,current.versionBookmarks);
});
