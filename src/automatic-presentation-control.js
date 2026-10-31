import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {createRecordedRunPurpose} from '../shared/recorded-run-purpose.js';
const freeze=Object.freeze;
const abort=()=>new DOMException('Automatic presentation control owner retired.','AbortError');
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(promise,signal){if(signal.aborted){Promise.resolve(promise).catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});Promise.resolve(promise).then(value=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(value);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
function holder(held){let live=held;return freeze({isCurrent:()=>live?.isCurrent()===true,release(){const previous=live;live=null;previous?.release();}});}
/** Metadata ONLY. No output/source identity, raw callback backing, native
 * eligibility or React cleanup is established by these resource holders.
 * Caller must prepare before exposing its fixed control or queued wrapper and
 * release only after its own actual alias/consumer cleanup. UNACTIVATED. */
async function prepare({ledger,ownerSignal,isOwnerCurrent,signal},names,aliasCount,origin){
 if(!(ownerSignal instanceof AbortSignal)||signal!==undefined&&!(signal instanceof AbortSignal)||typeof isOwnerCurrent!=='function'||typeof ledger?.request!=='function'||typeof ledger?.allocateResourceKey!=='function')throw TypeError('Actual Automatic metadata ledger and monotonic owner required.');
 const current=()=>{try{return !ownerSignal.aborted&&isOwnerCurrent()===true&&!ownerSignal.aborted;}catch{return false;}};
 const candidate=()=>current()&&!signal?.aborted;
 if(!candidate())throw abort();
 const pendingSignal=signal?AbortSignal.any([ownerSignal,signal]):ownerSignal;
 const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount}),held=[];let ticket,pin,purpose,transferred=false;
 try{
  ticket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,pendingSignal);if(!candidate())throw abort();
  pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});
  purpose=createRecordedRunPurpose({ownerSignal,isOwnerCurrent:current,isCandidateCurrent:candidate});
  const first=purpose.commit(()=>{const previous=pin;pin=null;ledger=null;ownerSignal=null;isOwnerCurrent=null;signal=null;previous?.release();});if(!first)throw abort();held.push(first);
  for(let index=1;index<names.length;index++){const next=purpose.retain();if(!next)throw abort();held.push(next);}
  const packet={origin,sourceQualified:false,counts:envelope.counts,retire:()=>purpose.retire()};for(let index=0;index<names.length;index++)packet[names[index]]=holder(held[index]);freeze(packet);transferred=true;return packet;
 }finally{if(!transferred){for(const lease of held)lease.release();purpose?.retire();pin?.release();pin=null;}finish(ticket);}
}
// Required fixed original publisher-construction controls only. Other optional
// Automatic owner/queue allocators remain separate, unactivated dependencies.
export function prepareAutomaticPublisherConstructionControl(options){return prepare(options,['owner','app','scene'],256,'AUTOMATIC-PUBLISHER-CONSTRUCTION-CONTROL');}
