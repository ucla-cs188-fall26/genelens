import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
import {prepareAnalysisDraft} from '../shared/automatic-analysis.js';
import {createEditDescriptor,withEditStatus} from '../shared/edit-operation-descriptor.js';
import {undoSource} from '../shared/retained-undo.js';
import {projectIntendedEdit} from '../shared/edit-presentation-projection.js';

function fixture(payload={start:2,end:4,sequence:'TT'},strand='+'){
 const load={id:'load',type:'load',payload:{genome:'custom',chrom:'projection',start:100,sequence:'AACCGGTT',source:'SIMULATED'}},state=applyAction(initialState(),load),prepared=prepareAnalysisDraft(state,null,payload,'draft:op');
 const descriptor=createEditDescriptor({operationId:'op',actorId:'actor',workspaceId:'work',source:undoSource(state),baseline:{acknowledgedRevision:1,sequenceRevision:sequenceRevision(state).id},beforeSequence:state.sequence,splice:payload,strand,draftGeneration:1,mapping:{status:'mapped',beforeRevision:sequenceRevision(state).id,afterRevision:prepared.sequenceRevision.id,provenance:{kind:'canonical-working-splice'}}});
 const draft={...prepared,owner:'work',operationId:'op',genome:state.genome,chrom:state.chrom,start:state.start,parentSequence:state.sequence,status:'pending',editDescriptor:descriptor};
 return {descriptor:withEditStatus(descriptor,'saving'),draft,context:{workspaceId:'work',actorId:'actor',verified:true,historyIndex:null,source:undoSource(state)},state};
}

for(const strand of ['+','-'])for(const [kind,payload,markers]of [
 ['substitution',{start:2,end:4,sequence:'TT'},['substitution']],
 ['insertion',{start:2,end:2,sequence:'TT'},['insertion']],
 ['deletion',{start:2,end:4,sequence:''},['deletion']],
 ['replacement',{start:2,end:4,sequence:'TTT'},['deletion','insertion']],
])test(`${strand}: exact ${kind} marks use canonical working coordinates and never replace canonical state`,()=>{
 const f=fixture(payload,strand),before=JSON.stringify(f),result=projectIntendedEdit(f);
 assert.equal(result.status,'ready');assert.equal(result.kind,kind);assert.equal(result.operationId,'op');assert.equal(result.coordinateDomain,'working');
 assert.deepEqual(result.beforeInterval,{start:100+payload.start,end:100+payload.end});assert.deepEqual(result.afterInterval,{start:100+payload.start,end:100+payload.start+payload.sequence.length});
 assert.deepEqual(result.marks.map(mark=>mark.kind),markers);assert.ok(result.marks.length<=2);assert.equal(result.persistence,'saving');assert.equal(result.displayStrand,strand);
 assert.equal(JSON.stringify(f),before);assert.ok(!Object.hasOwn(result,'sequence'));assert.ok(!JSON.stringify(result).includes('AACCGGTT'));
});

test('only current verified live actor/workspace/source and exact draft-operation identity admit any preview',()=>{
 const f=fixture();
 for(const context of [{...f.context,verified:false},{...f.context,actorId:'other'},{...f.context,workspaceId:'other'},{...f.context,historyIndex:0},{...f.context,source:{...f.context.source,chrom:'other'}}]){
  const result=projectIntendedEdit({...f,context});assert.equal(result.status,'unavailable');assert.deepEqual(result.marks,[]);
 }
 for(const draft of [{...f.draft,owner:'other'},{...f.draft,operationId:'other'},{...f.draft,chrom:'other'},{...f.draft,editDescriptor:{...f.draft.editDescriptor,actorId:'other'}}])assert.equal(projectIntendedEdit({...f,draft}).status,'unavailable');
 assert.equal(projectIntendedEdit({...f,draft:null}).status,'none');assert.equal(projectIntendedEdit({...f,descriptor:null}).status,'none');
});

test('unknown mapping is explicit nonspatial status with exact counts but no invented interval',()=>{
 const f=fixture(),descriptor=createEditDescriptor({operationId:'op',actorId:'actor',workspaceId:'work',source:f.context.source,baseline:f.descriptor.baseline,beforeSequence:f.state.sequence,splice:{start:2,end:4,sequence:'TT'},strand:'+',draftGeneration:1});
 const result=projectIntendedEdit({...f,descriptor,draft:{...f.draft,sequenceRevision:null,editDescriptor:descriptor}});
 assert.equal(result.status,'nonspatial');assert.match(result.reason,/mapping/i);assert.deepEqual(result.counts,{removed:2,inserted:2,delta:0});assert.deepEqual(result.marks,[]);assert.ok(!Object.hasOwn(result,'beforeInterval'));assert.ok(!Object.hasOwn(result,'afterInterval'));
});

test('mapping revision, exact edit body/removed text, context, lengths and finite bounds must agree',()=>{
 const f=fixture();
 for(const draft of [{...f.draft,sequenceRevision:{...f.draft.sequenceRevision,id:'other'}},{...f.draft,sequenceRevision:{...f.draft.sequenceRevision,parentId:'other'}},{...f.draft,sequenceRevision:{...f.draft.sequenceRevision,edit:{...f.draft.sequenceRevision.edit,removed:'AA'}}},{...f.draft,sequence:'AATAGGTT'},{...f.draft,sequence:f.draft.sequence+'A'}]){
  const result=projectIntendedEdit({...f,draft});assert.equal(result.status,'unavailable');assert.deepEqual(result.marks,[]);
 }
 for(const descriptor of [{...f.descriptor,target:{...f.descriptor.target,start:NaN}},{...f.descriptor,source:{...f.descriptor.source,start:Number.MAX_SAFE_INTEGER}},{...f.descriptor,context:{...f.descriptor.context,left:'G'}}])assert.equal(projectIntendedEdit({...f,descriptor}).status,'unavailable');
});

test('large changes are constant-size marks/counts, not one rendered record per base',()=>{
 const f=fixture({start:2,end:4,sequence:'A'.repeat(50000)}),result=projectIntendedEdit(f);
 assert.equal(result.status,'ready');assert.deepEqual(result.counts,{removed:2,inserted:50000,delta:49998});assert.equal(result.marks.length,2);assert.ok(JSON.stringify(result).length<2048);
});
