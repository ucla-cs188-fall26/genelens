import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialState, applyAction, displayedEdit, reverseComplement, dna, inverseAction, prepareUndo } from '../shared/model.js';
import { projectReferenceInterval } from '../shared/coordinate-model.js';
const load = sequence => applyAction(initialState(), { id:'source', type:'load', payload:{sequence,genome:'custom',chrom:'construct',start:0,source:'Custom sequence'} });
const edit = (state,start,end,sequence,id='edit') => applyAction(state,{id,type:'edit',payload:{start,end,sequence}});
const note = (state,start,end,extra={}) => applyAction(state,{id:'note',userId:'author',type:'annotation',payload:{start,end,...extra}});
test('IUPAC complement preserves ambiguity and rejects RNA/gaps without discarding input', () => {
  assert.equal(dna('acgtryswkmbdhvn'),'ACGTRYSWKMBDHVN');
  assert.equal(reverseComplement('RYSWKMBDHVN'),'NBDHVKMWSRY');
  assert.throws(() => dna('AU')); assert.throws(() => dna('A-C'));
});
test('reverse insertion acceptance example and endpoints use complete reverse-complement input', () => {
  let state = load('AACG');
  const result = displayedEdit(state.sequence,{start:2,end:2,sequence:'AC',strand:'-'});
  state = edit(state,result.payload.start,result.payload.end,result.payload.sequence);
  assert.equal(state.sequence,'AAGTCG'); assert.equal(reverseComplement(state.sequence),'CGACTT'); assert.equal(result.caret,2);
  assert.equal(displayedEdit('AACG',{start:0,sequence:'AG',strand:'-'}).payload.sequence,'CT');
  assert.equal(displayedEdit('AACG',{start:4,sequence:'AG',strand:'-'}).caret,4);
  assert.equal(displayedEdit('AACG',{start:2,end:3,sequence:'A',strand:'-'}).payload.sequence,'T');
});
test('interval endpoint affinity excludes outside inserts and includes interior inserts', () => {
  let state = note(load('AACCGG'),2,4);
  state = edit(state,2,2,'T','left'); assert.deepEqual([state.annotations[0].start,state.annotations[0].end],[3,5]);
  state = edit(state,5,5,'T','right'); assert.deepEqual([state.annotations[0].start,state.annotations[0].end],[3,5]);
  state = edit(state,4,4,'AA','inside'); assert.deepEqual([state.annotations[0].start,state.annotations[0].end],[3,7]);
  assert.equal(state.annotations[0].mappingStatus,'partially-mapped');
});
test('equal replacements retain identity; unequal replacements retain deleted-target annotations', () => {
  const state = note(load('AACCGG'),2,4);
  const equal = edit(state,2,4,'TT'); assert.equal(equal.annotations[0].mappingStatus,'sequence-changed');
  assert.equal(equal.sequenceRevision.segments[1].id,'source:source');
  const unequal = edit(state,2,4,'TTT'); assert.equal(unequal.annotations.length,0); assert.equal(unequal.deletedAnnotations[0].mappingStatus,'deleted-target');
  assert.equal(unequal.sequenceRevision.segments[1].referenceStart,null);
  assert.deepEqual(projectReferenceInterval(unequal.sequenceRevision,0,6).map(s => [s.start,s.end]),[[0,2],[5,7]]);
});
test('pin affinity remains attached to its neighbor and deletion preserves historical identity', () => {
  let state = note(load('AACG'),2,2,{kind:'pin',boundary:2});
  state = edit(state,2,2,'GG'); assert.equal(state.annotations[0].anchor.boundary,2);
  state = edit(state,1,2,''); assert.equal(state.deletedAnnotations[0].anchor.sourceAnchor.leftNeighbor.offset,1);
  assert.equal(state.deletedAnnotations[0].mappingStatus,'deleted-target');
});
test('annotation lifecycle permits empty highlights, resolve, hide, reanchor, delete and restore', () => {
  let state = note(load('AACG'),0,2);
  state = applyAction(state,{type:'updateAnnotation',payload:{id:'note',status:'resolved',hidden:true,label:'review',anchor:{start:1,end:3}}});
  assert.equal(state.annotations[0].status,'resolved'); assert.equal(state.annotations[0].start,1);
  state = applyAction(state,{type:'removeAnnotation',payload:{id:'note'}});
  state = applyAction(state,{type:'restoreAnnotation',payload:{id:'note'}});
  assert.equal(state.annotations[0].label,'review');
});
test('authored undo preserves later nonoverlapping collaborator DNA and conflicts on overlap', () => {
  let state = load('AACCGG'); const events=[];
  for (const event of [{id:'alice',userId:'a',type:'edit',payload:{start:1,end:2,sequence:'TT'}},{id:'bob',userId:'b',type:'edit',payload:{start:6,end:7,sequence:'A'}}]) {
    event.inverse = inverseAction(state,event); events.push(event); state=applyAction(state,event);
  }
  const undo = prepareUndo(events,'a'); state=applyAction(state,{...undo,id:'undo'}); assert.equal(state.sequence,'AACCGA');
  assert.throws(() => prepareUndo([...events,{id:'overlap',userId:'b',type:'edit',payload:{start:1,end:2,sequence:'C'}}],'a'),/collaborator/);
});
test('typing transaction undoes and redoes atomically while retaining later remote bases', () => {
  let state = load('AACCGG'); const events=[];
  for (const event of [{id:'a1',userId:'a',type:'edit',payload:{start:1,end:1,sequence:'T',transactionId:'typing'}},{id:'a2',userId:'a',type:'edit',payload:{start:2,end:2,sequence:'G',transactionId:'typing'}},{id:'b1',userId:'b',type:'edit',payload:{start:7,end:8,sequence:'A'}}]) {
    event.inverse=inverseAction(state,event); events.push(event); state=applyAction(state,event);
  }
  const undo={...prepareUndo(events,'a'),id:'undo',userId:'a'};
  undo.inverse=inverseAction(state,undo); state=applyAction(state,undo); events.push(undo);
  assert.equal(state.sequence,'AACCGA');
  const redo={...prepareUndo(events,'a',{redo:true}),id:'redo',userId:'a'};
  state=applyAction(state,redo); assert.equal(state.sequence,'ATGACCGA');
});
test('undo deletion restores reference segment identities and affected annotations', () => {
  let state=note(load('AACCGG'),2,4);
  const event={id:'delete',userId:'a',type:'edit',payload:{start:1,end:5,sequence:''}};
  event.inverse=inverseAction(state,event); state=applyAction(state,event);
  assert.equal(state.deletedAnnotations.length,1);
  state=applyAction(state,{...prepareUndo([event],'a'),id:'undo'});
  assert.equal(state.sequence,'AACCGG'); assert.equal(state.deletedAnnotations.length,0);
  assert.deepEqual([state.annotations[0].start,state.annotations[0].end],[2,4]);
  assert.ok(state.sequenceRevision.segments.every(segment => segment.id==='source:source' && segment.referenceStart !== null));
});
test('conflict decisions remain attributable document events without undoing other work', () => {
  const state=applyAction(load('AC'),{id:'resolution-op',userId:'reviewer',time:123,type:'conflictResolution',payload:{id:'conflict',resolution:'keep-current',parentRevision:4}});
  assert.equal(state.sequence,'AC'); assert.deepEqual(state.conflictResolutions[0],{id:'conflict',resolution:'keep-current',parentRevision:4,operationId:'resolution-op',author:'reviewer',time:123});
  assert.throws(()=>applyAction(state,{type:'conflictResolution',payload:{id:'conflict',resolution:'overwrite',parentRevision:4}}),/Invalid/);
});
test('partial replacement gaps remain excluded through later unrelated and equal-length edits', () => {
  let state=note(load('AACCGGTT'),1,7);
  state=edit(state,3,5,'AAA','replacement');
  const replacementId='replacement:insert';
  assert.ok(!state.annotations[0].anchor.segments.some(segment=>segment.id===replacementId));
  state=edit(state,8,9,'C','unrelated');
  assert.ok(!state.annotations[0].anchor.segments.some(segment=>segment.id===replacementId),'An unrelated edit cannot reattach the annotation to replacement bases');
  state=edit(state,4,5,'G','substitute-gap');
  assert.ok(!state.annotations[0].anchor.segments.some(segment=>segment.id===replacementId),'Substituting an unannotated replacement base cannot restore its annotation');
});
test('insertion within a replacement gap stays excluded while insertion within surviving coverage joins the annotation', () => {
  let state=note(load('AACCGGTT'),1,7);
  state=edit(state,3,5,'AAA','replacement');
  state=edit(state,4,4,'T','gap-insertion');
  assert.ok(!state.annotations[0].anchor.segments.some(segment=>segment.id==='gap-insertion:insert'));
  state=edit(state,2,2,'T','covered-insertion');
  assert.ok(state.annotations[0].anchor.segments.some(segment=>segment.id==='covered-insertion:insert'));
});
test('first-boundary pin defaults to the existing right neighbor and is deleted when that base is removed', () => {
  let state=note(load('AACG'),0,0,{kind:'pin',boundary:0});
  assert.equal(state.annotations[0].anchor.affinity,'right');
  state=edit(state,0,0,'T','prepend');
  assert.equal(state.annotations[0].anchor.boundary,1);
  state=edit(state,1,2,'','delete-attached');
  assert.equal(state.deletedAnnotations[0].mappingStatus,'deleted-target');
  const explicit=note(load('AACG'),0,0,{kind:'pin',boundary:0,affinity:'left'});
  assert.equal(edit(explicit,0,0,'T','explicit-prepend').annotations[0].anchor.boundary,0);
});
test('removing the last surviving fragment does not reattach a highlight to its replacement gap', () => {
  let state=note(load('AACCGGTT'),1,7);
  state=edit(state,3,5,'AAA','replacement');
  state=edit(state,1,3,'','remove-left');
  assert.deepEqual([state.annotations[0].start,state.annotations[0].end],[4,6]);
  state=edit(state,4,6,'','remove-right');
  assert.equal(state.annotations.length,0); assert.equal(state.deletedAnnotations[0].mappingStatus,'deleted-target');
});
