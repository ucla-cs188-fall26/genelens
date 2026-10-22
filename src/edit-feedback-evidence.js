import {canonicalInput} from '../shared/analysis-run.js';
import {createEditDescriptor,withEditStatus} from '../shared/edit-operation-descriptor.js';
import {replay} from '../shared/model.js';
import {sequenceRevision,reviseSequence} from '../shared/coordinate-model.js';
import {captureEditBeforeAnchors} from '../shared/edit-before-anchors.js';
import {undoSource} from '../shared/retained-undo.js';
import {captureUndoTarget,inspectUndoPrerequisites} from './retained-undo-target.js';

// Only actual immutable producer captures carry the otherwise transient local
// mapping revision. This is not ACK authority and adds no retained journal.
const captures=new WeakSet();
export function captureEditFeedback(input){
 const supplied=input.mapping?.provenance;
 let mapping=input.mapping;
 if(supplied&&Object.hasOwn(supplied,'beforeAnchors')&&!input.beforeState)
  throw Error('Before-anchor provenance requires the exact original before state.');
 if(input.beforeState&&mapping?.status==='mapped'){
  const beforeAnchors=captureEditBeforeAnchors({beforeState:input.beforeState,beforeSequence:input.beforeSequence,beforeRevision:input.baseline?.sequenceRevision,splice:input.splice,strand:input.strand});
  if(supplied&&Object.hasOwn(supplied,'beforeAnchors')&&canonicalInput(supplied.beforeAnchors)!==canonicalInput(beforeAnchors))
   throw Error('Before-anchor provenance differs from the original before state.');
  mapping={...mapping,provenance:{...supplied,beforeAnchors}};
 }
 const descriptor=createEditDescriptor({...input,mapping});captures.add(descriptor);return descriptor;
}

// Reconstruct transient identities from the ORIGINAL raw prefix, not the ACK's
// possibly OT-shifted payload. New local producers use draft:<operation ID>.
// No revision chain, DNA or second operation journal is retained by this module.
function originalBeforeState(base,operations){
 let state=base;
 for(const operation of operations.slice(0,-1)){
  if(operation.expectedSequence!==state.sequence)throw Error('Original local prefix differs.');
  const edit={...operation.payload,sequence:operation.payload.sequence.toUpperCase()};
  const sequence=state.sequence.slice(0,edit.start)+edit.sequence+state.sequence.slice(edit.end);
  if(sequence!==operation.nextSequence)throw Error('Original local result differs.');
  state={...state,sequence,sequenceRevision:reviseSequence(state,edit,`draft:${operation.id}`)};
 }
 return state;
}

/** No request is issued here. Reuse the existing retained raw operation evidence
 * and canonical ACK relation proof; a fulfilled promise is not a save receipt. */
export function acknowledgeEditFeedback(descriptor,{workspace,event,journal}={}){
 const unconfirmed=reason=>Object.freeze({...withEditStatus(descriptor,'outcome-unconfirmed'),persistence:Object.freeze({state:'outcome-unconfirmed',reason})});
 try{
  if(!captures.has(descriptor))return unconfirmed('The original immutable producer capture is unavailable.');
  if(workspace?.id!==descriptor.workspaceId||event?.id!==descriptor.operationId||event.userId!==descriptor.actorId||event.type!=='edit'||!Number.isSafeInteger(event.revision))return unconfirmed('The exact original edit acknowledgment is not available.');
  const canonical=workspace.events?.find(item=>item?.id===event.id);
  if(!canonical||canonicalInput(canonical)!==canonicalInput(event))return unconfirmed('Canonical acknowledgment history is incomplete.');
  if(journal?.operations?.at(-1)?.id!==descriptor.operationId)return unconfirmed('Original edit operation evidence requires reconciliation.');
  const operation=journal.operations.at(-1),base=replay(workspace.initial,workspace.events,journal.baseRevision);
  if(descriptor.baseline.acknowledgedRevision<journal.baseRevision||descriptor.baseline.acknowledgedRevision>=event.revision)return unconfirmed('The original acknowledged baseline does not match its operation history.');
  const acknowledged=replay(workspace.initial,workspace.events,descriptor.baseline.acknowledgedRevision);
  if(canonicalInput(descriptor.source)!==canonicalInput(undoSource(base))||canonicalInput(descriptor.source)!==canonicalInput(undoSource(acknowledged)))return unconfirmed('The original working source does not match its acknowledged history.');
  if(journal.operations.length===1&&descriptor.baseline.sequenceRevision!==sequenceRevision(base).id)return unconfirmed('The original working baseline does not match its acknowledged source.');
  const expected=createEditDescriptor({operationId:operation.id,transactionId:operation.payload.transactionId??null,actorId:descriptor.actorId,workspaceId:workspace.id,source:undoSource(base),baseline:descriptor.baseline,beforeSequence:operation.expectedSequence,splice:{start:operation.payload.start,end:operation.payload.end,sequence:operation.payload.sequence.toUpperCase()},strand:descriptor.display.strand,draftGeneration:descriptor.draftGeneration,mapping:descriptor.mapping});
  if(canonicalInput({...descriptor,persistence:{state:'local-change'}})!==canonicalInput(expected))return unconfirmed('The description does not match its exact original raw splice and context.');
  const target={start:descriptor.target.start,end:descriptor.target.start+descriptor.inserted.length};
  const capture=captureUndoTarget({workspace,userId:descriptor.actorId,journal,display:{strand:descriptor.display.strand,selection:target}});
  const proof=inspectUndoPrerequisites(capture,workspace,descriptor.actorId);
  if(proof.status!=='ready'||!proof.acknowledgedIds.includes(descriptor.operationId))return unconfirmed(proof.reason||'Original edit acknowledgment requires reconciliation.');
  const anchors=descriptor.mapping?.provenance?.beforeAnchors;
  if(anchors){
   const original=originalBeforeState(base,journal.operations);
   if(operation.expectedSequence!==original.sequence||descriptor.baseline.sequenceRevision!==sequenceRevision(original).id)
    return unconfirmed('Original before-anchor revision requires reconciliation.');
   const derived=captureEditBeforeAnchors({beforeState:original,beforeSequence:operation.expectedSequence,beforeRevision:descriptor.baseline.sequenceRevision,splice:operation.payload,strand:descriptor.display.strand});
   if(canonicalInput(anchors)!==canonicalInput(derived))return unconfirmed('Original before-anchor identities differ from the raw canonical prefix.');
  }
  const persistence={state:'saved',revision:event.revision,...(Number.isFinite(event.time)?{time:event.time}:{})};
  return Object.freeze({...descriptor,persistence:Object.freeze(persistence)});
 }catch{return unconfirmed('Original edit acknowledgment proof is unavailable; reconcile its existing operation.');}
}
