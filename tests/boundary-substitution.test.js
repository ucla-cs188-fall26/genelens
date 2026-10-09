import test from 'node:test';import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {createAnchor,reviseSequence,mapAnnotation} from '../shared/coordinate-model.js';
const state={genome:'custom',chrom:'construct',start:0,sequence:'ACGTACGTACGT',reference:'ACGTACGTACGT'};
test('equal-length substitutions preserve boundary position and neighbor identity for both affinities and all edges',()=>{
  for(const affinity of ['left','right'])for(const boundary of [0,2,3,4,5,6,12]){
    const anchor=createAnchor(state,{kind:'boundary',boundary,affinity}),annotation={kind:'pin',start:boundary,end:boundary,anchor};
    for(const edit of [{start:2,end:6,sequence:'TTTT'},{start:0,end:12,sequence:'T'.repeat(12)}]){
      const revision=reviseSequence(state,edit,'substitution'),mapped=mapAnnotation(annotation,state,edit,revision);
      assert.equal(mapped.start,boundary,`${affinity} boundary${boundary} edit${edit.start}-${edit.end}`);assert.equal(mapped.end,boundary);assert.equal(mapped.anchor.boundary,boundary);assert.deepEqual(mapped.anchor.leftNeighbor,anchor.leftNeighbor);assert.deepEqual(mapped.anchor.rightNeighbor,anchor.rightNeighbor);assert.notEqual(mapped.mappingStatus,'deleted-target');assert.equal(mapped.anchor.revision,'substitution');
      const attached=affinity==='right'?boundary:boundary-1;assert.equal(mapped.mappingStatus,edit.start<=attached&&attached<edit.end?'sequence-changed':'mapped');
    }
  }
});
test('insertions still respect affinity and genuine deletion still marks the attached target deleted',()=>{
  for(const affinity of ['left','right']){
    const anchor=createAnchor(state,{kind:'boundary',boundary:4,affinity}),annotation={kind:'pin',start:4,end:4,anchor};
    const inserted={start:4,end:4,sequence:'AA'},shifted=mapAnnotation(annotation,state,inserted,reviseSequence(state,inserted,'insert'));
    assert.equal(shifted.start,affinity==='left'?4:6);
    const removed={start:3,end:5,sequence:''},deleted=mapAnnotation(annotation,state,removed,reviseSequence(state,removed,'delete'));
    assert.equal(deleted.mappingStatus,'deleted-target');assert.equal(deleted.start,3);
  }
});
test('full native-editor replacement keeps a saved pin at8 in the shared document history',()=>{
  let document=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'test',start:0,sequence:'ACGT'.repeat(24)}});
  document=applyAction(document,{id:'note',type:'annotation',payload:{kind:'pin',start:8,end:8,label:'Cross-layout note'}});
  const before=document.annotations[0];document=applyAction(document,{id:'editor-replacement',type:'edit',payload:{start:0,end:96,sequence:document.sequence.slice(0,-1)+'A'}});
  assert.equal(document.annotations[0].id,before.id);assert.equal(document.annotations[0].start,8);assert.equal(document.annotations[0].end,8);assert.deepEqual(document.annotations[0].anchor.leftNeighbor,before.anchor.leftNeighbor);assert.equal(document.deletedAnnotations.length,0);
});
