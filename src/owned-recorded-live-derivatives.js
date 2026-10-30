import {readOwnedRecordedDisplayState} from './owned-recorded-display-state.js';
import {readOwnedRecordedSessionRun} from './owned-recorded-run-session.js';
import {readOwnedCanonicalWorkspaceStateSource} from './owned-workspace-publication.js';
import {refineRunConstructionCounts} from './run-construction-bounds.js';
import {resultLayersWork,RESULT_ADAPTERS} from '../shared/result-layers.js';
import {prepareSequenceProposal} from '../shared/sequence-proposal.js';
import {createProjectionWorkScope,projectionWorkControl} from '../shared/projection-work.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';

const freeze=Object.freeze,displayDerivatives=new WeakMap();
// Borrow only while the original producer/actual consumer still owns its hold.
// This lookup neither registers DTOs nor creates a new presentation lease.
export function readOwnedRecordedDisplayDerivative(handle,session,display,scope){
 const record=displayDerivatives.get(handle);if(!record||!display||record.session!==session||record.display!==display||record.scope!==scope)return null;
 try{return record.current()&&displayDerivatives.get(handle)===record?handle:null;}catch{return null;}
}
// A real consumer acquires its own admitted metadata hold on the producer's
// shared immutable backing. The borrowed lookup above is not such a hold.
export async function retainOwnedRecordedDisplayDerivative(handle,session,display,{scope,signal}={}){
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original derivative consumer cancellation required.');
 if(!readOwnedRecordedDisplayDerivative(handle,session,display,scope))throw unavailable();
 const record=displayDerivatives.get(handle),preparing=record.retain({signal});handle=null;session=null;display=null;return preparing;
}
const abort=()=>new DOMException('Canonical recorded derivative owner retired.','AbortError');
const unavailable=()=>Object.assign(Error('Exact recorded session and canonical workspace required.'),{name:'UnpreparableInputError'});
const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Canonical derivative accounting exceeds capacity.'),{name:'ResourceLimitError'});return value;};
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
// Original adapters emit at most three wrappers per selected occurrence. Census
// includes every nested array slot, including duplicate selections. ID text is
// repeated per wrapper, so it must be multiplied rather than counted once.
function budget(record,state,manifest,result){
 const K=integer(record.totalOwnKeys+state.totalOwnKeys),U=integer(record.stringUnits+state.stringUnits),C=integer(record.objects+record.arrays+state.objects+state.arrays);
 const module=typeof manifest?.module==='string'?manifest.module:null,adapter=module?RESULT_ADAPTERS[module]:null,length=value=>Array.isArray(value)?value.length:0;
 // Legacy JSON array module names can coerce in the original adapter lookup.
 // Do not normalize/change those outputs or assume they emit no wrappers.
 let features=module===null?integer(3*record.totalOwnKeys):0;
 if(module==='motif')features=length(result?.hits);
 else if(module==='primer'||module==='multiplex-pcr')features=integer(3*length(result?.selected));
 else if(adapter==='oriented-guide-sites')features=integer(2*length(result?.selected));
 else if(adapter==='declared-source-anchors')features=module==='rare'?length(manifest?.inputs?.cases):module==='tissue'?length(manifest?.inputs?.patient?.candidate_genes):module==='regulatory'?length(result?.interventions):length(result?.selected);
 const idUnits=typeof manifest?.id==='string'?manifest.id.length:integer(record.stringUnits+32*record.totalOwnKeys+128);
 const retainedBytes=integer(2048*K+64*U+8*features*idUnits+32768),retainedRows=integer(96*K+16*C+1024);
 return {retainedBytes,retainedRows,reservation:{readers:0,transientBytes:integer(retainedBytes+64*U+512*K+16384),retainedBytes,rowSlots:integer(retainedRows+32*K+256),keySlots:integer(32*K+256)}};
}
/** Canonical state producer only; no browsing/history projection or UI
 * activation. The caller releases after its actual consumer cleanup ACK. */
