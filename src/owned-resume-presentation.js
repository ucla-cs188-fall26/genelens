import {readOwnedResumeRecovery} from './owned-recorded-display-state.js';
import {readOwnedNavigationActorPurpose} from './owned-workspace-publication.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {releasablePayloadHandle} from '../shared/releasable-payload-handle.js';
const records=new WeakMap(),freeze=Object.freeze;
const abort=()=>new DOMException('Resume presentation retired.','AbortError');
const unavailable=()=>Object.assign(Error('Original admitted resume recovery required.'),{name:'UnpreparableInputError'});
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

// PRIVATE presentation data only. Biological state/DNA is intentionally absent.
// Pending capture requires the exact current typed recovery; accepted immutable
// UI metadata has an independent actor/workspace lifetime across head updates.
export async function prepareOwnedResumePresentation(value,{scope,signal,isCurrent}={}){
 if(typeof isCurrent!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original resume interaction owner required.');
 let descriptor=readOwnedResumeRecovery(value,scope);value=null;if(!descriptor)throw unavailable();
 const controller=new AbortController(),stop=()=>controller.abort();let source=null,owner=null,ticket=null,pin=null,pending=true,transferred=false,sourceSignal=descriptor.retirementSignal;
 signal?.addEventListener('abort',stop,{once:true});sourceSignal.addEventListener('abort',stop,{once:true});if(signal?.aborted||sourceSignal.aborted)stop();
 const current=()=>{if(controller.signal.aborted)return false;let ready=false;try{ready=owner?.isCurrent()===true&&(!pending||source?.isCurrent()===true&&isCurrent?.()===true)&&owner.isCurrent();}catch{}if(!ready)stop();return ready&&!controller.signal.aborted;};
 const cleanup=()=>{isCurrent=null;descriptor=null;signal?.removeEventListener('abort',stop);sourceSignal?.removeEventListener('abort',stop);sourceSignal=null;const held=source,heldOwner=owner,heldPin=pin;source=null;owner=null;pin=null;heldOwner?.retirementSignal.removeEventListener('abort',stop);heldPin?.release();held?.release();heldOwner?.release();};
 try{
  // Exact source ref is captured synchronously before either wrapper/control
  // grant may wait. Only fixed request scaffolding precedes those grants.
  const sourcePending=descriptor.acquire({signal:controller.signal});descriptor=null;const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:8});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});
  const results=await Promise.allSettled([sourcePending.catch(error=>{stop();throw error;}),wait(ticket.ready,controller.signal).catch(error=>{stop();throw error;})]);if(results[0].status==='fulfilled')source=results[0].value;const failed=results.find(result=>result.status==='rejected');if(failed)throw failed.reason;
  if(controller.signal.aborted||!source.isCurrent()||isCurrent()!==true)throw abort();owner=readOwnedNavigationActorPurpose(scope,source.workspaceId);if(!owner)throw unavailable();owner.retirementSignal.addEventListener('abort',stop,{once:true});if(!current())throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});
  const token=freeze({}),record={scope,workspaceId:source.workspaceId,counts:source.counts,controller,current,references:1,rootReleased:false,get pending(){return pending;},get source(){return source;},drop(){if(--record.references)return;records.delete(token);cleanup();}};records.set(token,record);let released=false;
  const output=freeze({value:token,scope,sourceQualified:false,origin:'PRIVATE-RESUME-PRESENTATION',isPrepared:()=>!released&&pending&&current(),isCurrent:()=>!released&&!pending&&current(),retirementSignal:controller.signal,commit(){if(released||!pending||!current())return false;pending=false;isCurrent=null;signal?.removeEventListener('abort',stop);sourceSignal?.removeEventListener('abort',stop);sourceSignal=null;return current();},completePublication(){if(released||pending||!current())return false;released=true;record.drop();return true;},release(){if(released)return;released=true;record.rootReleased=true;stop();record.drop();}});transferred=true;return output;
 }finally{descriptor=null;if(!transferred){stop();cleanup();}finish(ticket);}
}
export function readOwnedResumePresentation(value,scope){
 const record=value&&typeof value==='object'?records.get(value):null;value=null;if(!record||record.scope!==scope||record.rootReleased||!record.current())return null;
 return freeze({workspaceId:record.workspaceId,counts:record.counts,sourceQualified:false,retirementSignal:record.controller.signal,isCurrent:()=>!record.pending&&record.current(),isPrepared:()=>record.pending&&record.current(),async acquire({signal}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Resume consumer cancellation required.');if(signal?.aborted||!record.current())throw abort();record.references++;let ticket,pin;
  try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:8});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,record.controller.signal]):record.controller.signal);if(!record.current()||signal?.aborted)throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});let held=record.source,payload={saved:held.saved,resumePolicy:held.resumePolicy,recovered:held.recovered};const metadata={workspaceId:record.workspaceId,readStatus:held.readStatus,restoredBrowse:held.restoredBrowse,counts:record.counts,sourceQualified:false,retirementSignal:record.controller.signal,isPrepared:()=>childLive&&record.pending&&record.current()};let childLive=true;held=null;const output=releasablePayloadHandle(payload,metadata,()=>!record.pending&&record.current(),()=>{childLive=false;pin.release();record.drop();});payload=null;return output;}catch(error){pin?.release();record.drop();throw error;}finally{finish(ticket);}
 }});
}
