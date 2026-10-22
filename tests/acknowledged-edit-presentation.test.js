import test from 'node:test';
import assert from 'node:assert/strict';
import {applyAction} from '../shared/model.js';
import {projectIntendedEdit,projectIntendedEditOnAcknowledgedScene} from '../shared/edit-presentation-projection.js';
import {intendedEditFixture,queuedShiftedEditFixture} from './helpers/intended-edit-fixture.js';

for(const strand of ['+','-'])test(`${strand}: fresh exact canonical baseline admits all single-edit shapes without replacing working projection`,()=>{
 for(const payload of [{start:2,end:4,sequence:'TT'},{start:2,end:2,sequence:'TT'},{start:2,end:4,sequence:''},{start:2,end:4,sequence:'TTT'}]){
  const f=intendedEditFixture(payload,strand),working=projectIntendedEdit(f.intendedEdit),scene=projectIntendedEditOnAcknowledgedScene(f.intendedEdit,f.state);
  assert.equal(scene.status,'ready');assert.deepEqual(scene,working);
 }
 const queued=queuedShiftedEditFixture(strand),working=projectIntendedEdit(queued.intendedEdit),scene=projectIntendedEditOnAcknowledgedScene(queued.intendedEdit,queued.state);
 assert.equal(working.status,'ready');assert.equal(scene.status,'nonspatial');assert.deepEqual(scene.marks,[]);assert.deepEqual(scene.counts,working.counts);assert.ok(!Object.hasOwn(scene,'afterInterval'));
});

test('actual current ACK, changed source, same-text new revision and changed raw-before all refuse stale scene positions',()=>{
 const f=intendedEditFixture(),before=JSON.stringify(f),event={id:'op',type:'edit',payload:{start:2,end:4,sequence:'TT'}};
 for(const state of [applyAction(f.state,event),{...f.state,chrom:'other'},{...f.state,sequenceRevision:{...f.state.sequenceRevision,id:'same-text-different-history'}},{...f.state,sequence:'AATCGGTT'}]){
  const result=projectIntendedEditOnAcknowledgedScene(f.intendedEdit,state);assert.equal(result.status,'nonspatial');assert.deepEqual(result.marks,[]);assert.match(result.reason,/intended.*coordinate|acknowledged.*mapping/i);
 }
 assert.equal(JSON.stringify(f),before);
});
