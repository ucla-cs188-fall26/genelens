import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
import {prepareAnalysisDraft} from '../shared/automatic-analysis.js';
import {undoSource} from '../shared/retained-undo.js';
import {captureEditFeedback} from '../src/edit-feedback-evidence.js';
import {projectIntendedEditOnAcknowledgedScene} from '../shared/edit-presentation-projection.js';
import {projectEditSceneAnchors} from '../shared/edit-scene-anchor-projection.js';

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

function segmentedFixture(count){
 const initial=applyAction(initialState(),{id:'segmented-load',type:'load',payload:{genome:'custom',chrom:'preview',start:100,sequence:'A'.repeat(count),source:'SIMULATED'}}),revision=sequenceRevision(initial),origin=revision.segments[0];
 const state={...initial,sequenceRevision:{...revision,segments:Array.from({length:count},(_,i)=>({...origin,offset:i,length:1,referenceStart:100+i}))}};
 const splice={start:0,end:count,sequence:'C'.repeat(count)},after=prepareAnalysisDraft(state,null,splice,'draft:latest');
 const descriptor=captureEditFeedback({operationId:'latest',actorId:'actor',workspaceId:'work',source:undoSource(state),baseline:{acknowledgedRevision:1,sequenceRevision:sequenceRevision(state).id},beforeState:state,beforeSequence:state.sequence,splice,strand:'+',draftGeneration:1,mapping:{status:'mapped',beforeRevision:sequenceRevision(state).id,afterRevision:after.sequenceRevision.id,provenance:{kind:'canonical-working-splice'}}});
 const current=applyAction(state,{id:'ack-current',type:'edit',payload:{start:0,end:1,sequence:'A'}});
 return {state,current,descriptor,input:{descriptor,draft:{...state,...after,owner:'work',operationId:'latest',editDescriptor:descriptor},context:{workspaceId:'work',actorId:'actor',verified:true,historyIndex:null,source:undoSource(state)}}};
}

test('129 contiguous stable slices are one visible piece, not an unsupported target',()=>{
 const f=segmentedFixture(129),p=projectIntendedEditOnAcknowledgedScene(f.input,f.current);
 assert.equal(p.status,'ready');assert.equal(p.mappedPieceCount,1);
 assert.deepEqual(p.mappedIntervals,[{start:100,end:229}]);
 assert.deepEqual(p.marks,[{kind:'substitution',interval:{start:100,end:229},count:129}]);
});

test('128 separated visible pieces remain supported;129 actual gaps refuse without silently dropping coverage',()=>{
 for(const count of [128,129]){
  const f=segmentedFixture(count);let current=f.current;
  for(let i=count-1;i>0;i--)current=applyAction(current,{id:`gap-${i}`,type:'edit',payload:{start:i,end:i,sequence:'G'}});
  const p=projectIntendedEditOnAcknowledgedScene(f.input,current);
  if(count===129)assert.equal(p.status,'nonspatial');
  else{assert.equal(p.status,'ready');assert.equal(p.mappedPieceCount,128);assert.equal(p.marks.length,128);assert.equal(p.marks.reduce((n,mark)=>n+mark.count,0),128);}
 }
});

test('same-ID disjoint intervals use indexed comparisons rather than captured×current crossproduct',()=>{
 const count=512,f=segmentedFixture(count),descriptor=structuredClone(f.descriptor);let reads=0;
 for(const segment of descriptor.mapping.provenance.beforeAnchors.removedTarget.segments){const offset=segment.offset;Object.defineProperty(segment,'offset',{enumerable:true,get(){reads++;return offset;}});}
 const revision=sequenceRevision(f.current),origin=revision.segments[0];
 const current={...f.current,sequenceRevision:{...revision,segments:Array.from({length:count},(_,i)=>({...origin,offset:10000+i,length:1}))}};
 const projection={status:'ready',kind:'substitution',counts:{removed:count,inserted:count,delta:0},afterInterval:{start:100,end:612}};
 assert.equal(projectEditSceneAnchors(descriptor,current,projection),null);
 assert.ok(reads<count*100,`read${reads} captured offsets: disjoint same-ID proof must not perform quadratic overlap scan`);
});

test('outer-boundary remote insertion never pulls substitution/deletion summary into unrelated bases',()=>{
 for(const splice of [{start:4,end:6,sequence:'AA'},{start:4,end:6,sequence:''}]){
  const f=fixture('+',splice),current=applyAction(f.state,{id:'remote-boundary',type:'edit',payload:{start:2,end:2,sequence:'G'.repeat(50)}}),p=projectIntendedEditOnAcknowledgedScene(f.input,current);
  assert.equal(p.status,'ready');assert.deepEqual(p.afterInterval,{start:152,end:154});assert.equal(p.representativePosition,152);
  assert.deepEqual(p.mappedIntervals,[{start:152,end:154}]);
 }
});
