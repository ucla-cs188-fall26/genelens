import {readOwnedCurrentWorkspaceDisplaySource} from './owned-workspace-publication.js';
import {automaticAnalysisSourceManifest,automaticAnalysisStateFrame} from '../shared/automatic-input-state-frame.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {createRecordedRunPurpose} from '../shared/recorded-run-purpose.js';
const frames=new WeakMap(),freeze=Object.freeze;
const abort=()=>new DOMException('Automatic workspace base retired.','AbortError');
const allocationCounts=freeze({objects:2,arrays:0,totalOwnKeys:17,borrowedParentGraph:true});
function finish(ticket){if(!ticket)return;const state=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(state))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
// One authentic input-union LEG. No range/settings/transcript/variant/halo or
// reference-completion source is accepted or inferred from this native body.
export async function prepareOwnedAutomaticWorkspaceBase(workspace,{scope,signal}={}){
 let source=readOwnedCurrentWorkspaceDisplaySource(workspace,scope);workspace=null;
 if(!source||signal!==undefined&&!(signal instanceof AbortSignal))throw abort();
 let held,ticket,pin,purpose,record,projectedState,manifest,base,ledger=scope.ledger,transferred=false,retired=false;
 const controller=new AbortController(),stop=()=>{retired=true;controller.abort();purpose?.retire();};
 const current=()=>{if(retired||controller.signal.aborted||!source?.isCurrent()||!held?.isCurrent()){stop();return false;}return true;};
 const originalSignal=source.retirementSignal;originalSignal?.addEventListener('abort',stop,{once:true});signal?.addEventListener('abort',stop,{once:true});
 try{
  // This genuine source acquisition captures physical backing synchronously
  // before its own wrapper wait. Never read/copy a caller workspace DTO.
  held=await source.acquire({signal:controller.signal});held.retirementSignal.addEventListener('abort',stop,{once:true});if(signal?.aborted||originalSignal?.aborted||!current())throw abort();
  const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:32});ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,controller.signal);if(!current())throw abort();
  projectedState=held.workspace.state;manifest=automaticAnalysisSourceManifest(projectedState);base=automaticAnalysisStateFrame(projectedState,manifest,undefined,undefined);projectedState=null;freeze(manifest);freeze(base);if(!current())throw abort();
  pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});purpose=createRecordedRunPurpose({ownerSignal:controller.signal,isOwnerCurrent:current,isCandidateCurrent:current});record={scope,sourceOrigin:source.origin,base,purpose,ledger,allocationCounts,value:freeze({})};base=null;manifest=null;
  const first=purpose.commit(()=>{record.base=null;record.scope=null;record.ledger=null;const child=held,wrapper=pin;held=null;pin=null;source=null;ledger=null;scope=null;child.retirementSignal.removeEventListener('abort',stop);originalSignal?.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);child.release();wrapper.release();});
  if(!first)throw abort();frames.set(record.value,record);transferred=true;
  return freeze({value:record.value,origin:'AUTOMATIC-WORKSPACE-BASE',sourceQualified:false,allocationCounts,retirementSignal:purpose.signal,isCurrent:()=>first.isCurrent(),get stateBase(){return first.isCurrent()?record.base:null;},release:()=>first.release()});
 }finally{if(!transferred){stop();projectedState=null;manifest=null;base=null;if(record){record.base=null;record.scope=null;record.ledger=null;}held?.retirementSignal.removeEventListener('abort',stop);originalSignal?.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);source=null;ledger=null;scope=null;held?.release();held=null;pin?.release();pin=null;}finish(ticket);}
}
export function readOwnedAutomaticWorkspaceBase(value,scope){
 const record=frames.get(value);value=null;if(!record||record.scope!==scope||!record.purpose.isCurrent())return null;scope=null;
 return freeze({origin:'AUTOMATIC-WORKSPACE-BASE',sourceQualified:false,sourceOrigin:record.sourceOrigin,allocationCounts:record.allocationCounts,retirementSignal:record.purpose.signal,isCurrent:()=>record.purpose.isCurrent(),async acquire({signal}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original cancellation signal required.');let held=record.purpose.retain();if(!held)throw abort();let ticket,pin,transferred=false;
  try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});ticket=record.ledger.request({key:record.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,record.purpose.signal]):record.purpose.signal);if(!held.isCurrent()||signal?.aborted)throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});let live=true;const support=freeze({sourceQualified:false,isCurrent:()=>live&&held.isCurrent(),get stateBase(){return live&&held.isCurrent()?record.base:null;},release(){if(!live)return;live=false;const parent=held,wrapper=pin;held=null;pin=null;parent.release();wrapper.release();}});transferred=true;return support;}finally{if(!transferred){held?.release();pin?.release();}finish(ticket);}
 }});
}
