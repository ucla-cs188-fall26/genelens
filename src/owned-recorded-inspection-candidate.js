import {isOwnedRecordedRunSession,readOwnedRecordedSessionRun} from './owned-recorded-run-session.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';

const candidates=new WeakMap(),freeze=Object.freeze;
const abort=()=>new DOMException('Recorded inspection candidate retired.','AbortError');
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

// An opaque presentation contract, never a DTO/source registrar. All data must
// already belong to the exact admitted immutable session and its actual scope.
export async function prepareOwnedRecordedInspectionCandidate(value,{scope,signal,isCurrent}={}){
 if(!isOwnedRecordedRunSession(value,scope)||!Object.isFrozen(value)||value.owner===null||typeof value.owner!=='object'||!Object.isFrozen(value.owner)||typeof isCurrent!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Exact admitted session, immutable presentation owner and candidate lifetime required.');
 let descriptor=readOwnedRecordedSessionRun(value,scope);if(!descriptor)throw abort();
 const controller=new AbortController();let source,ticket,pin,transferred=false;
 const stop=()=>controller.abort();signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();
 const current=()=>{if(controller.signal.aborted||source?.isCurrent()!==true)return false;let allowed=false;try{allowed=isCurrent()===true;}catch{}return allowed&&!controller.signal.aborted&&source.isCurrent();};
 try{
  source=await descriptor.acquire({signal:controller.signal});descriptor=null;if(!['analyses','researchRuns'].includes(source.field)||typeof source.workspaceId!=='string'||!source.workspaceId)throw TypeError('Original recorded panel membership required.');source.retirementSignal.addEventListener('abort',stop,{once:true});if(source.retirementSignal.aborted)stop();
  const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:8});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,controller.signal);if(!current())throw abort();
  pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});
  const token=freeze({}),record={value,scope,source,controller,phase:'pending',rootReleased:false,captured:false,panelCaptured:false,references:1,
   current(){const phase=record.phase;if(!['pending','committed'].includes(phase)||controller.signal.aborted)return false;const ready=source?.isCurrent()===true&&(phase==='committed'||!record.rootReleased&&current());if(!ready){controller.abort();return false;}return record.phase===phase&&!controller.signal.aborted&&source?.isCurrent()===true;},
   commit(){if(record.phase!=='pending'||!record.current())return false;record.phase='committed';signal?.removeEventListener('abort',stop);return true;},
   drop(){if(--record.references)return;record.phase='released';candidates.delete(token);record.value=null;value=null;record.source=null;descriptor=null;isCurrent=null;const held=source;source=null;held.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);controller.abort();pin.release();held.release();}};
  candidates.set(token,record);transferred=true;
  return freeze({token,isCurrent:()=>!record.rootReleased&&record.current(),release(){if(record.rootReleased)return;record.rootReleased=true;if(record.phase==='pending')controller.abort();record.drop();}});
 }finally{if(!transferred){value=null;descriptor=null;isCurrent=null;const held=source;source=null;held?.retirementSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);pin?.release();held?.release();}finish(ticket);}
}

// Only the actual application field-store configuration receives this reader.
// Each token funds exactly ONE captured store consumer; cloning cannot mint it.
export function acquireOwnedRecordedInspectionCandidate(token){
 const record=token&&typeof token==='object'?candidates.get(token):null;
 if(!record||record.rootReleased||record.captured||!record.current())return null;
 record.captured=true;record.references++;return capturedLease(record,true);
}
function capturedLease(record,canCommit){
 let held=record;
 return freeze({get value(){return held?.current()?held.value:null;},actorId:record.scope.actorId,workspaceId:record.source.workspaceId,field:record.source.field,preserveAppSelection:record.source.preserveAppSelection===true,
  isCurrent:()=>held?.current()===true,commit(){return !!held&&canCommit&&held.commit();},
  capturePanel(){if(!held||!canCommit||held.phase!=='committed'||held.panelCaptured||!held.current())return null;held.panelCaptured=true;held.references++;return capturedLease(held,false);},
  release(){if(!held)return;const previous=held;held=null;previous.drop();}});
}
