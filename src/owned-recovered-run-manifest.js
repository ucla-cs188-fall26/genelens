import {releasablePayloadHandle} from '../shared/releasable-payload-handle.js';
import {restoreComputationManifest} from '../shared/analysis-run.js';
import {readOwnedComputationRunSource} from './owned-computation-run-source.js';
import {workspaceSourceReservation} from './owned-workspace-publication.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';

const manifests=new WeakMap(),freeze=Object.freeze;
const abort=()=>new DOMException('Original recorded manifest preparation retired.','AbortError');
const unavailable=()=>Object.assign(Error('Original native recovered run ownership is unavailable.'),{name:'UnpreparableInputError'});
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Recorded manifest accounting exceeds safe integer capacity.'),{name:'ResourceLimitError'});return value;};
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

/** Own the ORIGINAL restore function's input/context/output clones, canonical
 * hash scratch and original immutable manifest. Never certify arbitrary DTOs or
 * substitute a live sequence; sourceNull and unknown fields keep original rules. */
export async function prepareOwnedRecoveredRunManifest(snapshot,{scope,isCurrent,signal}={}){
 if(typeof isCurrent!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native recovered manifest owner and cancellation signal required.');
 const descriptor=readOwnedComputationRunSource(snapshot,scope);if(!descriptor)throw unavailable();
 const controller=new AbortController();let source,ticket,pin,manifest,transferred=false;
 const stop=()=>{if(signal?.aborted||source?.retirementSignal.aborted)controller.abort();};signal?.addEventListener('abort',stop);stop();
 const current=()=>{if(controller.signal.aborted)return false;const ready=source?.isCurrent()===true&&isCurrent()===true&&!controller.signal.aborted&&source.isCurrent();if(!ready)controller.abort();return ready&&!controller.signal.aborted;},check=()=>{if(!current())throw abort();};
 try{
  source=await descriptor.acquire({signal:controller.signal});source.retirementSignal.addEventListener('abort',stop);stop();check();
  const original=workspaceSourceReservation(source.counts),retainedBytes=integer(3*original.retained.retainedBytes+8192),rowSlots=integer(3*original.retained.rowSlots+128);
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:integer(6*original.reservation.transientBytes+8192),retainedBytes,rowSlots:integer(rowSlots+3*original.reservation.rowSlots),keySlots:integer(3*original.reservation.keySlots+128)}});await wait(ticket.ready,controller.signal);check();
  // Do not race cancellation against the original digest promise: native digest
  // scratch remains charged until its ACTUAL completion/cleanup is acknowledged.
  manifest=await restoreComputationManifest(source.snapshot);check();
  pin=ticket.retainPhysical({token:freeze({}),cost:{readers:0,transientBytes:0,retainedBytes,rowSlots,keySlots:0}});
  // Original restore adds bounded metadata and clones original input/context and
  // output. These are construction upper bounds, not new native wire metadata.
  const shape=source.counts,counts=freeze({...shape,bytes:integer(4*shape.bytes+8192),objects:integer(4*shape.objects+128),arrays:integer(4*shape.arrays+128),scalars:integer(4*shape.scalars+128),stringUnits:integer(4*shape.stringUnits+4096),totalOwnKeys:integer(4*shape.totalOwnKeys+128),totalOwnKeyUnits:integer(4*shape.totalOwnKeyUnits+4096),maxOwnStringKeys:integer(4*shape.maxOwnStringKeys+128),maxOwnKeyUnits:integer(4*shape.maxOwnKeyUnits+4096),maxDepth:integer(shape.maxDepth+8)});
  const record={manifest,result:source.snapshot.output,workspaceId:source.snapshot.workspaceId,scope,source,counts,current,controller,released:false,references:1,drop(){if(--record.references)return;record.released=true;manifests.delete(record.manifest);record.manifest=null;record.result=null;record.source=null;manifest=null;snapshot=null;const held=source;source=null;held.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);pin.release();held.release();}};manifests.set(manifest,record);
  let rootReleased=false;
  transferred=true;return freeze({get manifest(){return rootReleased?null:record.manifest;},get result(){return rootReleased?null:record.result;},counts,retirementSignal:controller.signal,isCurrent:()=>!rootReleased&&!record.released&&current(),release(){if(rootReleased)return;rootReleased=true;record.drop();}});
 }finally{finish(ticket);if(!transferred){manifest=null;pin?.release();source?.release();source?.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);}}
}

export function readOwnedRecoveredRunManifest(manifest,result,scope){
 const record=manifest&&typeof manifest==='object'?manifests.get(manifest):null;
 if(!record||record.released||record.result!==result||record.scope.ledger!==scope?.ledger||record.scope.actorId!==scope?.actorId||record.scope.sessionToken!==scope?.sessionToken||!record.current())return null;
 return freeze({workspaceId:record.workspaceId,field:record.source.snapshot.action==='research'?'researchRuns':record.source.snapshot.action==='optimization'?'analyses':null,counts:record.counts,isCurrent:()=>!record.released&&record.current(),async acquire({signal}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native manifest cancellation signal required.');if(record.released||!record.current())throw abort();
  // The retained wrapper contains a bounded set of aliases to already owned
  // immutable originals; no clone or manifest regeneration occurs here.
  record.references++;let ticket,pin,transferred=false;
  try{const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,record.controller.signal]):record.controller.signal);if(record.released||!record.current()||signal?.aborted)throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});const output=releasablePayloadHandle({manifest:record.manifest,result:record.result},{counts:record.counts,retirementSignal:record.controller.signal},()=>!record.released&&record.current(),()=>{pin.release();record.drop();});transferred=true;return output;}finally{finish(ticket);if(!transferred){pin?.release();record.drop();}}
 }});
}

