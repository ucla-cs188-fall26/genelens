import {restoreComputationManifest} from '../shared/analysis-run.js';
import {readOwnedComputationRunSource} from './owned-computation-run-source.js';
import {workspaceSourceReservation} from './owned-workspace-publication.js';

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
  pin=ticket.retain({token:freeze({}),cost:{readers:0,transientBytes:0,retainedBytes,rowSlots,keySlots:0}});
  const record={manifest,result:source.snapshot.output,scope,source,current,released:false};manifests.set(manifest,record);
  const release=()=>{if(record.released)return;record.released=true;manifests.delete(record.manifest);record.manifest=null;manifest=null;pin.release();source.release();source.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);};
  transferred=true;return freeze({get manifest(){return record.released?null:record.manifest;},result:record.result,counts:source.counts,retirementSignal:controller.signal,isCurrent:()=>!record.released&&current(),release});
 }finally{finish(ticket);if(!transferred){manifest=null;pin?.release();source?.release();source?.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);}}
}

export function readOwnedRecoveredRunManifest(manifest,result,scope){
 const record=manifest&&typeof manifest==='object'?manifests.get(manifest):null;
 if(!record||record.released||record.result!==result||record.scope.ledger!==scope?.ledger||record.scope.actorId!==scope?.actorId||record.scope.sessionToken!==scope?.sessionToken||!record.current())return null;
 return freeze({counts:record.source.counts,isCurrent:()=>!record.released&&record.current()});
}
