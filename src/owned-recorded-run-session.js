import {analysisResultSource} from '../shared/analysis-run.js';
import {readOwnedWorkspaceRun,readOwnedPrivateCurrentRun,readOwnedCurrentNavigationBodySource,workspaceSourceReservation} from './owned-workspace-publication.js';
import {readOwnedRecoveredRunManifest} from './owned-recovered-run-manifest.js';
import {readOwnedHistoricalRun} from './owned-historical-workspace.js';
import {readOwnedPrivateRunManifest,readOwnedPrivateRunAppPurpose} from './owned-private-run-source.js';
import {readOwnedPrivateWorkingRunCopy} from './owned-private-working-run.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';

const freeze=Object.freeze,sessions=new WeakMap();
const abort=()=>new DOMException('Original recorded inspection session retired.','AbortError');
const unavailable=()=>Object.assign(Error('Original native recorded session source is unavailable.'),{name:'UnpreparableInputError'});
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Recorded session accounting exceeds safe integer capacity.'),{name:'ResourceLimitError'});return value;};
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
function sessionHandle(value,base,{current=base.current,retirementSignal=base.retirementSignal,completePublication,releaseWrapper=()=>{},preserveAppSelection=false}){
 const record={value,scope:base.scope,base,current,preserveAppSelection,released:false};sessions.set(value,record);
 return freeze({get value(){return record.released?null:record.value;},retirementSignal,isCurrent:()=>!record.released&&current(),completePublication,release(){if(record.released)return;record.released=true;sessions.delete(record.value);record.value=null;completePublication();releaseWrapper();base.drop();}});
}

export async function prepareOwnedSavedRunSession(row,workspace,options={}){
 const descriptor=readOwnedWorkspaceRun(row,workspace,options.scope);if(!descriptor)throw unavailable();
 return prepareSession(descriptor,{...options,workspaceId:workspace.id,recovered:false});
}
export async function prepareOwnedPrivateCurrentRunSession(row,workspace,options={}){
 if(!readOwnedCurrentNavigationBodySource(workspace,options.scope))throw unavailable();
 const descriptor=readOwnedPrivateCurrentRun(row,workspace,options.scope);if(!descriptor)throw unavailable();
 const workspaceId=workspace.id;row=null;workspace=null;return prepareSession(descriptor,{...options,workspaceId,recovered:false});
}
export async function prepareOwnedPrivateWorkingRunSession(row,options={}){
 const descriptor=readOwnedPrivateWorkingRunCopy(row,options.scope);if(!descriptor)throw unavailable();
 return prepareSession(descriptor,{...options,workspaceId:descriptor.workspaceId,recovered:false});
}
export async function prepareOwnedRecoveredRunSession(manifest,result,options={}){
 const descriptor=readOwnedRecoveredRunManifest(manifest,result,options.scope);if(!descriptor||!descriptor.field)throw unavailable();
 return prepareSession(descriptor,{...options,workspaceId:descriptor.workspaceId,recovered:true});
}
export async function prepareOwnedHistoricalRunSession(row,state,workspace,historyIndex,options={}){
 const descriptor=readOwnedHistoricalRun(row,state,workspace,historyIndex,options.scope);if(!descriptor)throw unavailable();
 return prepareSession(descriptor,{...options,workspaceId:workspace.id,readOnly:options.readOnly??true,recovered:false});
}
export async function prepareOwnedPrivateRunSession(manifest,result,options={}){
 const descriptor=readOwnedPrivateRunManifest(manifest,result,options.scope);if(!descriptor)throw unavailable();
 return prepareSession(descriptor,{...options,workspaceId:descriptor.workspaceId,privateSource:true,recovered:false});
}
export async function prepareOwnedPrivateAppPurposeSession(purpose,options={}){
 const descriptor=readOwnedPrivateRunAppPurpose(purpose,options.scope);if(!descriptor)throw unavailable();
 return prepareSession(descriptor,{...options,workspaceId:descriptor.workspaceId,privateSource:true,recovered:false});
}

