import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {restoredAnnotationTarget,validateAnnotationTombstone} from '../shared/annotation-restoration.js';

const load=()=>applyAction(initialState(),{id:'source',type:'load',payload:{genome:'custom',chrom:'construct',start:1000,sequence:'ACGT'.repeat(25),tracks:[],source:'SIMULATED'}});
const add=(state,payload={})=>applyAction(state,{id:'note',userId:'actor',type:'annotation',payload:{start:20,end:30,label:'Original note',color:'#123456',strand:'-',provenance:{engine:'SIMULATED'},...payload}});
const remove=state=>applyAction(state,{type:'removeAnnotation',payload:{id:'note'}});
const restore=state=>applyAction(state,{type:'restoreAnnotation',payload:{id:'note'}});
const edit=(state,payload,id='edit')=>applyAction(state,{id,type:'edit',payload});

test('ordinary deleted subset preserves stable offsets through multiple edits and restores the active-note equivalent',()=>{
 let active=add(load()),deleted=remove(active);const original=structuredClone(active.annotations[0]);
 assert.equal(original.anchor.segments[0].offset,20);
 for(const [index,payload] of [{start:0,end:0,sequence:'AAAAA'},{start:27,end:27,sequence:'CC'},{start:1,end:2,sequence:''}].entries()){
  active=edit(active,payload,`edit-${index}`);deleted=edit(deleted,payload,`edit-${index}`);
  assert.deepEqual(deleted.deletedAnnotations[0].anchor,active.annotations[0].anchor);
  assert.equal(deleted.deletedAnnotations[0].status,'deleted');
 }
 const result=restore(deleted);assert.deepEqual(result.annotations,active.annotations);assert.equal(result.deletedAnnotations.length,0);assert.deepEqual(result.annotations[0].provenance,original.provenance);assert.deepEqual(result.annotations[0].anchor.sourceAnchor,original.anchor);
 assert.equal(result.annotations[0].anchor.segments[0].offset,20,'Subset identity must not be replaced by parent segment offset0');
});

test('legacy interval projection derives shifted and disjoint exact coverage rather than restoring stale bounding offsets',()=>{
 const original=add(load()),tombstone=remove(original).deletedAnnotations[0],shifted=edit(load(),{start:0,end:0,sequence:'AAAAA'});
 const mapped=restoredAnnotationTarget(tombstone,shifted);assert.deepEqual([mapped.start,mapped.end],[25,35]);assert.deepEqual(mapped.anchor.segments.map(s=>[s.id,s.offset,s.length]),[['source:source',20,10]]);
 const gap=edit(load(),{start:24,end:26,sequence:'AAA'}),fragmented=restoredAnnotationTarget(tombstone,gap);
 assert.deepEqual([fragmented.start,fragmented.end],[20,31]);assert.deepEqual(fragmented.anchor.segments.map(s=>[s.offset,s.length]),[[20,4],[26,4]]);assert.equal(fragmented.mappingStatus,'partially-mapped');
 const foreign={...tombstone,anchor:{...tombstone.anchor,contig:'other'}};assert.throws(()=>restoredAnnotationTarget(foreign,shifted),/unresolved/);
 const ambiguous=structuredClone(shifted);ambiguous.sequence+='A'.repeat(10);ambiguous.sequenceRevision.segments.push({...tombstone.anchor.segments[0]});assert.throws(()=>restoredAnnotationTarget(tombstone,ambiguous),/unresolved/);
});

test('fully removed targets remain historical and require explicit reanchor; undo of an unrelated shift keeps the exact target',()=>{
 const original=add(load()),deleted=remove(original),cut=edit(deleted,{start:20,end:30,sequence:''});
 assert.equal(cut.deletedAnnotations[0].mappingStatus,'deleted-target');assert.throws(()=>restore(cut),/explicit new anchor/);
 const reviewed=applyAction(cut,{type:'restoreAnnotation',payload:{id:'note',anchor:{kind:'interval',start:2,end:5,strand:'-'}}});assert.deepEqual([reviewed.annotations[0].start,reviewed.annotations[0].end],[2,5]);
 const payload={start:0,end:0,sequence:'AA'},operation={id:'shift',type:'edit',payload},inverse=inverseAction(deleted,operation),shifted=applyAction(deleted,operation),undone=applyAction(shifted,{...inverse,id:'undo-shift'}),restored=restore(undone);
 assert.deepEqual(restored.annotations[0].anchor.segments,original.annotations[0].anchor.segments);assert.deepEqual([restored.annotations[0].start,restored.annotations[0].end],[20,30]);
 const removal={id:'target-cut',type:'edit',payload:{start:20,end:30,sequence:''}},targetInverse=inverseAction(deleted,removal),without=applyAction(deleted,removal),returned=applyAction(without,{...targetInverse,id:'undo-target-cut'}),recovered=restore(returned);
 assert.deepEqual([recovered.annotations[0].start,recovered.annotations[0].end],[20,30]);assert.deepEqual(recovered.annotations[0].anchor.segments,original.annotations[0].anchor.segments);assert.equal(recovered.annotations[0].mappingStatus,'mapped');
});

