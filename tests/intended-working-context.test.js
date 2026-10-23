import test from 'node:test';
import assert from 'node:assert/strict';
import * as projection from '../shared/edit-presentation-projection.js';
import {queuedShiftedEditFixture} from './helpers/intended-edit-fixture.js';
import {intendedEditFixture} from './helpers/intended-edit-fixture.js';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {IntendedWorkingContext} from '../src/IntendedWorkingContext.js';
import {initialState,applyAction} from '../shared/model.js';
import {prepareAnalysisDraft} from '../shared/automatic-analysis.js';
import {undoSource} from '../shared/retained-undo.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
import {captureEditFeedback} from '../src/edit-feedback-evidence.js';

test('queued draft remains exact even when its working coordinates cannot be placed on acknowledged DNA',()=>{
 const f=queuedShiftedEditFixture('+');
 assert.equal(projection.projectIntendedEdit(f.intendedEdit).status,'ready');
 assert.equal(projection.projectIntendedEditOnAcknowledgedScene(f.intendedEdit,f.state).status,'nonspatial');
});
for(const strand of ['+','-'])test(`${strand}: intended context shows exact oriented before/after without assigning acknowledged positions`,()=>{
 const f=queuedShiftedEditFixture(strand),snapshot=JSON.stringify(f);
 assert.equal(typeof projection.projectIntendedWorkingContext,'function');
 const context=projection.projectIntendedWorkingContext(f.intendedEdit);
 assert.equal(context.coordinateDomain,'intended-working');assert.equal(context.operationId,'latest');
 assert.equal(context.before.changed.text,strand==='+'?'CC':'GG');
 assert.equal(context.after.changed.text,strand==='+'?'AA':'TT');
 assert.deepEqual(context.before.interval,{start:104,end:106});assert.equal(context.before.changed.omitted,0);
 assert.equal(JSON.stringify(f),snapshot);assert.equal('marks' in context,false);
});
test('retired ownership, forged body or cleared pair cannot expose intended context',()=>{
 const f=queuedShiftedEditFixture('+');assert.equal(typeof projection.projectIntendedWorkingContext,'function');
 assert.equal(projection.projectIntendedWorkingContext({}),null);
 assert.equal(projection.projectIntendedWorkingContext({...f.intendedEdit,context:{...f.intendedEdit.context,verified:false}}),null);
 assert.equal(projection.projectIntendedWorkingContext({...f.intendedEdit,draft:{...f.intendedEdit.draft,sequence:'T'.repeat(f.intendedEdit.draft.sequence.length)}}),null);
});
test('real captured local-only target shows the full intended change, not imaginary source marks',()=>{
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'local',start:100,sequence:'ACGT',source:'SIMULATED'}});
 const prior=prepareAnalysisDraft(state,null,{start:0,end:0,sequence:'TT'},'draft:prior'),before={...state,...prior},splice={start:0,end:2,sequence:'GA'},after=prepareAnalysisDraft(state,prior,splice,'draft:next');
 const descriptor=captureEditFeedback({operationId:'next',actorId:'actor',workspaceId:'work',source:undoSource(state),baseline:{acknowledgedRevision:1,sequenceRevision:sequenceRevision(before).id},beforeState:before,beforeSequence:before.sequence,splice,strand:'-',draftGeneration:2,mapping:{status:'mapped',beforeRevision:sequenceRevision(before).id,afterRevision:after.sequenceRevision.id,provenance:{kind:'canonical-working-splice'}}});
 const input={descriptor,draft:{...state,...after,owner:'work',operationId:'next',editDescriptor:descriptor},context:{workspaceId:'work',actorId:'actor',verified:true,historyIndex:null,source:undoSource(state)}};
 const source=projection.projectIntendedEditOnAcknowledgedScene(input,state),context=projection.projectIntendedWorkingContext(input);
 assert.equal(source.status,'nonspatial');assert.deepEqual(source.marks,[]);
 assert.equal(context.before.changed.text,'AA');assert.equal(context.after.changed.text,'TC');
 assert.deepEqual(context.counts,{removed:2,inserted:2,delta:0});
 assert.equal(context.beforeRevision,'draft:prior');assert.equal(context.afterRevision,'draft:next');
});
test('large before/after excerpts are bounded and passive with exact omitted counts and no hidden DNA copy',()=>{
 const f=intendedEditFixture({start:2,end:4,sequence:'C'.repeat(50000)}),context=projection.projectIntendedWorkingContext(f.intendedEdit);
 assert.equal(context.after.changed.text.length,33);assert.equal(context.after.changed.omitted,49968);
 assert.equal(context.after.changed.total,50000);assert.ok(JSON.stringify(context).length<1500);
 const markup=renderToStaticMarkup(React.createElement(IntendedWorkingContext,{context}));
 assert.match(markup,/not positioned on acknowledged DNA/);assert.match(markup,/49968 changed bases omitted/);
 assert.doesNotMatch(markup,/<button|<input|<textarea|tabindex|data-base|onClick|onPointer/);
 assert.ok(markup.length<2500);assert.equal(renderToStaticMarkup(React.createElement(IntendedWorkingContext,{context:null})), '');
});
test('deletion retains removed ghost and an explicit empty after body',()=>{
 const f=intendedEditFixture({start:2,end:4,sequence:''},'-'),context=projection.projectIntendedWorkingContext(f.intendedEdit);
 assert.equal(context.before.changed.text,'GG');assert.equal(context.after.changed.text,'');
 const markup=renderToStaticMarkup(React.createElement(IntendedWorkingContext,{context}));
 assert.match(markup,/2 removed \/ 0 inserted/);assert.match(markup,/∅/);
});
