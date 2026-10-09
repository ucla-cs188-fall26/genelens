import { test } from 'node:test';
import assert from 'node:assert/strict';
import { indexWorkspaceHistory } from '../server/store.js';
test('history indexes separate presentation from document changes and snapshots are immutable', () => {
  const workspace={revision:50,state:{sequence:'AC',sequenceRevision:{id:'r50'}},events:[{id:'edit',type:'edit'},{id:'view',type:'view'},{id:'select',type:'selection'},{id:'note',type:'annotation'}]};
  indexWorkspaceHistory(workspace);
  assert.deepEqual(workspace.documentEvents,['edit','note']);
  assert.deepEqual(workspace.presentationEvents,['view','select']);
  workspace.state.sequence='GT'; indexWorkspaceHistory(workspace);
  assert.equal(workspace.snapshots.length,1); assert.equal(workspace.snapshots[0].state.sequence,'AC');
});
