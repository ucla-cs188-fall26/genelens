import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {committedWorkspaceMetadata} from '../server/workspace-summary.js';
import {generationArchiveFixtureWorkspace} from '../e2e/helpers/generation-archive-fixture-workspace.js';
test('actual native archive fixture retains persistable member IDs and materializes public members without opaque raw',()=>{
 const user={id:'fixture-actor',name:'Fixture actor',guest:false},f=generationArchiveFixtureWorkspace(user,'fixture-work',initialState());
 assert.deepEqual(committedWorkspaceMetadata(f.work).memberIds,[user.id]);assert.deepEqual(f.work.members,[user.id]);
 f.work.generationRecoveryQuarantines=[{raw:'PRIVATE ORIGINAL'}];const dto=f.publicWork();assert.deepEqual(dto.members,[user]);assert.equal(Object.hasOwn(dto,'generationRecoveryQuarantines'),false);assert.deepEqual(f.work.members,[user.id]);
});
