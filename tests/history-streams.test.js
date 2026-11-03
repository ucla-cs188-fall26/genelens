import { test } from 'node:test';
import assert from 'node:assert/strict';
import { indexWorkspaceHistory } from '../server/store.js';
test('history indexes separate presentation from document changes and keep no full-state snapshots', () => {
  const workspace={revision:50,state:{sequence:'AC',sequenceRevision:{id:'r50'}},events:[{id:'edit',type:'edit'},{id:'view',type:'view'},{id:'select',type:'selection'},{id:'browse',type:'browse'},{id:'note',type:'annotation'}]};
  indexWorkspaceHistory(workspace);
  assert.deepEqual(workspace.documentEvents,['edit','note']);
  assert.deepEqual(workspace.presentationEvents,['view','select','browse']);
  workspace.state.sequence='GT'; indexWorkspaceHistory(workspace);
  assert.deepEqual(workspace.snapshots,[]);
  workspace.snapshots=[{revision:50,state:{sequence:'AC'}}]; indexWorkspaceHistory(workspace); assert.deepEqual(workspace.snapshots,[]);
});
test('unchanged history indexes retain identity and append or replace histories correctly', () => {
  const workspace={revision:1,state:{sequence:'AC'},events:[{id:'edit',type:'edit'}]};
  indexWorkspaceHistory(workspace); const documents=workspace.documentEvents,presentation=workspace.presentationEvents;
  indexWorkspaceHistory(workspace); assert.equal(workspace.documentEvents,documents); assert.equal(workspace.presentationEvents,presentation);
  workspace.events.push({id:'view',type:'view'},{id:'note',type:'annotation'}); workspace.revision=3;
  indexWorkspaceHistory(workspace); assert.deepEqual(workspace.documentEvents,['edit','note']); assert.deepEqual(workspace.presentationEvents,['view']);
  workspace.events=[{id:'replace',type:'selection'}];workspace.revision=1;
  indexWorkspaceHistory(workspace);assert.deepEqual(workspace.documentEvents,[]);assert.deepEqual(workspace.presentationEvents,['replace']);
});
