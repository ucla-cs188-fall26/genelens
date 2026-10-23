import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
import {prepareAnalysisDraft} from '../shared/automatic-analysis.js';
import {undoSource} from '../shared/retained-undo.js';
import {captureEditFeedback} from '../src/edit-feedback-evidence.js';
import {projectIntendedEditOnAcknowledgedScene} from '../shared/edit-presentation-projection.js';

function fixture(strand,splice={start:4,end:6,sequence:'AA'}){
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'preview',start:100,sequence:'AACCGGTT',source:'SIMULATED'}});
 const prior=prepareAnalysisDraft(state,null,{start:0,end:0,sequence:'TT'},'draft:prior');
 const before={...state,...prior},after=prepareAnalysisDraft(state,prior,splice,'draft:latest');
 const descriptor=captureEditFeedback({operationId:'latest',actorId:'actor',workspaceId:'work',source:undoSource(state),baseline:{acknowledgedRevision:1,sequenceRevision:sequenceRevision(before).id},beforeState:before,beforeSequence:before.sequence,splice,strand,draftGeneration:2,mapping:{status:'mapped',beforeRevision:sequenceRevision(before).id,afterRevision:after.sequenceRevision.id,provenance:{kind:'canonical-working-splice'}}});
 return {state,before,input:{descriptor,draft:{...state,...after,owner:'work',operationId:'latest',editDescriptor:descriptor},context:{workspaceId:'work',actorId:'actor',verified:true,historyIndex:null,source:undoSource(state)}}};
}
for(const strand of ['+','-'])test(`${strand}: queued edit uses captured stable bases instead of shifted working offsets`,()=>{
 const f=fixture(strand),snapshot=JSON.stringify(f),p=projectIntendedEditOnAcknowledgedScene(f.input,f.state);
 assert.equal(p.status,'ready');assert.equal(p.coordinateDomain,'acknowledged-working');
 assert.deepEqual(p.marks,[{kind:'substitution',interval:{start:102,end:104},count:2}]);
 assert.deepEqual(p.afterInterval,{start:102,end:104});assert.deepEqual(p.intendedInterval,{start:104,end:106});
 assert.equal(JSON.stringify(f),snapshot,'projection never changes DNA or evidence');
});
test('queued insertion maps only the explicitly captured affinity neighbor',()=>{
 const f=fixture('+',{start:4,end:4,sequence:'A'}),p=projectIntendedEditOnAcknowledgedScene(f.input,f.state);
 assert.equal(p.status,'ready');assert.deepEqual(p.marks,[{kind:'insertion',boundary:102,interval:{start:102,end:102},count:1}]);
 // Remove ONLY chosen left neighbor; right neighbor survives. Never switch sides.
 const changed=applyAction(f.state,{id:'remote',type:'edit',payload:{start:1,end:2,sequence:''}});
 assert.equal(projectIntendedEditOnAcknowledgedScene(f.input,changed).status,'nonspatial');
});
test('local-only bases, absent evidence, wrong source and ambiguous identities never invent scene positions',()=>{
 const local=fixture('+',{start:0,end:2,sequence:'AA'});
 assert.equal(projectIntendedEditOnAcknowledgedScene(local.input,local.state).status,'nonspatial');
 const f=fixture('+');
 assert.equal(projectIntendedEditOnAcknowledgedScene(f.input,{...f.state,chrom:'other'}).status,'nonspatial');
 const revision=sequenceRevision(f.state),segment=revision.segments[0];
 const ambiguous={...f.state,sequenceRevision:{...revision,segments:[{...segment,length:4},{...segment,length:4}]}};
 assert.equal(projectIntendedEditOnAcknowledgedScene(f.input,ambiguous).status,'nonspatial');
 const descriptor=structuredClone(f.input.descriptor);delete descriptor.mapping.provenance.beforeAnchors;
 assert.equal(projectIntendedEditOnAcknowledgedScene({...f.input,descriptor,draft:{...f.input.draft,editDescriptor:descriptor}},f.state).status,'nonspatial');
});
test('remote insertion splits substitution marks without filling unrelated acknowledged bases',()=>{
 const f=fixture('+'),state=applyAction(f.state,{id:'remote',type:'edit',payload:{start:3,end:3,sequence:'G'}});
 const p=projectIntendedEditOnAcknowledgedScene(f.input,state);
 assert.equal(p.status,'ready');assert.equal(p.mappedPieceCount,2);
 assert.deepEqual(p.marks,[{kind:'substitution',interval:{start:102,end:103},count:1},{kind:'substitution',interval:{start:104,end:105},count:1}]);
 const partial=applyAction(f.state,{id:'remote-delete',type:'edit',payload:{start:2,end:3,sequence:''}});
 assert.equal(projectIntendedEditOnAcknowledgedScene(f.input,partial).status,'nonspatial','partial coverage is not complete intended geometry');
});
test('surviving interval does not depend on an unrelated deleted boundary neighbor',()=>{
 const f=fixture('+'),state=applyAction(f.state,{id:'remote-delete',type:'edit',payload:{start:1,end:2,sequence:''}});
 const p=projectIntendedEditOnAcknowledgedScene(f.input,state);
 assert.equal(p.status,'ready');assert.deepEqual(p.marks,[{kind:'substitution',interval:{start:101,end:103},count:2}]);
});
test('malformed current identities and foreign context cannot be projected',()=>{
 const f=fixture('+'),revision=sequenceRevision(f.state),segment=revision.segments[0],sparse=[];sparse.length=1;
 for(const segments of [sparse,[{...segment,offset:Number.MAX_SAFE_INTEGER}],[{...segment,length:7}],[{...segment,orientation:'-'}]])
  assert.equal(projectIntendedEditOnAcknowledgedScene(f.input,{...f.state,sequenceRevision:{...revision,segments}}).status,'nonspatial');
 assert.equal(projectIntendedEditOnAcknowledgedScene({...f.input,context:{...f.input.context,actorId:'other'}},f.state).status,'unavailable');
});
