import test from 'node:test';
import assert from 'node:assert/strict';
import {createAnchor,reviseSequence,anchoredPieces} from '../shared/coordinate-model.js';
import {captureEditBeforeAnchors} from '../shared/edit-before-anchors.js';

const initial=()=>({genome:'custom',chrom:'draft',start:100,sequence:'ACGTACGT',sequenceRevision:{id:'r0',parentId:null,segments:[{id:'source',offset:0,length:8,referenceStart:100,orientation:'+'}]}});
function edit(state,payload,id){return {...state,sequence:state.sequence.slice(0,payload.start)+payload.sequence+state.sequence.slice(payload.end),sequenceRevision:reviseSequence(state,payload,id)};}
const capture=(state,splice,extra={})=>captureEditBeforeAnchors({beforeState:state,beforeSequence:state.sequence,beforeRevision:state.sequenceRevision?.id,splice,strand:'+',...extra});

test('queued insertion retains actual before identities, not shifted source offsets, both strands',()=>{
 const source=initial(),before=edit(source,{start:1,end:1,sequence:'TT'},'queued');
 for(const strand of ['+','-']){
  const result=capture(before,{start:5,end:7,sequence:'AA'},{strand});
  assert.equal(result.status,'available');assert.equal(result.revision,'queued');
  assert.deepEqual(result.removedTarget,createAnchor(before,{start:5,end:7,strand}));
  assert.deepEqual(anchoredPieces(result.removedTarget.segments,source.sequenceRevision).map(({start,end})=>({start,end})),[{start:3,end:5}]);
  assert.equal(result.removedTarget.strand,strand);
 }
});

test('deletion/replacement capture removed identities before splice; no whole revision or DNA copied',()=>{
 const before=initial(),splice={start:2,end:6,sequence:''},result=capture(before,splice);
 const after=edit(before,splice,'deleted');
 assert.equal(result.removedTarget.segments.reduce((sum,item)=>sum+item.length,0),4);
 assert.deepEqual(anchoredPieces(result.removedTarget.segments,after.sequenceRevision),[]);
 assert.equal('sequence' in result,false);assert.equal('sequenceRevision' in result,false);
 assert.equal(Object.isFrozen(result.removedTarget.segments[0]),true);
 assert.deepEqual(before,initial());
});

test('boundary defaults and explicit affinity retain exact chosen neighbor without strand reversal',()=>{
 const before=initial();
 for(const strand of ['+','-'])for(const boundary of [0,3,8]){
  const result=capture(before,{start:boundary,end:boundary,sequence:'A'},{strand});
  assert.equal(result.removedTarget,null);
  assert.equal(result.boundary.affinity,boundary===0?'right':'left');
  assert.deepEqual(result.boundary,createAnchor(before,{kind:'boundary',boundary,strand,affinity:boundary===0?'right':'left'}));
 }
 const right=capture(before,{start:3,end:3,sequence:'A'},{affinity:'right'});
 assert.equal(right.boundary.affinity,'right');
});

test('earlier inserted-only targets retain local identities, never invented reference coverage',()=>{
 const source=initial(),before=edit(source,{start:2,end:2,sequence:'AAA'},'earlier');
 const result=capture(before,{start:2,end:5,sequence:'CCC'});
 assert.equal(result.status,'available');
 assert.deepEqual(anchoredPieces(result.removedTarget.segments,source.sequenceRevision),[]);
 assert.equal(result.removedTarget.segments[0].referenceStart,null);
});

test('missing/mismatched/damaged before proof is explicitly unavailable without fallback',()=>{
 const before=initial();
 const sparse=[];sparse.length=1;
 for(const patch of [
  {beforeRevision:'wrong'}, {beforeSequence:'TTTTTTTT'},
  {beforeState:{...before,sequenceRevision:null}},
  {beforeState:{...before,sequenceRevision:{id:'r0',segments:sparse}}},
  {beforeState:{...before,sequenceRevision:{id:'r0',segments:[{id:'x',offset:0,length:7}]}}},
  {affinity:'guess'}, {strand:'guess'}, {splice:{start:7,end:9,sequence:'A'}},
 ])assert.equal(capture(before,{start:1,end:2,sequence:'A'},patch).status,'unavailable');
 const empty={...before,sequence:'',sequenceRevision:{id:'empty',segments:[]}};
 assert.equal(capture(empty,{start:0,end:0,sequence:'A'}).status,'unavailable');
});
