import test from 'node:test';
import assert from 'node:assert/strict';
import {projectIntendedPresentation,projectIntendedEditOnAcknowledgedScene,projectIntendedWorkingContext} from '../shared/edit-presentation-projection.js';
import {intendedEditFixture,queuedShiftedEditFixture} from './helpers/intended-edit-fixture.js';

test('combined presentation preserves original public projection and inset guards across both strands',()=>{
 for(const strand of ['+','-'])for(const fixture of [intendedEditFixture,queuedShiftedEditFixture]){
  const f=fixture===intendedEditFixture?fixture(undefined,strand):fixture(strand);
  const valid=f.intendedEdit;
  const inputs=[valid,{},
   {...valid,context:{...valid.context,verified:false}},
   {...valid,context:{...valid.context,actorId:'other'}},
   {...valid,context:{...valid.context,source:{...valid.context.source,start:999}}},
   {...valid,draft:{...valid.draft,sequence:'N'.repeat(valid.draft.sequence.length)}},
   {...valid,draft:{...valid.draft,sequenceRevision:{...valid.draft.sequenceRevision,parentId:'wrong'}}},
  ];
  for(const input of inputs){
   const scene=projectIntendedEditOnAcknowledgedScene(input,f.state);
   const context=scene.status==='nonspatial'?projectIntendedWorkingContext(input):null;
   assert.deepEqual(projectIntendedPresentation(input,f.state),{scene,context});
  }
 }
});

test('combined presentation never caches a prior proof for mutable input identities',()=>{
 const f=queuedShiftedEditFixture('+'),input=f.intendedEdit;
 assert.equal(projectIntendedPresentation(input,f.state).scene.status,'nonspatial');
 const original=input.draft.sequence;input.draft.sequence='N'.repeat(original.length);
 assert.equal(projectIntendedPresentation(input,f.state).scene.status,'unavailable');
 assert.equal(projectIntendedPresentation(input,f.state).context,null);
 input.draft.sequence=original;
 assert.equal(projectIntendedPresentation(input,f.state).scene.status,'nonspatial');
 input.context.verified=false;
 assert.equal(projectIntendedPresentation(input,f.state).scene.status,'unavailable');
});
