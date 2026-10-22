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
