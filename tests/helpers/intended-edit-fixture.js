import {initialState,applyAction} from '../../shared/model.js';
import {prepareAnalysisDraft} from '../../shared/automatic-analysis.js';
import {sequenceRevision} from '../../shared/coordinate-model.js';
import {undoSource} from '../../shared/retained-undo.js';
import {createEditDescriptor,withEditStatus} from '../../shared/edit-operation-descriptor.js';
export function intendedEditFixture(payload={start:2,end:4,sequence:'TT'},strand='+'){
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'preview',start:100,sequence:'AACCGGTT',source:'SIMULATED'}}),prepared=prepareAnalysisDraft(state,null,payload,'draft:op');
 const descriptor=createEditDescriptor({operationId:'op',actorId:'actor',workspaceId:'work',source:undoSource(state),baseline:{acknowledgedRevision:1,sequenceRevision:sequenceRevision(state).id},beforeSequence:state.sequence,splice:payload,strand,draftGeneration:1,mapping:{status:'mapped',beforeRevision:sequenceRevision(state).id,afterRevision:prepared.sequenceRevision.id,provenance:{kind:'canonical-working-splice'}}});
 return {state,view:{center:104,span:8},intendedEdit:{descriptor:withEditStatus(descriptor,'saving'),draft:{...prepared,owner:'work',operationId:'op',genome:state.genome,chrom:state.chrom,start:state.start,parentSequence:state.sequence,status:'pending',editDescriptor:descriptor},context:{workspaceId:'work',actorId:'actor',verified:true,historyIndex:null,source:undoSource(state)}}};
}

export function queuedShiftedEditFixture(strand='+'){
 const f=intendedEditFixture(),prior=prepareAnalysisDraft(f.state,null,{start:0,end:0,sequence:'TT'},'draft:prior'),payload={start:4,end:6,sequence:'AA'},prepared=prepareAnalysisDraft(f.state,prior,payload,'draft:latest');
 const descriptor=createEditDescriptor({operationId:'latest',actorId:'actor',workspaceId:'work',source:undoSource(f.state),baseline:{acknowledgedRevision:1,sequenceRevision:prior.sequenceRevision.id},beforeSequence:prior.sequence,splice:payload,strand,draftGeneration:2,mapping:{status:'mapped',beforeRevision:prior.sequenceRevision.id,afterRevision:prepared.sequenceRevision.id,provenance:{kind:'canonical-working-splice'}}});
 return {...f,intendedEdit:{...f.intendedEdit,descriptor:withEditStatus(descriptor,'saving'),draft:{...f.intendedEdit.draft,...prepared,operationId:'latest',editDescriptor:descriptor}}};
}
