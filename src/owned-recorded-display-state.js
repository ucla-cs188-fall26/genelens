import {estimateTranscriptEnumeration} from './owned-transcript-catalogue-preparation.js';
import {readOwnedCanonicalWorkspaceStateSource,readOwnedCurrentWorkspaceDisplaySource,readOwnedCurrentNavigationBodySource,workspaceSourceReservation} from './owned-workspace-publication.js';
import {readOwnedHistoricalWorkspaceStateSource} from './owned-historical-workspace.js';
import {browsingState} from '../shared/browsing.js';
import {createProjectionWorkScope,projectionWorkControl} from '../shared/projection-work.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {releasablePayloadHandle} from '../shared/releasable-payload-handle.js';
import {resumePresentationPolicy,recoverResumeTarget} from '../shared/session-resume.js';
import {readOwnedNavigationDisplayIntent,readOwnedNavigationLocation,readOwnedNavigationDisplayLocation,hasOwnedNavigationDisplayOrigin} from './owned-navigation-display-intent.js';
const displays=new WeakMap(),displayOrigins=new WeakMap(),freeze=Object.freeze;
// This recognizes only an actual constructor's opaque token, including after
// body cleanup. It cannot read, acquire, count or renew the retired source.
export function hasOwnedRecordedDisplayOrigin(value,scope){return !!scope&&(displayOrigins.get(value)===scope||hasOwnedNavigationDisplayOrigin(value,scope));}
const abort=()=>new DOMException('Recorded display state retired.','AbortError');
const unavailable=()=>Object.assign(Error('Original typed recorded display state required.'),{name:'UnpreparableInputError'});
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Recorded display accounting exceeds capacity.'),{name:'ResourceLimitError'});return value;};
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

/** Persisted canonical browse metadata only. Local navigation/preview/resume
 * inputs need their original typed intent producers; no caller-state registrar. */
export function prepareOwnedCanonicalRecordedDisplayState(workspace,options={}){
 const descriptor=readOwnedCanonicalWorkspaceStateSource(workspace,options.scope);workspace=null;
 return prepare(descriptor,options,false);
}
/** Current exact body plus an independently owned original normalized location.
 * The location carries intent, while all other fields come from the actual
 * current body; a captured old preview is never substituted for an ACK head. */
export function prepareOwnedCurrentNavigationDisplayState(workspace,location,options={}){
 const descriptor=readOwnedCurrentWorkspaceDisplaySource(workspace,options.scope),locationDescriptor=readOwnedNavigationLocation(location,options.scope);workspace=null;location=null;
 if(!locationDescriptor)return Promise.reject(unavailable());
 return prepare(descriptor,options,false,locationDescriptor,locationDescriptor.value);
}
/** Current owned body after its canonical generation retired; PRIVATE only. */
export function prepareOwnedPrivateCurrentRecordedDisplayState(workspace,options={}){
 const source=readOwnedCurrentNavigationBodySource(workspace,options.scope);workspace=null;
 if(!source||typeof source.isCurrent!=='function')return Promise.reject(unavailable());
 const descriptor={origin:'PRIVATE-CURRENT-BROWSING-STATE',sourceQualified:false,counts:source.counts,isCurrent:source.isCurrent,retirementSignal:options.signal??new AbortController().signal,acquire:source.acquire};
 return prepare(descriptor,options,false);
}
/** Exact admitted replay, with original historical head-append lifetime. */
export function prepareOwnedHistoricalRecordedDisplayState(state,workspace,historyIndex,options={}){
 const descriptor=readOwnedHistoricalWorkspaceStateSource(state,workspace,historyIndex,options.scope);state=null;workspace=null;
 return prepare(descriptor,options,true);
}
/** Native localStorage acquisition at the ORIGINAL actor/workspace key. The
 * returned text is untrusted presentation data, never a biological certificate.
 * getItem itself is indivisible native source acquisition; parse/policy/output
 * allocations are funded from its exact length before they execute. */
