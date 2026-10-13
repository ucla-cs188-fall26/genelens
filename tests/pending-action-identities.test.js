import test from 'node:test';
import assert from 'node:assert/strict';
import {createPendingActionIdentities} from '../shared/pending-action-identities.js';
test('thousands of sequential idle actions retain no historical IDs',()=>{
 const tracker=createPendingActionIdentities();for(let i=0;i<10000;i++){const done=tracker.register(`operation-${i}`);assert.equal(tracker.size,1);done();assert.equal(tracker.size,0);assert.equal(tracker.pending,0);}
});
test('queued view, metadata and edit preserve the full cohort until its final completion',()=>{
 const tracker=createPendingActionIdentities(),view=tracker.register('view'),metadata=tracker.register('metadata'),edit=tracker.register('edit');
 view();assert.equal(tracker.has('view'),true);metadata();assert.equal(tracker.has('metadata'),true);assert.equal(tracker.pending,1);edit();assert.equal(tracker.size,0);
});
test('duplicate retry IDs and repeated failure/cancellation completion cannot release another action',()=>{
 const tracker=createPendingActionIdentities(),first=tracker.register('stable'),retry=tracker.register('stable'),other=tracker.register('other');
 first();first();assert.equal(tracker.pending,2);assert.equal(tracker.size,2);retry();retry();assert.equal(tracker.pending,1);assert.equal(tracker.has('stable'),true);other();other();assert.equal(tracker.pending,0);assert.equal(tracker.size,0);
 const next=tracker.register('next');first();retry();other();assert.equal(tracker.pending,1);assert.equal(tracker.has('next'),true);next();
});
