import {readOwnedWorkspaceActorControlLedger,readOwnedWorkspaceActorControlSignal,readOwnedNavigationActorPurpose} from './owned-workspace-publication.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
const families=new WeakMap(),freeze=Object.freeze;
const abort=()=>new DOMException('Original Automatic family claim retired.','AbortError');
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
// Admission-request bootstrap is still the existing ledger mechanism. This
// constructor takes NO callbacks, source payloads or caller owner predicates.
export async function prepareOwnedOriginalAutomaticFamily({scope,workspaceId,signal}={}){
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original family cancellation required.');
 let ledger=readOwnedWorkspaceActorControlLedger(scope,workspaceId),sourceSignal=readOwnedWorkspaceActorControlSignal(scope,workspaceId);if(!ledger||!sourceSignal||signal?.aborted||sourceSignal.aborted)throw abort();
 let ticket=null,pin=null,purpose=null,record=null,transferred=false;
 try{
  const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:128});ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});
  await new Promise((resolve,reject)=>{const source=sourceSignal,request=signal;let settled=false;const clean=()=>{source.removeEventListener('abort',stop);request?.removeEventListener('abort',stop);},stop=()=>{if(settled)return;settled=true;clean();reject(abort());};source.addEventListener('abort',stop,{once:true});request?.addEventListener('abort',stop,{once:true});if(source.aborted||request?.aborted)stop();Promise.resolve(ticket.ready).then(value=>{if(settled)return;settled=true;clean();resolve(value);},error=>{if(settled)return;settled=true;clean();reject(error);});});
  if(signal?.aborted||sourceSignal.aborted)throw abort();purpose=readOwnedNavigationActorPurpose(scope,workspaceId);if(!purpose?.isCurrent())throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});
  const controller=new AbortController(),stop=()=>{controller.abort();record?.pending?.cancel();};purpose.retirementSignal.addEventListener('abort',stop,{once:true});
  const current=()=>!!purpose&&!controller.signal.aborted&&purpose.isCurrent();
  let rootHeld=true;const drop=()=>{if(--record.references)return;const oldPurpose=purpose,oldPin=pin;purpose=null;pin=null;oldPurpose.retirementSignal.removeEventListener('abort',stop);oldPurpose.release();record.scope=null;record.pending=null;scope=null;ledger=null;oldPin.release();};
  const value=freeze({origin:'PRIVATE-ORIGINAL-AUTOMATIC-FAMILY',sourceQualified:false,retirementSignal:controller.signal,isCurrent:current,release(){if(!rootHeld)return;rootHeld=false;stop();drop();}});
  record={scope,workspaceId,current,pending:null,references:1,drop,admission:null};families.set(value,record);transferred=true;return value;
 }finally{sourceSignal=null;signal=null;finish(ticket);ticket=null;if(!transferred){purpose?.release();pin?.release();scope=null;ledger=null;}}
}
// Claim metadata is created ONLY under the already-admitted original family.
// A replacement clears exact predecessor callback cells before slot reuse.
export function claimOwnedOriginalAutomaticFamily(value,scope,workspaceId){
 const record=families.get(value);if(!record||record.scope!==scope||record.workspaceId!==workspaceId||!record.current())throw abort();record.pending?.cancel();if(!record.current())throw abort();
 record.references++;let controller=new AbortController(),clear=null,completed=false,held=true,admissionDone=null,resolveAdmission=null;
 const finishAdmission=()=>{if(record.admission!==claim)return;record.admission=null;const resolve=resolveAdmission;resolveAdmission=null;admissionDone=null;resolve?.();};
 const release=()=>{if(!held)return;held=false;finishAdmission();record.drop();};
 const claim={release,get admissionDone(){return admissionDone;},async waitForAdmission(){const prior=record.admission;if(prior)await prior.admissionDone;if(!claim.isCurrent()||record.admission)throw abort();admissionDone=new Promise(resolve=>{resolveAdmission=resolve;});record.admission=claim;},signal:controller.signal,isCurrent:()=>!!controller&&!controller.signal.aborted&&(completed||record.pending===claim&&record.current()),setCleanup(callback){if(typeof callback!=='function'||clear)throw TypeError('Exact family cleanup required.');clear=callback;},cancel(){if(!controller)return;const old=controller,cleanup=clear;controller=null;clear=null;if(record.pending===claim)record.pending=null;cleanup?.();old.abort();},complete(){if(!claim.isCurrent())throw abort();completed=true;if(record.pending===claim)record.pending=null;clear=null;finishAdmission();release();}};
 record.pending=claim;return freeze(claim);
}