export function prepareOwnedResumeRecordedDisplayState(workspace,options={}){
 const descriptor=readOwnedCanonicalWorkspaceStateSource(workspace,options.scope);workspace=null;
 return prepare(descriptor,options,'resume');
}
/** The ORIGINAL full recovery algorithm, including its replay/clone outputs.
 * This prepares data only; actual React consumers need their own held ACK. */
export function prepareOwnedResumeRecovery(workspace,options={}){
 const descriptor=readOwnedCanonicalWorkspaceStateSource(workspace,options.scope);workspace=null;
 return prepare(descriptor,options,'resume-recovery');
}
async function prepare(descriptor,{scope,signal,isCurrent,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={},historical,locationDescriptor=null,locationValue=null){
 if(typeof isCurrent!=='function'||typeof schedule!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Exact recorded display owner required.');
 if(!descriptor)throw unavailable();
 const recovery=historical==='resume-recovery',resume=historical==='resume'||recovery,isHistory=historical===true,parentOrigin=descriptor.origin,origin=resume?'RESUME-PRESENTATION':parentOrigin,kind=recovery?'resume-recovery':resume?'resume-browsing-display':isHistory?'historical-display':'canonical-browsing-display',sourceQualified=false,controller=new AbortController();
 let strict=descriptor.isCurrent,headSignal=descriptor.retirementSignal,source=null,locationSource=null,state=null,ticket=null,censusTicket=null,pin=null,transferred=false,rawText=null,saved=null,resumePolicy=null,recovered=null,readStatus=null,restoredBrowse=false;
 const stop=()=>controller.abort();signal?.addEventListener('abort',stop,{once:true});headSignal?.addEventListener('abort',stop,{once:true});if(signal?.aborted||headSignal?.aborted)stop();
 const current=()=>{if(controller.signal.aborted)return false;let ready=false;try{ready=strict()&&source?.isCurrent()===true&&(!locationDescriptor||locationSource?.isCurrent()===true)&&isCurrent()===true&&strict();}catch{}if(!ready)stop();return ready&&!controller.signal.aborted;};
 const check=()=>{if(!current())throw abort();};
 const cleanup=()=>{descriptor=null;state=null;rawText=null;saved=null;resumePolicy=null;recovered=null;strict=null;isCurrent=null;signal?.removeEventListener('abort',stop);headSignal?.removeEventListener('abort',stop);headSignal=null;const held=source,heldLocation=locationSource,heldPin=pin;source=null;locationSource=null;locationDescriptor=null;pin=null;heldLocation?.release();held?.retirementSignal.removeEventListener('abort',stop);heldPin?.release();held?.release();};
 try{
  const bodyPending=descriptor.acquire({signal:controller.signal}).catch(error=>{stop();throw error;}),locationPending=locationDescriptor?.acquire({signal:controller.signal}).catch(error=>{stop();throw error;});
  const acquired=await Promise.allSettled([bodyPending,locationPending]);source=acquired[0].status==='fulfilled'?acquired[0].value:null;locationSource=acquired[1].status==='fulfilled'?acquired[1].value:null;
  const failed=acquired.find(item=>item.status==='rejected');if(failed)throw failed.reason;descriptor=null;source.retirementSignal.addEventListener('abort',stop,{once:true});check();
  if(resume){try{const storage=globalThis.localStorage;rawText=storage.getItem(`biolens:resume:${scope.actorId}:${source.workspace.id}`);if(rawText!==null&&typeof rawText!=='string')throw TypeError('Native storage text required.');readStatus=rawText===null?'missing':'captured';}catch{rawText=null;readStatus='unavailable';}check();}
  const counts=locationSource?freeze(Object.fromEntries(Object.entries(source.counts).map(([key,value])=>[key,key.startsWith('max')?Math.max(value,locationSource.counts[key]||0):integer(value+(locationSource.counts[key]||0))]))):source.counts,K=counts.totalOwnKeys,U=counts.stringUnits,N=rawText?.length??0,original=recovery?workspaceSourceReservation(counts):null;
  let scratchKeys=K,retainedBytes=integer(256*K+8*U+256*N+8192+8*(original?.retained.retainedBytes??0)),retainedRows=integer(16*K+32*N+128+8*(original?.retained.rowSlots??0));
  if(!resume&&!isHistory){
   // Canonical/private browsing projects shallow headers and (only for a
   // foreign reference) annotation references, not the entire source history.
   censusTicket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:estimateTranscriptEnumeration({maxOwnStringKeys:integer(counts.maxOwnStringKeys+128),maxOwnKeyUnits:integer(counts.maxOwnKeyUnits+2048),maxOwnSymbols:0})});await wait(censusTicket.ready,controller.signal);check();
   let keys=Reflect.ownKeys(source.workspace.state),keyUnits=0;const censusControl=projectionWorkControl(createProjectionWorkScope({workQuantum,isCurrent:current}));
   try{for(const key of keys){keyUnits=integer(keyUnits+(typeof key==='string'?key.length:0));const marker=censusControl.step('recorded-display-header-census');if(marker)await wait(schedule(marker),controller.signal);}const annotations=Array.isArray(source.workspace.state.annotations)?source.workspace.state.annotations.length:0;scratchKeys=integer((locationSource?2:1)*keys.length+2*annotations+128);retainedBytes=integer(256*scratchKeys+8*(locationSource?2:1)*keyUnits+8192);retainedRows=integer(4*scratchKeys+128);}finally{keys=null;}
   finish(censusTicket);censusTicket=null;check();
  }
  // Original replay can hold old/new state plus recovery snapshots, annotation
  // clones and output wrappers. Hold full native construction backing for those
  // copies in addition to the complete raw local JSON bound, before any clone.
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(retainedBytes+128*scratchKeys+512*N+4096+12*(original?.reservation.transientBytes??0)),retainedBytes,rowSlots:integer(retainedRows+(!resume&&!isHistory?4:8)*scratchKeys+32*N+64+8*(original?.reservation.rowSlots??0)),keySlots:integer(scratchKeys+N+64+8*(original?.reservation.keySlots??0))}});await wait(ticket.ready,controller.signal);check();
  if(resume){if(rawText!==null){try{saved=JSON.parse(rawText)??null;readStatus='ready';}catch{saved=null;readStatus='invalid';}}resumePolicy=saved?resumePresentationPolicy(saved,source.workspace,scope.actorId):null;check();if(recovery&&saved){recovered=recoverResumeTarget(saved,source.workspace);check();}restoredBrowse=!!(resumePolicy?.browse&&'browseLocation' in saved);state=browsingState(restoredBrowse?{...source.workspace.state,browseLocation:saved.browseLocation}:source.workspace.state);}
  else state=isHistory?source.state:browsingState(locationSource?{...source.workspace.state,browseLocation:locationSource.location}:source.workspace.state);check();
  // Preserve all original fields and arrays. Freeze only new projection nodes;
  // native/replay aliases already belong to the physically held source.
  let pending=[state,saved,resumePolicy,recovered];const control=projectionWorkControl(createProjectionWorkScope({workQuantum,isCurrent:current}));try{while(pending.length){check();const item=pending.pop();if(!item||typeof item!=='object'||Object.isFrozen(item))continue;const marker=control.step('recorded-display-freeze');if(marker)await wait(schedule(marker),controller.signal);for(const key of Object.keys(item)){pending.push(item[key]);const next=control.step('recorded-display-freeze');if(next)await wait(schedule(next),controller.signal);}freeze(item);}}finally{pending=null;}
  check();pin=ticket.retainPhysical({token:freeze({}),cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});
  const workspaceId=isHistory?source.workspaceId:source.workspace.id,historyIndex=isHistory?source.historyIndex:null,value=freeze({});
  const copies=recovery?8:1,rawCopies=recovery?8:2,bounds=freeze({...counts,bytes:integer(copies*counts.bytes+8*N+8192),objects:integer(copies*counts.objects+N+8),arrays:integer(copies*counts.arrays+N+8),scalars:integer(copies*counts.scalars+N+64),stringUnits:integer(copies*counts.stringUnits+rawCopies*N+1024),totalOwnKeys:integer(copies*counts.totalOwnKeys+rawCopies*N+128),totalOwnKeyUnits:integer(copies*counts.totalOwnKeyUnits+rawCopies*N+1024),maxOwnStringKeys:integer(counts.maxOwnStringKeys+N+64),maxOwnKeyUnits:integer(counts.maxOwnKeyUnits+2*N+1024),maxDepth:integer(counts.maxDepth+N+(recovery?8:4))});
  const record={scope,origin,kind,sourceQualified,workspaceId,historyIndex,locationValue,counts:bounds,controller,current,references:1,rootReleased:false,recovery,get state(){return state;},get saved(){return saved;},get rawText(){return rawText;},get resumePolicy(){return resumePolicy;},get recovered(){return recovered;},readStatus,restoredBrowse,drop(){if(--record.references)return;displays.delete(value);cleanup();}};displays.set(value,record);displayOrigins.set(value,scope);let released=false;
  const output=freeze({origin,parentOrigin,kind,sourceQualified,value,get state(){return released?null:state;},get saved(){return released?null:saved;},get rawText(){return released?null:rawText;},get resumePolicy(){return released?null:resumePolicy;},get recovered(){return released?null:recovered;},readStatus,restoredBrowse,retirementSignal:controller.signal,isCurrent:()=>!released&&current(),completePublication(){if(released||!current())return false;released=true;record.drop();return true;},release(){if(released)return;released=true;record.rootReleased=true;stop();record.drop();}});transferred=true;return output;
 }finally{descriptor=null;if(!transferred){stop();cleanup();}finish(censusTicket);finish(ticket);}
}
export function readOwnedResumeRecovery(value,scope){
 const record=value&&typeof value==='object'?displays.get(value):null;value=null;if(!record||!record.recovery||record.scope!==scope||record.rootReleased||!record.current())return null;
 const current=()=>!record.rootReleased&&record.current();
 return freeze({kind:record.kind,origin:record.origin,sourceQualified:false,counts:record.counts,retirementSignal:record.controller.signal,isCurrent:current,async acquire({signal}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Resume consumer cancellation signal required.');if(signal?.aborted||!current())throw abort();record.references++;let ticket,pin;
  try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:8});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,record.controller.signal]):record.controller.signal);if(signal?.aborted||!current())throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});return releasablePayloadHandle({state:record.state,saved:record.saved,rawText:record.rawText,resumePolicy:record.resumePolicy,recovered:record.recovered},{workspaceId:record.workspaceId,counts:record.counts,readStatus:record.readStatus,restoredBrowse:record.restoredBrowse,retirementSignal:record.controller.signal},current,()=>{pin.release();record.drop();});}catch(error){pin?.release();record.drop();throw error;}finally{finish(ticket);}
 }});
}
export function readOwnedRecordedDisplayState(value,scope){
 const record=value&&typeof value==='object'?displays.get(value):null;if(!record)return readOwnedNavigationDisplayIntent(value,scope);value=null;
 if(!record||record.scope!==scope||record.rootReleased||!record.current())return null;
 const current=()=>!record.rootReleased&&record.current();
 return freeze({origin:record.origin,kind:record.kind,sourceQualified:false,counts:record.counts,retirementSignal:record.controller.signal,isCurrent:current,async acquire({signal}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Recorded display cancellation signal required.');if(signal?.aborted||!current())throw abort();record.references++;let ticket,pin;
  try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,record.controller.signal]):record.controller.signal);if(signal?.aborted||!current())throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});return releasablePayloadHandle({state:record.state},{workspaceId:record.workspaceId,historyIndex:record.historyIndex,counts:record.counts,retirementSignal:record.controller.signal},current,()=>{pin.release();record.drop();});}catch(error){pin?.release();record.drop();throw error;}finally{finish(ticket);}
 }});
}

export function readOwnedRecordedDisplayLocation(value,scope){
 const record=value&&typeof value==='object'?displays.get(value):null;if(!record)return readOwnedNavigationDisplayLocation(value,scope);value=null;if(record.scope!==scope||record.rootReleased||!record.current()||!record.locationValue)return null;
 const descriptor=readOwnedNavigationLocation(record.locationValue,scope);return descriptor?freeze({value:record.locationValue,descriptor}):null;
}
