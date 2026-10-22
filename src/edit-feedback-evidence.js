import {canonicalInput} from '../shared/analysis-run.js';
import {createEditDescriptor,withEditStatus} from '../shared/edit-operation-descriptor.js';
import {replay} from '../shared/model.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
import {undoSource} from '../shared/retained-undo.js';
import {captureUndoTarget,inspectUndoPrerequisites} from './retained-undo-target.js';

// Only actual immutable producer captures carry the otherwise transient local
// mapping revision. This is not ACK authority and adds no retained journal.
const captures=new WeakSet();
export function captureEditFeedback(input){const descriptor=createEditDescriptor(input);captures.add(descriptor);return descriptor;}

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
  const persistence={state:'saved',revision:event.revision,...(Number.isFinite(event.time)?{time:event.time}:{})};
  return Object.freeze({...descriptor,persistence:Object.freeze(persistence)});
 }catch{return unconfirmed('Original edit acknowledgment proof is unavailable; reconcile its existing operation.');}
}