test('deleted boundary affinity follows its own stable neighbor, and deleted neighbors never fall back to an unrelated base',()=>{
 for(const affinity of ['left','right']){
  const original=add(load(),{kind:'pin',start:20,end:20,boundary:20,affinity}),deleted=remove(original),shifted=edit(deleted,{start:20,end:20,sequence:'AAA'}),restored=restore(shifted);
  assert.equal(restored.annotations[0].start,affinity==='left'?20:23);assert.equal(restored.annotations[0].end,restored.annotations[0].start);assert.equal(restored.annotations[0].anchor.affinity,affinity);
  const attached=affinity==='left'?19:20,cut=edit(deleted,{start:attached,end:attached+1,sequence:''});assert.throws(()=>restore(cut),/explicit new anchor/);
 }
 const empty=applyAction(initialState(),{id:'empty-source',type:'load',payload:{genome:'custom',chrom:'construct',start:0,sequence:'',tracks:[],source:'SIMULATED'}}),pin=add(empty,{kind:'pin',start:0,end:0,boundary:0});assert.deepEqual(restore(remove(pin)).annotations,pin.annotations);
});

test('historical stable-piece list order cannot reverse the restored current interval',()=>{
 const state=load(),tombstone=remove(add(state)).deletedAnnotations[0];
 const segment=tombstone.anchor.segments[0];
 tombstone.anchor.segments=[{...segment,offset:27,length:3},{...segment,offset:20,length:3}];
 const restored=restoredAnnotationTarget(tombstone,state);
 assert.deepEqual([restored.start,restored.end],[20,30]);
 assert.deepEqual(restored.anchor.segments.map(piece=>[piece.offset,piece.length]),[[20,3],[27,3]]);
 assert.equal(restored.anchor.segments.reduce((sum,piece)=>sum+piece.length,0),6,'Unrecorded gap remains excluded');
 assert.deepEqual(tombstone.anchor.segments.map(piece=>piece.offset),[27,20],'Historical evidence stays untouched');
});

test('reference tombstones preserve their immutable source interval through working DNA edits',()=>{
 const original=add(load(),{anchor:{domain:'reference',assembly:'hg38',contig:'chr2',kind:'interval',start:500,end:510,strand:'-'}}),note=original.annotations[0],deleted=edit(remove(original),{start:0,end:50,sequence:''});assert.deepEqual(restore(deleted).annotations,[note]);
});

test('project import validates tombstone shapes and identity collisions but retains honest historical coordinates and unknown legacy mapping',()=>{
 const cut=edit(remove(add(load())),{start:0,end:80,sequence:''}),historical=structuredClone(cut);assert.ok(historical.deletedAnnotations[0].anchor.sourceAnchor.end>historical.sequence.length);assert.deepEqual(validateProjectBundle({state:historical}).state,historical);
 const legacy=remove(add(load()));delete legacy.deletedAnnotations[0].anchor;assert.doesNotThrow(()=>validateProjectBundle({state:legacy}));assert.throws(()=>restore(legacy),/unresolved/);
 for(const change of [a=>a.id='',a=>a.start=-1,a=>a.end='30',a=>a.anchor.domain='unknown',a=>a.anchor.segments[0].offset=-1,a=>a.anchor.segments.push({...a.anchor.segments[0]})]){const state=remove(add(load()));change(state.deletedAnnotations[0]);assert.throws(()=>validateProjectBundle({state}),/deleted annotation|deleted project|stable identit/);}
 const collision=remove(add(load()));collision.annotations=[{...collision.deletedAnnotations[0],status:'open'}];assert.throws(()=>validateProjectBundle({state:collision}),/Duplicate active or deleted/);
 const foreign=remove(add(load()));foreign.deletedAnnotations[0].anchor.contig='historical-other';assert.doesNotThrow(()=>validateProjectBundle({state:foreign}));assert.throws(()=>restore(foreign),/unresolved/);
 const oversized=remove(add(load()));oversized.deletedAnnotations[0].anchor.segments=Array(200001).fill(oversized.deletedAnnotations[0].anchor.segments[0]);assert.throws(()=>validateAnnotationTombstone(oversized.deletedAnnotations[0]),/deleted project annotation anchor/);
});
