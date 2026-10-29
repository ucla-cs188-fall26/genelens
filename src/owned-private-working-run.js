import {releasablePayloadHandle} from '../shared/releasable-payload-handle.js';
import {readOwnedPrivateWorkingRun,workspaceSourceReservation} from './owned-workspace-publication.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';

const records=new WeakMap(),manifests=new WeakMap(),freeze=Object.freeze;
const unavailable=()=>Object.assign(Error('Exact private working-view run is unavailable.'),{name:'UnpreparableInputError'});
const abort=()=>new DOMException('Private working-view inspection retired.','AbortError');
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){if(signal.aborted){Promise.resolve(value).catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});Promise.resolve(value).then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

/** Separate PRIVATE constructor for the actual owner's committed, native-frozen
 * working view. Never upgrades sourceQualified=false or imports a caller DTO.
 * Original artifact fields stay exact; provenance lives only in this sidecar. */
export async function prepareOwnedPrivateWorkingRun(row,workspace,{scope,isCurrent,signal,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048}={}){
 if(typeof isCurrent!=='function'||typeof schedule!=='function'||!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>2048||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Private working-view owner and bounded scheduler required.');
 const descriptor=readOwnedPrivateWorkingRun(row,workspace,scope);if(!descriptor)throw unavailable();
 const controller=new AbortController();let source,ticket,pin,copy,transferred=false,steps=0;
 const stop=()=>{if(signal?.aborted||source?.retirementSignal.aborted)controller.abort();};signal?.addEventListener('abort',stop);stop();
 const current=()=>{if(controller.signal.aborted)return false;let ready=false;try{ready=source?.isCurrent()===true&&isCurrent()===true&&!controller.signal.aborted&&source.isCurrent();}catch{}if(!ready)controller.abort();return ready&&!controller.signal.aborted;},check=()=>{if(!current())throw abort();};
 try{
  source=await descriptor.acquire({signal:controller.signal});source.retirementSignal.addEventListener('abort',stop);stop();check();
  const cost=workspaceSourceReservation(source.counts);ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:cost.reservation});await wait(ticket.ready,controller.signal);check();
  // This one native clone remains a separately disclosed LOAD04/17 timing gap.
  // Its complete original allocation is admitted before the call.
  copy=structuredClone(source.row);const frames=[{value:copy,keys:Reflect.ownKeys(copy),index:0}];
  while(frames.length){check();if(++steps>=workQuantum){steps=0;await wait(schedule(freeze({phase:'private-working-run-freeze'})),controller.signal);check();}const frame=frames.at(-1);if(frame.index===frame.keys.length){freeze(frame.value);frames.pop();continue;}const value=Object.getOwnPropertyDescriptor(frame.value,frame.keys[frame.index++])?.value;if(value&&typeof value==='object')frames.push({value,keys:Reflect.ownKeys(value),index:0});}
  check();pin=ticket.retainPhysical({token:freeze({}),cost:cost.retained});
  const record={row:copy,scope,workspaceId:workspace.id,field:descriptor.field,counts:source.counts,current,controller,references:1,released:false,drop(){if(--record.references)return;record.released=true;records.delete(record.row);if(record.row.manifest&&typeof record.row.manifest==='object')manifests.delete(record.row.manifest);record.row=null;copy=null;row=null;workspace=null;const held=source;source=null;held.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);pin.release();held.release();}};records.set(copy,record);if(copy.manifest&&typeof copy.manifest==='object')manifests.set(copy.manifest,record);let released=false;
  transferred=true;return freeze({origin:'PRIVATE-WORKING-VIEW',get row(){return released?null:record.row;},retirementSignal:controller.signal,isCurrent:()=>!released&&!record.released&&current(),release(){if(released)return;released=true;record.drop();}});
 }finally{finish(ticket);if(!transferred){copy=null;pin?.release();source?.release();source?.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);}}
}
export function readOwnedPrivateWorkingRunCopy(row,scope){
 const record=row&&typeof row==='object'?records.get(row):null;
 if(!record||record.released||record.scope.ledger!==scope?.ledger||record.scope.actorId!==scope?.actorId||record.scope.sessionToken!==scope?.sessionToken||!record.current())return null;
 return freeze({origin:'PRIVATE-WORKING-VIEW',workspaceId:record.workspaceId,field:record.field,counts:record.counts,async acquire({signal}={}){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Private working-view cancellation signal required.');if(record.released||!record.current())throw abort();record.references++;let ticket,pin;
  try{const cost=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:cost.reservation});await wait(ticket.ready,signal?AbortSignal.any([signal,record.controller.signal]):record.controller.signal);if(record.released||!record.current())throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:cost.retainedCost});return releasablePayloadHandle({row:record.row,manifest:record.row.manifest,result:record.row.result},{origin:'PRIVATE-WORKING-VIEW',counts:record.counts,retirementSignal:record.controller.signal},()=>!record.released&&record.current(),()=>{pin.release();record.drop();});}catch(error){pin?.release();record.drop();throw error;}finally{finish(ticket);}
 }});
}
export function readOwnedPrivateWorkingRunCopyResult(manifest,result,scope){const record=manifest&&typeof manifest==='object'?manifests.get(manifest):null;if(!record||record.row?.result!==result)return null;return readOwnedPrivateWorkingRunCopy(record.row,scope);}