// Internal construction only: callers cannot register a DTO as a funded source.
async function prepareSession(descriptor,{scope,owner,workspaceId,isCurrent,signal,readOnly=false,recovered,privateSource=false}){
 if(typeof isCurrent!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original session owner and native signal required.');
 const controller=new AbortController();let source,ticket,pin,value,transferred=false;
 const stop=()=>{if(signal?.aborted||source?.retirementSignal.aborted)controller.abort();};signal?.addEventListener('abort',stop);stop();
 const current=()=>{if(controller.signal.aborted)return false;const ready=source?.isCurrent()===true&&isCurrent()===true&&!controller.signal.aborted&&source.isCurrent();if(!ready)controller.abort();return ready&&!controller.signal.aborted;},check=()=>{if(!current())throw abort();};
 try{
  source=await descriptor.acquire({signal:controller.signal});source.retirementSignal.addEventListener('abort',stop);stop();check();
  const shape=source.counts,original=workspaceSourceReservation(shape);
  // JSON escaping can expand a UTF-16 unit sixfold; pretty input adds indentation
  // at each original key/depth. Whole-session validation and store accounting
  // may stringify those strings again. All grants precede those allocations.
  const units=integer(6*shape.stringUnits+6*shape.totalOwnKeyUnits+64*shape.totalOwnKeys+128*(shape.objects+shape.arrays)+2*(shape.maxDepth+8)*shape.totalOwnKeys+4096),retainedBytes=integer(2*units+4096);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(16*units+6*original.reservation.transientBytes+8192),retainedBytes,rowSlots:integer(4*original.reservation.rowSlots+512),keySlots:integer(4*original.reservation.keySlots+128)}});await wait(ticket.ready,controller.signal);check();
  const detached=recovered||privateSource,row=detached?null:source.row,manifest=source.manifest,input=privateSource?source.resultInput??manifest?.inputs:recovered?manifest.inputs:row.input??manifest?.inputs,kind=privateSource?descriptor.kind:recovered?manifest.module:row.kind,resultInput=detached?input:descriptor.field==='researchRuns'&&readOnly?row.input??manifest?.inputs:manifest?.inputs??row.input;
  value={owner,recordId:detached?manifest?.id??null:row.id??manifest?.id??null,kind,input:JSON.stringify(input,null,recovered&&kind==='ancestry-classifier'?0:2),result:source.result,resultInput:resultInput??input,manifest:manifest??null,...(descriptor.field==='researchRuns'?{readIndex:0}:{source:analysisResultSource(manifest)})};
  JSON.stringify(value);if(value.source)freeze(value.source);freeze(value);check();
  pin=ticket.retainPhysical({token:freeze({}),cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:256,keySlots:0}});
  let publicationFinished=false;
  const completePublication=()=>{if(publicationFinished)return;publicationFinished=true;finish(ticket);};
  const base={value,scope,workspaceId,field:descriptor.field,counts:shape,units,current,retirementSignal:controller.signal,references:1,released:false,drop(){if(--base.references)return;base.released=true;base.value=null;value=null;const held=source;source=null;held.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);pin.release();held.release();}};
  // Keep construction scratch admitted until the ORIGINAL store publication
  // (including its soft-quota stringify/encode) has completed or was abandoned.
  descriptor=null;const output=sessionHandle(value,base,{completePublication});transferred=true;return output;
 }finally{if(!transferred){value=null;pin?.release();finish(ticket);source?.release();source?.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);}}
}

export function isOwnedRecordedRunSession(value,scope){const record=value&&typeof value==='object'?sessions.get(value):null;return !!record&&!record.released&&record.scope===scope&&record.current();}

/** Original research timeline changes presentation only. Share the ONE original
 * input/result/manifest backing; pay for its small wrapper and original store's
 * full stringify/encode scratch before publishing the replacement read index. */
export async function prepareOwnedResearchReadIndex(value,readIndex,{scope,isCurrent,signal}={}){
 const record=value&&typeof value==='object'?sessions.get(value):null;
 if(!isOwnedRecordedRunSession(value,scope)||record.base.field!=='researchRuns')throw unavailable();
 const reads=value.result?.reads;if(!Number.isSafeInteger(readIndex)||readIndex<0||(Array.isArray(reads)&&reads.length?readIndex>=reads.length:readIndex!==0))throw TypeError('Original research read timeline index required.');
 if(typeof isCurrent!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original timeline owner and native signal required.');
 const base=record.base,controller=new AbortController();let ticket,pin,transferred=false,accepted=false;
 const stop=()=>{if(signal?.aborted||base.retirementSignal.aborted)controller.abort();};signal?.addEventListener('abort',stop);base.retirementSignal.addEventListener('abort',stop);stop();
 const current=()=>{if(controller.signal.aborted)return false;const ready=(accepted||!record.released)&&!base.released&&base.current()&&isCurrent()===true&&!controller.signal.aborted;if(!ready)controller.abort();return ready&&!controller.signal.aborted;};
 try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...envelope.reservation,transientBytes:integer(16*base.units+8192)}});await wait(ticket.ready,controller.signal);if(!current())throw abort();const next=freeze({...value,readIndex});pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});base.references++;let completed=false;const completePublication=()=>{if(completed)return;completed=true;finish(ticket);};const output=sessionHandle(next,base,{current,retirementSignal:controller.signal,completePublication,preserveAppSelection:true,releaseWrapper(){pin.release();signal?.removeEventListener('abort',stop);base.retirementSignal.removeEventListener('abort',stop);}});accepted=true;transferred=true;return output;}
 finally{if(!transferred){pin?.release();finish(ticket);signal?.removeEventListener('abort',stop);base.retirementSignal.removeEventListener('abort',stop);}}
}

export function readOwnedRecordedSessionRun(value,scope){
 const record=value&&typeof value==='object'?sessions.get(value):null;if(!isOwnedRecordedRunSession(value,scope))return null;const base=record.base;
 return freeze({counts:base.counts,async acquire({signal}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original session cancellation signal required.');
  if(record.released||base.released||!base.current()||signal?.aborted)throw abort();
  // Capture the already funded immutable source before waiting for new wrapper
  // metadata. Releasing its presentation cannot refund a queued consumer alias.
  base.references++;let ticket,pin,transferred=false;
  try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,base.retirementSignal]):base.retirementSignal);if(record.released||base.released||!base.current()||signal?.aborted)throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});let released=false,readerBase=base,bodies={manifest:base.value.manifest,result:base.value.result,input:base.value.input,resultInput:base.value.resultInput};
   const output=freeze({get manifest(){return released?null:bodies.manifest;},get result(){return released?null:bodies.result;},kind:base.value.kind,workspaceId:base.workspaceId,field:base.field,preserveAppSelection:record.preserveAppSelection,get input(){return released?null:bodies.input;},get resultInput(){return released?null:bodies.resultInput;},counts:base.counts,retirementSignal:base.retirementSignal,isCurrent:()=>!released&&!readerBase.released&&readerBase.current(),release(){if(released)return;released=true;bodies=null;const heldBase=readerBase,heldPin=pin;readerBase=null;pin=null;heldPin.release();heldBase.drop();}});transferred=true;return output;
  }finally{finish(ticket);if(!transferred){pin?.release();base.drop();}}
 }});
}
