import {readOwnedCanonicalWorkspaceStateSource} from './owned-workspace-publication.js';
import {readOwnedHistoricalWorkspaceStateSource} from './owned-historical-workspace.js';
import {browsingState} from '../shared/browsing.js';
import {createProjectionWorkScope,projectionWorkControl} from '../shared/projection-work.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {releasablePayloadHandle} from '../shared/releasable-payload-handle.js';
const displays=new WeakMap(),freeze=Object.freeze;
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
/** Exact admitted replay, with original historical head-append lifetime. */
export function prepareOwnedHistoricalRecordedDisplayState(state,workspace,historyIndex,options={}){
 const descriptor=readOwnedHistoricalWorkspaceStateSource(state,workspace,historyIndex,options.scope);state=null;workspace=null;
 return prepare(descriptor,options,true);
}
async function prepare(descriptor,{scope,signal,isCurrent,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={},historical){
 if(typeof isCurrent!=='function'||typeof schedule!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Exact recorded display owner required.');
 if(!descriptor)throw unavailable();
 const origin=descriptor.origin,kind=historical?'historical-display':'canonical-browsing-display',sourceQualified=false,controller=new AbortController();
 let strict=descriptor.isCurrent,headSignal=descriptor.retirementSignal,source=null,state=null,ticket=null,pin=null,transferred=false;
 const stop=()=>controller.abort();signal?.addEventListener('abort',stop,{once:true});headSignal.addEventListener('abort',stop,{once:true});if(signal?.aborted||headSignal.aborted)stop();
 const current=()=>{if(controller.signal.aborted)return false;let ready=false;try{ready=strict()&&source?.isCurrent()===true&&isCurrent()===true&&strict();}catch{}if(!ready)stop();return ready&&!controller.signal.aborted;};
 const check=()=>{if(!current())throw abort();};
 const cleanup=()=>{descriptor=null;state=null;strict=null;isCurrent=null;signal?.removeEventListener('abort',stop);headSignal?.removeEventListener('abort',stop);headSignal=null;const held=source,heldPin=pin;source=null;pin=null;held?.retirementSignal.removeEventListener('abort',stop);heldPin?.release();held?.release();};
 try{
  source=await descriptor.acquire({signal:controller.signal});descriptor=null;source.retirementSignal.addEventListener('abort',stop,{once:true});check();
  const counts=source.counts,K=counts.totalOwnKeys,U=counts.stringUnits,retainedBytes=integer(256*K+8*U+8192),retainedRows=integer(16*K+128);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(retainedBytes+128*K+4096),retainedBytes,rowSlots:integer(retainedRows+8*K+64),keySlots:integer(K+64)}});await wait(ticket.ready,controller.signal);check();
  state=historical?source.state:browsingState(source.workspace.state);check();
  // Preserve all original fields and arrays. Freeze only new projection nodes;
  // native/replay aliases already belong to the physically held source.
  let pending=[state];const control=projectionWorkControl(createProjectionWorkScope({workQuantum,isCurrent:current}));try{while(pending.length){check();const item=pending.pop();if(!item||typeof item!=='object'||Object.isFrozen(item))continue;const marker=control.step('recorded-display-freeze');if(marker)await wait(schedule(marker),controller.signal);for(const key of Object.keys(item)){pending.push(item[key]);const next=control.step('recorded-display-freeze');if(next)await wait(schedule(next),controller.signal);}freeze(item);}}finally{pending=null;}
  check();pin=ticket.retainPhysical({token:freeze({}),cost:{readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0}});
  const workspaceId=historical?source.workspaceId:source.workspace.id,historyIndex=historical?source.historyIndex:null,value=freeze({});
  const bounds=freeze({...counts,bytes:integer(counts.bytes+8192),objects:integer(counts.objects+8),arrays:integer(counts.arrays+8),scalars:integer(counts.scalars+64),stringUnits:integer(counts.stringUnits+1024),totalOwnKeys:integer(counts.totalOwnKeys+128),totalOwnKeyUnits:integer(counts.totalOwnKeyUnits+1024),maxOwnStringKeys:integer(counts.maxOwnStringKeys+64),maxOwnKeyUnits:integer(counts.maxOwnKeyUnits+1024),maxDepth:integer(counts.maxDepth+4)});
  const record={scope,origin,kind,sourceQualified,workspaceId,historyIndex,counts:bounds,controller,current,references:1,rootReleased:false,get state(){return state;},drop(){if(--record.references)return;displays.delete(value);cleanup();}};displays.set(value,record);let released=false;
  const output=freeze({origin,kind,sourceQualified,value,get state(){return released?null:state;},retirementSignal:controller.signal,isCurrent:()=>!released&&current(),release(){if(released)return;released=true;record.rootReleased=true;stop();record.drop();}});transferred=true;return output;
 }finally{descriptor=null;if(!transferred){stop();cleanup();}finish(ticket);}
}
export function readOwnedRecordedDisplayState(value,scope){
 const record=value&&typeof value==='object'?displays.get(value):null;value=null;
 if(!record||record.scope!==scope||record.rootReleased||!record.current())return null;
 const current=()=>!record.rootReleased&&record.current();
 return freeze({origin:record.origin,kind:record.kind,sourceQualified:false,counts:record.counts,retirementSignal:record.controller.signal,isCurrent:current,async acquire({signal}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Recorded display cancellation signal required.');if(signal?.aborted||!current())throw abort();record.references++;let ticket,pin;
  try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,record.controller.signal]):record.controller.signal);if(signal?.aborted||!current())throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});return releasablePayloadHandle({state:record.state},{workspaceId:record.workspaceId,historyIndex:record.historyIndex,counts:record.counts,retirementSignal:record.controller.signal},current,()=>{pin.release();record.drop();});}catch(error){pin?.release();record.drop();throw error;}finally{finish(ticket);}
 }});
}
