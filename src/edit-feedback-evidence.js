import {canonicalInput} from '../shared/analysis-run.js';
import {withEditStatus} from '../shared/edit-operation-descriptor.js';
import {captureUndoTarget,inspectUndoPrerequisites} from './retained-undo-target.js';

/** No request is issued here. Reuse the existing retained raw operation evidence
 * and canonical ACK relation proof; a fulfilled promise is not a save receipt. */
export function acknowledgeEditFeedback(descriptor,{workspace,event,journal}={}){
 const unconfirmed=reason=>Object.freeze({...withEditStatus(descriptor,'outcome-unconfirmed'),persistence:Object.freeze({state:'outcome-unconfirmed',reason})});
 try{
  if(workspace?.id!==descriptor.workspaceId||event?.id!==descriptor.operationId||event.userId!==descriptor.actorId||event.type!=='edit'||!Number.isSafeInteger(event.revision))return unconfirmed('The exact original edit acknowledgment is not available.');
  const canonical=workspace.events?.find(item=>item?.id===event.id);
  if(!canonical||canonicalInput(canonical)!==canonicalInput(event))return unconfirmed('Canonical acknowledgment history is incomplete.');
  if(journal?.operations?.at(-1)?.id!==descriptor.operationId)return unconfirmed('Original edit operation evidence requires reconciliation.');
  const target={start:descriptor.target.start,end:descriptor.target.start+descriptor.inserted.length};
  const capture=captureUndoTarget({workspace,userId:descriptor.actorId,journal,display:{strand:descriptor.display.strand,selection:target}});
  const proof=inspectUndoPrerequisites(capture,workspace,descriptor.actorId);
  if(proof.status!=='ready'||!proof.acknowledgedIds.includes(descriptor.operationId))return unconfirmed(proof.reason||'Original edit acknowledgment requires reconciliation.');
  const persistence={state:'saved',revision:event.revision,...(Number.isFinite(event.time)?{time:event.time}:{})};
  return Object.freeze({...descriptor,persistence:Object.freeze(persistence)});
 }catch{return unconfirmed('Original edit acknowledgment proof is unavailable; reconcile its existing operation.');}
}