export function prepareOwnedRecordedLiveDerivatives(value,workspace,options={}){return prepare(value,workspace,options,readOwnedCanonicalWorkspaceStateSource);}
// The opaque display purpose comes only from original typed replay/canonical
// projection constructors. It cannot promote projected reference or history DNA.
export function prepareOwnedRecordedDisplayDerivatives(value,display,options={}){return prepare(value,display,options,readOwnedRecordedDisplayState);}
async function prepare(value,workspace,{scope,signal,isCurrent,schedule=()=>new Promise(resolve=>setTimeout(resolve,0)),workQuantum=2048,browsing=false}={},readStateSource){
 if(typeof isCurrent!=='function'||typeof schedule!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Canonical derivative owner required.');
 if(browsing!==false)throw unavailable();
 let selectedSession=value,selectedDisplay=readStateSource===readOwnedRecordedDisplayState?workspace:null,publishedOutput=null;
 let recorded=readOwnedRecordedSessionRun(value,scope),canonical=readStateSource(workspace,scope);value=null;workspace=null;
 if(!recorded||!canonical){selectedSession=null;selectedDisplay=null;recorded=null;canonical=null;throw unavailable();}
 const origin=canonical.origin,sourceQualified=canonical.sourceQualified,controller=new AbortController();
 let source=null,live=null,ticket=null,pin=null,layers=null,proposal=null,work=null,strict=canonical.isCurrent,headSignal=canonical.retirementSignal,transferred=false,references=1,rootReleased=false;
 const stop=()=>controller.abort();signal?.addEventListener('abort',stop,{once:true});headSignal.addEventListener('abort',stop,{once:true});if(signal?.aborted||headSignal.aborted)stop();
 const current=()=>{if(controller.signal.aborted)return false;let ready=false;try{ready=strict()&&source?.isCurrent()===true&&live?.isCurrent()===true&&isCurrent()===true&&strict();}catch{}if(!ready)stop();return ready&&!controller.signal.aborted;};
 const check=()=>{if(!current())throw abort();};
 const cleanup=()=>{if(publishedOutput){const record=displayDerivatives.get(publishedOutput);if(record){record.session=null;record.display=null;record.scope=null;record.current=null;record.retain=null;}displayDerivatives.delete(publishedOutput);publishedOutput=null;}selectedSession=null;selectedDisplay=null;work?.return();work=null;layers=null;proposal=null;recorded=null;canonical=null;strict=null;isCurrent=null;signal?.removeEventListener('abort',stop);headSignal?.removeEventListener('abort',stop);headSignal=null;const heldSource=source,heldLive=live,heldPin=pin;source=null;live=null;pin=null;heldSource?.retirementSignal.removeEventListener('abort',stop);heldLive?.retirementSignal.removeEventListener('abort',stop);heldPin?.release();heldSource?.release();heldLive?.release();};
 const drop=()=>{if(--references===0)cleanup();};
 async function retain({signal:consumerSignal}={}){
  if(rootReleased||!current()||consumerSignal?.aborted)throw abort();
  // Capture the actual existing backing before its wrapper grant can wait.
  references++;let wrapperTicket=null,wrapperPin=null,accepted=false;
  try{
   const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:8});wrapperTicket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});
   await wait(wrapperTicket.ready,consumerSignal?AbortSignal.any([consumerSignal,controller.signal]):controller.signal);
   if(rootReleased||!current()||consumerSignal?.aborted)throw abort();wrapperPin=wrapperTicket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});let held=true;
   const lease=freeze({get layers(){return held?layers:null;},get proposal(){return held?proposal:null;},retirementSignal:controller.signal,isCurrent:()=>held&&current(),release(){if(!held)return;held=false;const ownPin=wrapperPin;wrapperPin=null;ownPin.release();drop();}});accepted=true;return lease;
  }finally{finish(wrapperTicket);if(!accepted){wrapperPin?.release();drop();}}
 }
 try{
  // Both async acquire functions capture physical backing synchronously before
  // their first wrapper grant wait. Settle both before failure cleanup.
  const captures=[recorded.acquire({signal:controller.signal}),canonical.acquire({signal:controller.signal})].map(promise=>Promise.resolve(promise).catch(error=>{stop();throw error;}));
  recorded=null;canonical=null;const settled=await Promise.allSettled(captures);source=settled[0].status==='fulfilled'?settled[0].value:null;live=settled[1].status==='fulfilled'?settled[1].value:null;
  const failed=settled.find(item=>item.status==='rejected');if(failed)throw failed.reason;
  source.retirementSignal.addEventListener('abort',stop,{once:true});live.retirementSignal.addEventListener('abort',stop,{once:true});check();
  if(source.workspaceId!==(live.workspaceId??live.workspace?.id))throw unavailable();
  const stateCounts=await refineRunConstructionCounts((live.state??live.workspace?.state),live.counts,{ledger:scope.ledger,signal:controller.signal,isCurrent:current,schedule,workQuantum});check();
  const cost=budget(source.counts,stateCounts,source.manifest,source.result);ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:cost.reservation});await wait(ticket.ready,controller.signal);check();
  work=resultLayersWork({manifest:source.manifest,result:source.result},(live.state??live.workspace?.state),createProjectionWorkScope({workQuantum,isCurrent:current}));
  for(;;){check();const next=work.next();if(next.done){layers=next.value;work=null;break;}await wait(schedule(next.value),controller.signal);}
  check();proposal=prepareSequenceProposal(source.manifest,source.result,(live.state??live.workspace?.state));check();
  // Only new derivative wrappers are frozen. Immutable source aliases already
  // belong to the held parents and are never copied or recursively re-frozen.
  let pending=[layers,proposal];const freezeControl=projectionWorkControl(createProjectionWorkScope({workQuantum,isCurrent:current}));try{while(pending.length){check();const item=pending.pop();if(!item||typeof item!=='object'||Object.isFrozen(item))continue;const objectMarker=freezeControl.step('canonical-derivative-freeze');if(objectMarker)await wait(schedule(objectMarker),controller.signal);for(const key of Object.keys(item)){pending.push(item[key]);const marker=freezeControl.step('canonical-derivative-freeze');if(marker)await wait(schedule(marker),controller.signal);}freeze(item);}}finally{pending=null;}
  check();pin=ticket.retainPhysical({token:freeze({}),cost:{readers:0,transientBytes:0,retainedBytes:cost.retainedBytes,rowSlots:cost.retainedRows,keySlots:0}});
  const output=freeze({origin,sourceQualified,get layers(){return rootReleased?null:layers;},get proposal(){return rootReleased?null:proposal;},retirementSignal:controller.signal,isCurrent:()=>!rootReleased&&current(),release(){if(rootReleased)return;rootReleased=true;stop();drop();}});if(selectedDisplay){displayDerivatives.set(output,{session:selectedSession,display:selectedDisplay,scope,current,retain});publishedOutput=output;}transferred=true;return output;
 }finally{recorded=null;canonical=null;if(!transferred){stop();cleanup();}finish(ticket);}
}
