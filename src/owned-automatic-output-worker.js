import {AUTOMATIC_CACHE_PROTOCOL} from '../shared/automatic-worker-cache-protocol.js';
import {readOwnedAutomaticPrimerPublication} from './owned-automatic-publication-bridge.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
import {selectPrimerPair,selectedPrimerTracks} from '../shared/primer-pair-selection.js';
import {AUTOMATIC_OUTPUT_PROTOCOL,automaticOutputConstructionWork} from '../shared/automatic-output-construction.js';
import {createRecordedRunPurpose} from '../shared/recorded-run-purpose.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {workspaceSourceReservation} from './owned-workspace-publication.js';
import {bindLocalResult} from '../shared/automatic-analysis.js';
import {projectAutomaticLayer} from '../shared/automatic-presentation.js';
import {automaticFeatureSelection} from '../shared/automatic-feature-selection.js';

const freeze=Object.freeze,records=new WeakMap(),consumerSets=new WeakSet();
const abort=()=>new DOMException('Automatic output owner retired.','AbortError');
const fields=['bytes','objects','arrays','scalars','stringUnits','totalOwnKeys','totalOwnKeyUnits','maxOwnStringKeys','maxOwnKeyUnits','maxDepth'];
function countsOf(value){
 if(!value||Reflect.ownKeys(value).length!==fields.length)throw TypeError('Exact original Automatic census required.');
 const output={};for(const key of fields){const descriptor=Object.getOwnPropertyDescriptor(value,key);if(!descriptor||!Object.hasOwn(descriptor,'value')||!Number.isSafeInteger(descriptor.value)||descriptor.value<0)throw TypeError('Exact original Automatic census required.');output[key]=descriptor.value;}
 if(output.bytes<1||output.objects+output.arrays<1||output.maxDepth<1)throw TypeError('Original Automatic output graph required.');return freeze(output);
}
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(promise,signal){if(signal.aborted){Promise.resolve(promise).catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});Promise.resolve(promise).then(value=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(value);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

/** Staged Automatic-specific boundary. No App/Inspector activation and no native
 * workspace/source certificate. Only this internally created canonical Worker
 * can mint its opaque output receipts. No DTO/Worker registration API exists.
 * Input, Worker computation/cache and fatal in-flight transfer cleanup remain
 * separate gates; this module funds only Main output/control backing. */
export function createOwnedAutomaticOutputWorker({ledger,ownerSignal,isOwnerCurrent,onMessage,onError,onSettled=()=>{},mappedLayerCounts=false,ownedDelivery=false,ownedCacheReset=false,schedule=()=>new Promise(resolve=>setTimeout(resolve,0))}={}){
 if(typeof mappedLayerCounts!=='boolean'||typeof ownedDelivery!=='boolean'||typeof ownedCacheReset!=='boolean'||!(ownerSignal instanceof AbortSignal)||typeof isOwnerCurrent!=='function'||typeof onMessage!=='function'||typeof onError!=='function'||typeof onSettled!=='function'||typeof schedule!=='function')throw TypeError('Original Automatic owner and delegates required.');
 let worker=null,retired=false,faulted=false,cachePin=null,cacheReset=null;const jobs=new Map(),purposes=new Set();
 const current=()=>{if(retired||ownerSignal.aborted)return false;try{return isOwnerCurrent()===true;}catch{return false;}};
 function notify(error,job=null,phase='transport'){try{onError(error,freeze(job?{id:job.id,key:job.key,phase}:{phase}));}catch{}}
 function closeJob(job,outcome='closed'){if(job.closed)return;if(jobs.get(job.id)===job)jobs.delete(job.id);if(job.purpose.phase!=='committed'){job.purpose.retire();purposes.delete(job.purpose);}job.input=null;job.counts=null;job.work?.return();job.work=null;finish(job.outputTicket);job.outputTicket=null;finish(job.controlTicket);job.controlTicket=null;job.closed=true;
  // Actual local producer cleanup, NOT a fabricated Worker ACK. No native post
  // happened, or this Main consumer has already consumed/cleared the real body.
  try{onSettled(freeze({id:job.id,key:job.key,outcome,dispatched:job.dispatched===true,received:job.received===true}));}catch(error){notify(error,null,'observer');}
 }
 function discard(job,outcome='cancelled-before-dispatch'){if(job.granted)return;closeJob(job,outcome);}
 function revoke(){if(retired)return;retired=true;for(const purpose of purposes)purpose.retire();for(const job of jobs.values()){job.purpose.retire();if(!job.dispatched){discard(job);continue;}try{worker?.postMessage({type:'cancel',id:job.id,nonce:job.nonce});}catch(error){notify(error);}}
  // Do NOT terminate/refund an emitted or queued body here. Its exact native
  // response/discard remains the cleanup receipt, even after permission loss.
 }
 ownerSignal.addEventListener('abort',revoke,{once:true});
 function fatal(error){faulted=true;for(const job of jobs.values())job.purpose.retire();notify(error);
  // A fatal Worker event is NOT proof that a granted Main clone was cleared.
  // Keep granted reservations; no timeout or synthetic cancellation refund.
 }
 function ensureWorker(){if(worker)return;const created=new Worker(new URL('./automatic-analysis.worker.js',import.meta.url),{type:'module'});worker=created;
  created.addEventListener('message',event=>{if(worker===created)void receive(event.data).catch(fatal);});
  created.addEventListener('error',()=>fatal(Error('Original Automatic Worker failed.')));
  created.addEventListener('messageerror',()=>fatal(Error('Original Automatic Worker output could not be decoded.')));
 }
 async function receive(data){
  if(data?.type==='automatic-cache-cleared'||data?.type==='automatic-cache-busy'){
   const pending=cacheReset;if(!pending||data.protocol!==AUTOMATIC_CACHE_PROTOCOL||data.nonce!==pending.nonce)return;
   cacheReset=null;
   if(data.type==='automatic-cache-busy'){pending.reject(Error('Original Automatic cache still has a live task or pending body.'));return;}
   if(!Number.isSafeInteger(data.entries)||data.entries<0||data.entries>12){pending.reject(Error('Original Automatic cache cleanup receipt is invalid.'));return;}
   const complete=pending.resolve;pending.resolve=null;pending.reject=null;pending.promise=null;pending.nonce=null;const held=cachePin;cachePin=null;held?.release();complete(freeze({entries:data.entries}));return;
  }
  const job=jobs.get(data?.id);if(!job||data.key!==job.key||data.outputAdmission?.protocol!==AUTOMATIC_OUTPUT_PROTOCOL||data.outputAdmission.nonce!==job.nonce)return;
  if(data.type==='automatic-output-discarded'){if(job.granted)return;closeJob(job,'worker-discarded');if(current())onMessage(freeze({id:job.id,key:job.key,cancelled:true}));return;}
  if(data.error){if(job.granted)return;closeJob(job,'worker-error');if(current())onMessage(freeze({id:job.id,key:job.key,error:data.error}));return;}
  if(data.type==='automatic-output-offer'){
   if(job.offered)return;job.offered=true;job.counts=countsOf(data.counts);
   if(!job.purpose.isCurrent()){worker.postMessage({type:'automatic-output-reject',protocol:AUTOMATIC_OUTPUT_PROTOCOL,id:job.id,key:job.key,nonce:job.nonce});return;}
   const bound=workspaceSourceReservation(job.counts);if(mappedLayerCounts)job.memberCost={retainedBytes:integer(64*(job.counts.objects+job.counts.arrays)),rowSlots:integer(2*(job.counts.objects+job.counts.arrays))};job.retainedCost=job.memberCost?{...bound.retained,retainedBytes:bound.retained.retainedBytes+job.memberCost.retainedBytes,rowSlots:bound.retained.rowSlots+job.memberCost.rowSlots}:bound.retained;
   job.outputTicket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:job.memberCost?{...bound.reservation,transientBytes:bound.reservation.transientBytes+job.memberCost.retainedBytes,retainedBytes:bound.reservation.retainedBytes+job.memberCost.retainedBytes,rowSlots:bound.reservation.rowSlots+job.memberCost.rowSlots}:bound.reservation});
   try{await wait(job.outputTicket.ready,job.purpose.signal);if(!job.purpose.isCurrent())throw abort();job.granted=true;worker.postMessage({type:'automatic-output-grant',protocol:AUTOMATIC_OUTPUT_PROTOCOL,id:job.id,key:job.key,nonce:job.nonce});}
   catch(error){if(!job.granted){finish(job.outputTicket);job.outputTicket=null;worker.postMessage({type:'automatic-output-reject',protocol:AUTOMATIC_OUTPUT_PROTOCOL,id:job.id,key:job.key,nonce:job.nonce});}if(error.name!=='AbortError')notify(error,job,'offer');}return;
  }
  if(data.type!=='automatic-output-body'||!job.granted||job.received)return;job.received=true;
  let body=data.result,members=new WeakSet(),ownKeyCounts=mappedLayerCounts?new WeakMap():null,ownKeyUnits=mappedLayerCounts?new WeakMap():null,pin,controlPin;data=null;
  try{
   if(!job.purpose.isCurrent())throw abort();
   job.work=automaticOutputConstructionWork(body,{freeze:true,isCurrent:()=>job.purpose.isCurrent(),onContainer:node=>members.add(node),...(mappedLayerCounts?{onContainerCounts:(node,count,units)=>{ownKeyCounts.set(node,count);ownKeyUnits.set(node,units);}}:{})});
   let actual;for(;;){const step=job.work.next();if(step.done){actual=step.value;break;}await wait(schedule(step.value),job.purpose.signal);}
   job.work=null;if(fields.some(key=>actual[key]!==job.counts[key]))throw Error('Original Automatic output census changed across its transfer.');
   pin=job.outputTicket.retainPhysical({token:freeze({}),cost:job.retainedCost});
   controlPin=job.controlTicket.retainPhysical({token:freeze({}),cost:job.controlRetainedCost??job.envelope.retainedCost});
   const record={body,members,pin,controlPin,purpose:job.purpose,ledger,counts:actual,key:job.key,origin:'AUTOMATIC-WORKER-OUTPUT'};if(mappedLayerCounts){record.ownKeyCounts=ownKeyCounts;record.ownKeyUnits=ownKeyUnits;}body=null;members=null;ownKeyCounts=null;ownKeyUnits=null;pin=null;controlPin=null;
   const first=job.purpose.commit(()=>{record.body=null;record.members=null;if(record.ownKeyCounts){record.ownKeyCounts=null;record.ownKeyUnits=null;}record.key=null;record.pin.release();record.controlPin.release();record.pin=null;record.controlPin=null;purposes.delete(record.purpose);});
   if(!first){record.body=null;record.members=null;if(record.ownKeyCounts){record.ownKeyCounts=null;record.ownKeyUnits=null;}record.pin.release();record.controlPin.release();throw abort();}
   const receipt=makeHolder(record,first);records.set(receipt,record);closeJob(job,'published');
   if(!ownedDelivery)onMessage(freeze({id:job.id,key:job.key,output:receipt}));
   else{
    // Only a synchronous exact capture exposes the original source receipt.
    // Throw/return before capture proves no body reader was handed out; after
    // capture the caller owns its release, even if its observer then throws.
    let pending=receipt,open=true;const delivery=freeze({capture(){if(!open||!pending)return null;const captured=pending;pending=null;return captured;}});
    try{onMessage(freeze({id:job.id,key:job.key,delivery}));}finally{open=false;const unclaimed=pending;pending=null;unclaimed?.release();}
   }
  }catch(error){body=null;members=null;ownKeyCounts=null;ownKeyUnits=null;pin?.release();controlPin?.release();closeJob(job,error.name==='AbortError'?'main-discarded':'main-error');if(error.name!=='AbortError')notify(error,job,'main');}
 }
 return freeze({
  async dispatch({id,key,input,isCandidateCurrent}){
   if(!current()||faulted)throw abort();if(jobs.size||cacheReset)throw Error('Original Automatic Worker already has an active owned job or cache cleanup.');if(!Number.isSafeInteger(id)||typeof key!=='string'||typeof isCandidateCurrent!=='function')throw TypeError('Exact original Automatic job required.');
   const cacheSlot=ownedCacheReset&&!cachePin,nonce=crypto.randomUUID(),purpose=createRecordedRunPurpose({ownerSignal,isOwnerCurrent:current,isCandidateCurrent}),envelope=estimateEvidenceEnvelope({intentUnits:key.length+nonce.length,aliasCount:(mappedLayerCounts?10:8)+(ownedDelivery?16:0)+(cacheSlot?16:0)});purposes.add(purpose);
   const job={id,key,input,nonce,purpose,envelope,dispatched:false,granted:false,offered:false,received:false};jobs.set(id,job);
   try{job.controlTicket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(job.controlTicket.ready,purpose.signal);if(!purpose.isCurrent())throw abort();if(cacheSlot){job.controlRetainedCost={...envelope.retainedCost,retainedBytes:envelope.retainedCost.retainedBytes-16384,rowSlots:envelope.retainedCost.rowSlots-256};cachePin=job.controlTicket.retainPhysical({token:freeze({}),cost:{readers:0,transientBytes:0,retainedBytes:16384,rowSlots:256,keySlots:0}});}ensureWorker();job.dispatched=true;worker.postMessage({id,key,input,outputAdmission:{protocol:AUTOMATIC_OUTPUT_PROTOCOL,nonce,...(ownedCacheReset?{cacheProtocol:AUTOMATIC_CACHE_PROTOCOL}:{})}});job.input=null;}
   catch(error){if(!job.dispatched){discard(job,'dispatch-error');purpose.retire();purposes.delete(purpose);if(!worker){const held=cachePin;cachePin=null;held?.release();}}throw error;}
  },
  cancel(id){const job=jobs.get(id);if(!job)return false;job.purpose.cancelPending();if(job.dispatched)worker.postMessage({type:'cancel',id,nonce:job.nonce});else discard(job);return true;},
  retire:revoke,
  // Cleanup-only port. Permission may already be revoked; only the exact
  // internally created Worker's idle cache-clear response acknowledges it.
  resetCache(){
   if(!ownedCacheReset)return Promise.reject(TypeError('Original owned cache cleanup was not enabled.'));
   if(cacheReset)return cacheReset.promise;
   if(jobs.size)return Promise.reject(Error('Original Automatic cache cleanup requires an idle job boundary.'));
   if(!cachePin)return Promise.resolve(freeze({entries:0}));
   if(!worker)return Promise.reject(Error('Original Automatic Worker cache cannot acknowledge cleanup.'));
   let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;}),pending={nonce:crypto.randomUUID(),promise,resolve,reject};cacheReset=pending;
   try{worker.postMessage({type:'automatic-cache-reset',protocol:AUTOMATIC_CACHE_PROTOCOL,nonce:pending.nonce});}catch(error){cacheReset=null;pending.reject(error);}return promise;
  },
  // After all native responses AND final consumer cleanup, the owning caller
  // may close this idle Worker. A queued-body/fatal job deliberately denies it.
  closeIdle(){if(jobs.size||purposes.size||cachePin||cacheReset)return false;worker?.terminate();worker=null;ownerSignal.removeEventListener('abort',revoke);retired=true;return true;}
 });
}
function makeHolder(record,held,metadataPin=null){let live=true;return freeze({
 origin:record.origin,sourceQualified:false,...(record.allocationCounts?{allocationCounts:record.allocationCounts}:{counts:record.counts}),
 retirementSignal:record.purpose.signal,
 isCurrent:()=>live&&held.isCurrent(),
 get result(){return live&&held.isCurrent()?record.body:null;},
 release(){if(!live)return;live=false;held.release();metadataPin?.release();}
});}
/** Independently funded original-output hold, before a new alias is exposed.
 * This function certifies only the exact original root, never a supplied DTO.
 * Capture physical ownership synchronously; wrapper admission may outlive the
 * public receipt. The borrow grants no permission after that receipt retires. */
export async function retainOwnedAutomaticOutput(receipt,{signal}={}){
 const record=records.get(receipt);if(!record||!receipt.isCurrent())throw abort();if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original cancellation signal required.');
 const combined=signal?AbortSignal.any([signal,record.purpose.signal]):record.purpose.signal,envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});let ticket,pin,held=record.purpose.retain();if(!held)throw abort();
 try{ticket=record.ledger.request({key:record.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,combined);if(!receipt.isCurrent())throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});const output=makeHolder(record,held,pin);records.set(output,record);pin=null;held=null;return output;}
 finally{held?.release();pin?.release();finish(ticket);}
}
/** Fixed original consumers needed BEFORE publisher/React exposure. These are
 * backing holders only, not App/Canvas renderer identities or cleanup evidence.
 * Their metadata is funded as one fixed envelope and is refunded only after ALL
 * four independent consumers acknowledge completed alias/child cleanup. */
export async function prepareOwnedAutomaticConsumers(receipt,{signal}={}){
 const record=records.get(receipt);if(!record||!receipt.isCurrent())throw abort();if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original cancellation signal required.');
 const combined=signal?AbortSignal.any([signal,record.purpose.signal]):record.purpose.signal,envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:32}),backings=[],controls=[];let ticket,pin,controlPurpose,transferred=false,parentHeld=record.purpose.retain();if(!parentHeld)throw abort();
 try{
  ticket=record.ledger.request({key:record.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,combined);if(!receipt.isCurrent())throw abort();
  pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});controlPurpose=createRecordedRunPurpose({ownerSignal:record.purpose.signal,isOwnerCurrent:()=>record.purpose.isCurrent(),isCandidateCurrent:()=>receipt.isCurrent()});
  const capturedPin=pin;const first=controlPurpose.commit(()=>capturedPin.release());if(!first)throw abort();pin=null;controls.push(first);
  for(let index=0;index<4;index++){const held=record.purpose.retain();if(!held)throw abort();backings.push(held);if(index<3){const control=controlPurpose.retain();if(!control)throw abort();controls.push(control);}}
  const output={};for(const [index,name]of ['latest','baseline','app','scene'].entries()){const holder=makeHolder(record,backings[index],controls[index]);records.set(holder,record);output[name]=holder;}freeze(output);consumerSets.add(output);transferred=true;return output;
 }finally{if(!transferred){for(const held of backings)held.release();for(const control of controls)control.release();pin?.release();controlPurpose?.retire();}parentHeld.release();parentHeld=null;finish(ticket);}
}
// Constructor identity only. Each holder still enforces current read permission;
// this does not acknowledge any App/scene render or grant native source identity.
export function isOwnedAutomaticConsumers(value){return !!value&&consumerSets.has(value);}
/** Independent original-member hold. A mapped feature/merged provenance wrapper
 * is deliberately refused: its actual derivative producer must separately fund
 * that wrapper before publication. The current-selection predicate only narrows
 * access; it cannot grant membership, owner permission or source qualification. */
export async function retainOwnedAutomaticSelection(receipt,original,{signal,isSelectionCurrent}={}){
 const record=records.get(receipt);if(!record||!receipt.isCurrent()||!original||typeof original!=='object'||!record.members?.has(original))throw abort();
 if(typeof isSelectionCurrent!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Exact original selection owner required.');
 let retired=false,live=true,transferred=false,selected=original;original=null;
 const current=()=>{if(!live||retired||signal?.aborted)return false;let allowed=false;try{allowed=isSelectionCurrent()===true;}catch{}if(!allowed)retired=true;return live&&!retired&&allowed&&!signal?.aborted;};
 if(!current())throw abort();const combined=signal?AbortSignal.any([signal,record.purpose.signal]):record.purpose.signal,envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:1});let ticket,pin,held=record.purpose.retain();if(!held)throw abort();
 try{ticket=record.ledger.request({key:record.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(ticket.ready,combined);if(!receipt.isCurrent()||!current()||!record.members?.has(selected))throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});
  const backing=held,metadata=pin;held=null;pin=null;
  const output=freeze({origin:record.origin==='AUTOMATIC-WORKER-OUTPUT'?'AUTOMATIC-WORKER-ORIGINAL-MEMBER':'AUTOMATIC-PREPARED-ORIGINAL-MEMBER',sourceQualified:false,isCurrent:()=>current()&&backing.isCurrent()&&current(),get original(){return current()&&backing.isCurrent()&&current()?selected:null;},release(){if(!live)return;live=false;selected=null;isSelectionCurrent=null;backing.release();metadata.release();}});transferred=true;return output;
 }finally{if(!transferred){live=false;selected=null;isSelectionCurrent=null;}held?.release();pin?.release();finish(ticket);}
}

const integer=value=>{if(!Number.isSafeInteger(value)||value<0)throw Object.assign(Error('Automatic binding accounting exceeds capacity.'),{name:'ResourceLimitError'});return value;};
// ORIGINAL revision binder copies a bounded subset of result containers. This
// conservative whole-graph bound covers those copies, keys, private membership,
// and repeated original revision text before that binder is called. It is only
// an allocation estimate, never a scientific/native source identity.
function bindingBounds(shape,revisionUnits){
 const C=integer(shape.objects+shape.arrays),K=shape.totalOwnKeys,R=integer(revisionUnits),output={objects:integer(4*C+32),arrays:integer(4*C+32),scalars:integer(8*shape.scalars+8*K+128),stringUnits:integer(8*shape.stringUnits+4*(K+32)*R+8192),totalOwnKeys:integer(8*K+256),totalOwnKeyUnits:integer(8*shape.totalOwnKeyUnits+8192),maxOwnStringKeys:integer(4*shape.maxOwnStringKeys+64),maxOwnKeyUnits:integer(4*shape.maxOwnKeyUnits+8192),maxDepth:integer(shape.maxDepth+8)};
 output.bytes=integer(6*(output.stringUnits+output.totalOwnKeyUnits)+32*output.scalars+2*(output.objects+output.arrays+output.totalOwnKeys)+32);return freeze(output);
}
/** Prepare ORIGINAL bindLocalResult before any bound graph is exposed. This
 * grants no scientific applicability and does not replace the original exact
 * execution-key, source/profile/input-intent guards supplied by its actual owner.
 * There is no caller-provided result/constructor callback or DTO registrar. */
export async function prepareOwnedAutomaticBinding(receipt,{input,key,isCurrent,signal,schedule=()=>new Promise(resolve=>setTimeout(resolve,0))}={}){
 const parent=records.get(receipt);if(!parent||!receipt.isCurrent()||!['AUTOMATIC-WORKER-OUTPUT','AUTOMATIC-BOUND-OUTPUT'].includes(parent.origin))throw abort();if(key!==parent.key)return null;
 if(typeof isCurrent!=='function'||typeof schedule!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original binding input owner required.');
 let state=input?.state,revision=state?.sequenceRevision?.id||'initial';if(typeof revision!=='string')throw TypeError('Original revision text required.');
 let source,ticket,pin,body,members,purpose,work,transferred=false;
 const current=()=>{try{return !signal?.aborted&&receipt.isCurrent()&&input?.state===state&&(state?.sequenceRevision?.id||'initial')===revision&&isCurrent()===true&&receipt.isCurrent();}catch{return false;}};
 const combined=signal?AbortSignal.any([signal,parent.purpose.signal]):parent.purpose.signal;
 try{
  if(!current())throw abort();source=await retainOwnedAutomaticOutput(receipt,{signal:combined});if(!current())throw abort();
  const bounds=bindingBounds(parent.counts,revision.length),baseCost=workspaceSourceReservation(bounds),borrowCounts=!!parent.ownKeyCounts,cost=borrowCounts?{...baseCost,reservation:{...baseCost.reservation,transientBytes:baseCost.reservation.transientBytes+64,retainedBytes:baseCost.reservation.retainedBytes+64,rowSlots:baseCost.reservation.rowSlots+2},retained:{...baseCost.retained,retainedBytes:baseCost.retained.retainedBytes+64,rowSlots:baseCost.retained.rowSlots+2}}:baseCost;ticket=parent.ledger.request({key:parent.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:cost.reservation});await wait(ticket.ready,combined);if(!current())throw abort();
  body=bindLocalResult({result:source.result,key:parent.key},input,key);if(!body)throw abort();members=new WeakSet();work=automaticOutputConstructionWork(body,{freeze:true,isCurrent:current,onContainer:node=>members.add(node)});let counts;
  for(;;){const step=work.next();if(step.done){counts=step.value;break;}await wait(schedule(step.value),combined);}work=null;
  if(fields.some(field=>counts[field]>bounds[field]))throw Error('Original Automatic binding exceeded its admitted construction bound.');if(!current())throw abort();
  pin=ticket.retainPhysical({token:freeze({}),cost:cost.retained});purpose=createRecordedRunPurpose({ownerSignal:parent.purpose.signal,isOwnerCurrent:()=>source?.isCurrent()===true,isCandidateCurrent:current});
  const record={body,members,pin,purpose,ledger:parent.ledger,counts,key:parent.key,origin:'AUTOMATIC-BOUND-OUTPUT'},heldSource=source;if(borrowCounts){record.ownKeyCounts=parent.ownKeyCounts;record.ownKeyUnits=parent.ownKeyUnits;}body=null;members=null;pin=null;
  const first=purpose.commit(()=>{record.body=null;record.members=null;record.key=null;if(record.ownKeyCounts){record.ownKeyCounts=null;record.ownKeyUnits=null;}record.pin.release();record.pin=null;heldSource.release();source=null;});if(!first){record.body=null;record.members=null;if(record.ownKeyCounts){record.ownKeyCounts=null;record.ownKeyUnits=null;}record.pin.release();throw abort();}
  const output=makeHolder(record,first);records.set(output,record);transferred=true;return output;
 }finally{work?.return();work=null;if(!transferred){body=null;members=null;pin?.release();purpose?.retire();source?.release();source=null;}input=null;state=null;revision=null;isCurrent=null;schedule=null;finish(ticket);}
}

/** Invoke the SAME original UI selector mapping only after its derivative is
 * admitted. Arbitrary DTOs/mapped wrappers cannot be submitted as original hits.
 * Actual UI publication still needs exact selection-intent/actor/source guards
 * and independently held React/Inspector consumers. No native source promotion. */
export async function prepareOwnedAutomaticFeatureSelection(receipt,item,kind,{state,domain,isCurrent,signal,schedule=()=>new Promise(resolve=>setTimeout(resolve,0))}={}){
 const parent=records.get(receipt);if(!parent||!receipt.isCurrent()||!['AUTOMATIC-WORKER-OUTPUT','AUTOMATIC-BOUND-OUTPUT'].includes(parent.origin)||!item||typeof item!=='object'||!parent.members?.has(item)||!Number.isSafeInteger(item.start)||!Number.isSafeInteger(item.end)||item.end<=item.start)throw abort();
 if(typeof kind!=='string'||typeof isCurrent!=='function'||typeof schedule!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original feature selection owner required.');
 let originalSource=parent.body?.source,start=state?.start,genome=state?.genome,chrom=state?.chrom;
 let source,ticket,pin,body,members,purpose,work,transferred=false;
 const current=()=>{try{return !signal?.aborted&&receipt.isCurrent()&&state?.start===start&&state?.genome===genome&&state?.chrom===chrom&&originalSource===parent.body?.source&&domain===originalSource?.domain&&start===originalSource.start&&genome===originalSource.genome&&chrom===originalSource.chrom&&isCurrent()===true&&receipt.isCurrent();}catch{return false;}};
 const combined=signal?AbortSignal.any([signal,parent.purpose.signal]):parent.purpose.signal;
 try{
  if(!current())throw abort();source=await retainOwnedAutomaticOutput(receipt,{signal:combined});if(!current())throw abort();
  const bounds=bindingBounds(parent.counts,kind.length),cost=workspaceSourceReservation(bounds);ticket=parent.ledger.request({key:parent.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:cost.reservation});await wait(ticket.ready,combined);if(!current())throw abort();
  body=automaticFeatureSelection(item,kind,{state,domain,result:source.result});members=new WeakSet();work=automaticOutputConstructionWork(body,{freeze:true,isCurrent:current,onContainer:node=>members.add(node)});let counts;
  for(;;){const step=work.next();if(step.done){counts=step.value;break;}await wait(schedule(step.value),combined);}work=null;
  if(fields.some(field=>counts[field]>bounds[field]))throw Error('Original Automatic selection exceeded its admitted construction bound.');if(!current())throw abort();
  pin=ticket.retainPhysical({token:freeze({}),cost:cost.retained});purpose=createRecordedRunPurpose({ownerSignal:parent.purpose.signal,isOwnerCurrent:()=>source?.isCurrent()===true,isCandidateCurrent:current});
  const record={body,members,pin,purpose,ledger:parent.ledger,counts,key:parent.key,origin:'AUTOMATIC-FEATURE-SELECTION'},heldSource=source;body=null;members=null;pin=null;
  const first=purpose.commit(()=>{record.body=null;record.members=null;record.key=null;record.pin.release();record.pin=null;heldSource.release();source=null;});if(!first){record.body=null;record.members=null;record.pin.release();throw abort();}
  const output=makeHolder(record,first);records.set(output,record);transferred=true;return output;
 }finally{work?.return();work=null;if(!transferred){body=null;members=null;pin?.release();purpose?.retire();source?.release();source=null;}item=null;state=null;kind=null;domain=null;originalSource=null;start=null;genome=null;chrom=null;isCurrent=null;schedule=null;finish(ticket);}
}
// Exact new shallow allocation inventory for ORIGINAL projectAutomaticLayer.
// Borrowed original objects/strings are paid by parentHeld, never recharged as a
// second whole output graph. Counts are allocation bounds, not native identity.
function* automaticLayerBoundsWork(parent,key,layer,current){
 const list=key==='motifs'?(layer.hits||[]):(layer.candidates||[]);if(!Array.isArray(list))throw TypeError('Original Automatic layer array required.');
 let finalObjects=1,finalArrays=1,tempObjects=1,tempArrays=key==='motifs'?1:2,finalKeys=8,tempKeys=8,finalKeyUnits=128,tempKeyUnits=128,generated=1024,features=0,maxKeys=64,steps=0;
 const shallow=node=>{if(node==null)return [0,0];const count=parent.ownKeyCounts.get(node),units=parent.ownKeyUnits.get(node);if(!Number.isSafeInteger(count)||!Number.isSafeInteger(units))throw abort();maxKeys=Math.max(maxKeys,count+16);return [count,units];};
 for(const item of list){
  if(!current())throw abort();const idUnits=typeof item?.id==='string'?item.id.length:64;
  if(key!=='motifs'&&item?.coordinateDomain==='transcript'){
   const map=layer.templateContext?.templateBaseMap;let count=0;
   if(Array.isArray(map))for(const part of ['forward','reverse','amplicon']){
    const interval=item[part];if(!Number.isInteger(interval?.start)||!Number.isInteger(interval?.end)||interval.start<0||interval.end<=interval.start||interval.end>map.length)continue;
    let active=false,previous,exon;const step=layer.templateContext.strand==='-'?-1:1;
    for(let index=interval.start;index<interval.end;index++){const base=map[index],coordinate=parent.body.source.domain==='project'?base.working:base.source;if(!Number.isInteger(coordinate)||coordinate<0)active=false;else{if(!active||base.exonIndex!==exon||coordinate!==previous+step)count=integer(count+1);active=true;previous=coordinate;exon=base.exonIndex;}if(++steps===2048){steps=0;yield Object.freeze({phase:'automatic-layer-sizing',work:2048});if(!current())throw abort();}}
   }
   finalObjects=integer(finalObjects+3*count);tempObjects=integer(tempObjects+7*count+5);tempArrays=integer(tempArrays+8);finalKeys=integer(finalKeys+29*count);tempKeys=integer(tempKeys+80*count+32);finalKeyUnits=integer(finalKeyUnits+512*count);tempKeyUnits=integer(tempKeyUnits+1536*count+512);generated=integer(generated+count*(idUnits+64));features=integer(features+count);
  }else if(key==='primers'){
   const [itemKeys,itemUnits]=shallow(item);
   for(const part of ['forward','reverse','amplicon']){const [partKeys,partUnits]=shallow(item[part]);finalObjects++;tempObjects+=2;finalKeys=integer(finalKeys+itemKeys+partKeys+6);tempKeys=integer(tempKeys+2*(itemKeys+partKeys)+8);finalKeyUnits=integer(finalKeyUnits+itemUnits+partUnits+128);tempKeyUnits=integer(tempKeyUnits+2*(itemUnits+partUnits)+256);generated=integer(generated+idUnits+16);features++;}
  }else{
   const [count,units]=shallow(item),extra=key==='motifs'?3:5;finalObjects++;tempObjects++;finalKeys=integer(finalKeys+count+extra);tempKeys=integer(tempKeys+count+extra);finalKeyUnits=integer(finalKeyUnits+units+64);tempKeyUnits=integer(tempKeyUnits+units+64);features++;
  }
  if(++steps===2048){steps=0;yield Object.freeze({phase:'automatic-layer-sizing',work:2048});if(!current())throw abort();}
 }
 finalKeys=integer(finalKeys+features+1);tempKeys=integer(tempKeys+4*features+2);finalKeyUnits=integer(finalKeyUnits+16*features+6);tempKeyUnits=integer(tempKeyUnits+64*features+32);
 const C=integer(finalObjects+finalArrays),T=integer(tempObjects+tempArrays),retainedBytes=integer(256*C+64*finalKeys+2*generated+2*finalKeyUnits+2048),retainedRows=integer(16*C+2*finalKeys+32);
 const retained={readers:0,transientBytes:0,retainedBytes,rowSlots:retainedRows,keySlots:0},reservation={...retained,transientBytes:integer(retainedBytes+256*T+64*tempKeys+2*generated+2*tempKeyUnits+4096),rowSlots:integer(retainedRows+4*T+tempKeys+64),keySlots:integer(features+maxKeys+128)};
 // Allocation-only counts. Original borrowed descendants are not recounted or
 // serialized; these cannot be used as a native/full-result census certificate.
 const bounds={objects:finalObjects,arrays:finalArrays,scalars:finalKeys,stringUnits:generated,totalOwnKeys:finalKeys,totalOwnKeyUnits:finalKeyUnits,maxOwnStringKeys:Math.max(maxKeys,features+1),maxOwnKeyUnits:finalKeyUnits,maxDepth:parent.counts.maxDepth+8,bytes:retainedBytes};
 return Object.freeze({bounds:Object.freeze(bounds),retained:Object.freeze(retained),reservation:Object.freeze(reservation)});
}
function* freezeNewAutomaticLayerWork(body,parent,bounds,current,members){
 const seen=new WeakSet(),frames=[];let objects=0,arrays=0,keys=0,steps=0;
 const enter=node=>{if(parent.members.has(node)||seen.has(node))return;seen.add(node);members.add(node);const names=Reflect.ownKeys(node);keys=integer(keys+names.length);if(Array.isArray(node))arrays++;else objects++;if(keys>bounds.totalOwnKeys||arrays>bounds.arrays||objects>bounds.objects)throw Error('Original Automatic layer exceeded admitted shallow construction bounds.');frames.push({node,names,index:0});};
 enter(body);
 while(frames.length){if(!current())throw abort();const frame=frames.at(-1);if(frame.index===frame.names.length){Object.freeze(frame.node);frames.pop();continue;}const key=frame.names[frame.index++],descriptor=Object.getOwnPropertyDescriptor(frame.node,key);if(!descriptor||!Object.hasOwn(descriptor,'value'))throw TypeError('Original Automatic layer data property required.');const value=descriptor.value;if(value&&typeof value==='object')enter(value);if(++steps===2048){steps=0;yield Object.freeze({phase:'automatic-layer-freeze',work:2048});if(!current())throw abort();}}
}
/** Source-only ORIGINAL mapped layer constructor. The optional original Worker
 * factory must have prepaid exact shallow member metadata before body transfer.
 * This does not install Main applicability/publisher gates or selected-pair UI. */
export async function prepareOwnedAutomaticLayer(receipt,key,{signal,isCurrent,schedule=()=>new Promise(resolve=>setTimeout(resolve,0))}={}){
 const parent=records.get(receipt);if(!parent||!receipt.isCurrent()||!parent.ownKeyCounts||!parent.ownKeyUnits||!['motifs','orfs','guides','primers'].includes(key))throw abort();
 if(typeof isCurrent!=='function'||typeof schedule!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original Automatic layer lifetime required.');
 let parentHeld=parent.purpose.retain();if(!parentHeld)throw abort();let layer=parent.body?.[key],source=parent.body?.source,controlTicket,payloadTicket,controlPin,payloadPin,body,members,purpose,work,transferred=false,retired=false;
 const ownerCurrent=()=>{if(retired||signal?.aborted||!parentHeld?.isCurrent())return false;let allowed=false;try{allowed=isCurrent()===true;}catch{}if(!allowed)retired=true;return !retired&&allowed&&!signal?.aborted;};
 const pendingCurrent=()=>ownerCurrent()&&receipt.isCurrent();
 try{
  if(!pendingCurrent())throw abort();if(!layer)return null;
  const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:16}),combined=signal?AbortSignal.any([signal,parent.purpose.signal]):parent.purpose.signal;
  controlTicket=parent.ledger.request({key:parent.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(controlTicket.ready,combined);if(!pendingCurrent())throw abort();
  work=automaticLayerBoundsWork(parent,key,layer,pendingCurrent);let allocation;for(;;){const step=work.next();if(step.done){allocation=step.value;break;}await wait(schedule(step.value),combined);}work=null;
  const {bounds,...cost}=allocation;payloadTicket=parent.ledger.request({key:parent.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:cost.reservation});await wait(payloadTicket.ready,combined);if(!pendingCurrent())throw abort();
  body=projectAutomaticLayer(key,layer,source);members=new WeakSet();work=freezeNewAutomaticLayerWork(body,parent,bounds,pendingCurrent,members);for(;;){const step=work.next();if(step.done)break;await wait(schedule(step.value),combined);}work=null;if(!pendingCurrent())throw abort();
  controlPin=controlTicket.retainPhysical({token:Object.freeze({}),cost:envelope.retainedCost});payloadPin=payloadTicket.retainPhysical({token:Object.freeze({}),cost:cost.retained});purpose=createRecordedRunPurpose({ownerSignal:parent.purpose.signal,isOwnerCurrent:ownerCurrent,isCandidateCurrent:pendingCurrent});
  const record={body,members,purpose,ledger:parent.ledger,allocationCounts:bounds,key:parent.key,origin:'AUTOMATIC-PROJECTED-LAYER'},heldParent=parentHeld,heldControl=controlPin,heldPayload=payloadPin;body=null;members=null;controlPin=null;payloadPin=null;
  const first=purpose.commit(()=>{record.body=null;record.members=null;record.key=null;layer=null;source=null;heldParent.release();parentHeld=null;heldPayload.release();heldControl.release();isCurrent=null;schedule=null;});if(!first){record.body=null;record.members=null;heldPayload.release();heldControl.release();throw abort();}
  const app=purpose.retain(),scene=purpose.retain();if(!app||!scene){app?.release();scene?.release();first.release();throw abort();}
  const output={output:makeHolder(record,first),app:makeHolder(record,app),scene:makeHolder(record,scene)};for(const holder of Object.values(output))records.set(holder,record);transferred=true;return Object.freeze(output);
 }finally{work?.return();work=null;if(!transferred){body=null;members=null;layer=null;source=null;parentHeld?.release();parentHeld=null;payloadPin?.release();controlPin?.release();purpose?.retire();isCurrent=null;schedule=null;}finish(payloadTicket);finish(controlTicket);}
}

// Original private source loan used only by the admitted publication bridge.
// The supplied ledger narrows exact membership; it cannot register a body/DTO.
export function captureOwnedAutomaticPublicationSource(receipt,ledger){
 const record=records.get(receipt);if(!record||record.ledger!==ledger||!['AUTOMATIC-WORKER-OUTPUT','AUTOMATIC-BOUND-OUTPUT'].includes(record.origin)||!receipt.isCurrent())throw abort();
 let held=record.purpose.retain();if(!held)throw abort();let source=receipt;
 return Object.freeze({retirementSignal:record.purpose.signal,isCurrent:()=>!!held&&held.isCurrent()&&source?.isCurrent()===true,prepareConsumers(options){const value=source;if(!held||!held.isCurrent()||!value?.isCurrent())throw abort();return prepareOwnedAutomaticConsumers(value,options);},release(){if(!held)return;source=null;const captured=held;held=null;captured.release();}});
}
function* selectedPrimerAllocationWork(parent,candidate,current){
 const result=parent.body,source=result.source,layer=result.primers,idUnits=typeof candidate.id==='string'?candidate.id.length:64,transcript=candidate.coordinateDomain==='transcript';let segments=0,omitted=0,copiedKeys=0,copiedUnits=0,maxKeys=64,steps=0;
 for(const part of ['forward','reverse','amplicon']){
  if(!current())throw abort();
  if(transcript){const map=layer.templateContext?.templateBaseMap,interval=candidate[part];if(!Array.isArray(map)||!Number.isInteger(interval?.start)||!Number.isInteger(interval?.end)||interval.start<0||interval.end<=interval.start||interval.end>map.length)continue;let active=false,previous,exon;const step=layer.templateContext.strand==='-'?-1:1;
   for(let index=interval.start;index<interval.end;index++){const base=map[index],coordinate=source.domain==='project'?base.working:base.source;if(!Number.isInteger(coordinate)||coordinate<0){active=false;omitted++;}else{if(!active||base.exonIndex!==exon||coordinate!==previous+step)segments=integer(segments+1);active=true;previous=coordinate;exon=base.exonIndex;}if(++steps===2048){steps=0;yield freeze({phase:'automatic-selected-primer-sizing',work:2048});if(!current())throw abort();}}
  }else{const interval=candidate[part];if(!interval||typeof interval!=='object')continue;const count=parent.ownKeyCounts.get(interval),units=parent.ownKeyUnits.get(interval);if(!Number.isSafeInteger(count)||!Number.isSafeInteger(units))throw abort();copiedKeys=integer(copiedKeys+2*count);copiedUnits=integer(copiedUnits+2*units);maxKeys=Math.max(maxKeys,count+16);segments++;}
 }
 const objects=integer(13+(transcript?4:2)*segments),arrays=7,K=integer(256+copiedKeys+(transcript?64:20)*segments),U=integer(4096+copiedUnits+(transcript?1024:256)*segments),generated=integer(2048+idUnits+32+segments*(2*idUnits+128)+3*256),tempC=integer(64+(transcript?7:3)*segments),tempK=integer(512+2*copiedKeys+(transcript?96:40)*segments),tempU=integer(8192+2*copiedUnits+(transcript?2048:512)*segments),C=objects+arrays;
 const retainedBytes=integer(256*C+64*K+2*generated+2*U+2048),rowSlots=integer(16*C+2*K+32),retained={readers:0,transientBytes:0,retainedBytes,rowSlots,keySlots:0},reservation={...retained,transientBytes:integer(retainedBytes+256*tempC+64*tempK+2*generated+2*tempU+4096),rowSlots:integer(rowSlots+4*tempC+tempK+64),keySlots:integer(segments+maxKeys+256)},bounds={bytes:retainedBytes,objects,arrays,scalars:K,stringUnits:generated,totalOwnKeys:K,totalOwnKeyUnits:U,maxOwnStringKeys:Math.max(maxKeys,segments+1),maxOwnKeyUnits:U,maxDepth:integer(parent.counts.maxDepth+12)};
 return freeze({bounds:freeze(bounds),retained:freeze(retained),reservation:freeze(reservation),segments,omitted});
}
/** ORIGINAL selected pair/track producer under genuine private publication,
 * exact candidate membership and the publisher's explicit no-draft restriction.
 * No raw caller context, publisher substitute or biological state is accepted. */
export async function prepareOwnedAutomaticSelectedPrimerTracks(value,bridge,scope,candidate,options={}){
 let descriptor=readOwnedAutomaticPrimerPublication(value,bridge,scope),parent=descriptor&&records.get(descriptor.source);if(!descriptor||!parent||parent.ledger!==descriptor.ledger||!parent.ownKeyCounts||!parent.ownKeyUnits){candidate=null;throw abort();}
 let parentHeld=parent.purpose.retain();if(!parentHeld){candidate=null;throw abort();}let parentControl;try{parentControl=descriptor.captureControl();}catch(error){parentHeld.release();parentHeld=null;candidate=null;descriptor=null;throw error;}let controller=new AbortController(),controlTicket,payloadTicket,controlPin,payloadPin,purpose,work,claim,body,selection,tracks,members,result,gateCurrent,gateSubscribe,detach=null,transferred=false,retired=false,restriction=null;
 let signal,isCurrent,schedule;try{({signal,isCurrent,schedule=()=>new Promise(resolve=>setTimeout(resolve,0))}=options);}catch(error){parentHeld.release();parentHeld=null;parentControl.release();parentControl=null;candidate=null;descriptor=null;throw error;}finally{options=null;}
 const stop=()=>{retired=true;controller.abort();purpose?.retire();};
 const current=()=>{if(retired||controller.signal.aborted||!parentHeld?.isCurrent())return false;const context=descriptor?.readOptions();if(!context||restriction!==null&&context.restrictionGeneration!==restriction){stop();return false;}let allowed=false;try{allowed=isCurrent()===true;}catch{}const final=allowed&&descriptor?.readOptions();if(!final||final.restrictionGeneration!==context.restrictionGeneration||!parentHeld.isCurrent()){stop();return false;}return true;};
 const sourceSignal=parent.purpose.signal,publicationSignal=descriptor.retirementSignal;sourceSignal.addEventListener('abort',stop,{once:true});publicationSignal.addEventListener('abort',stop,{once:true});
 try{
  if(typeof isCurrent!=='function'||typeof schedule!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original selected-primer cancellation owner required.');signal?.addEventListener('abort',stop,{once:true});if(sourceSignal.aborted||publicationSignal.aborted||signal?.aborted)stop();
  result=parent.body;if(!Array.isArray(result?.primers?.candidates)||!result.primers.candidates.includes(candidate))return null;if(!current())throw abort();restriction=descriptor.readOptions().restrictionGeneration;
  const originalPublisher=descriptor.publisher;detach=originalPublisher.subscribeScene(()=>{if(!current())stop();});if(!current())throw abort();claim=descriptor.beginPending(stop);await claim.wait(controller.signal);if(!current())throw abort();
  const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:32});controlTicket=parent.ledger.request({key:parent.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(controlTicket.ready,controller.signal);if(!current())throw abort();
  work=selectedPrimerAllocationWork(parent,candidate,current);let allocation;for(;;){const step=work.next();if(step.done){allocation=step.value;break;}await wait(schedule(step.value),controller.signal);}work=null;
  payloadTicket=parent.ledger.request({key:parent.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:allocation.reservation});await wait(payloadTicket.ready,controller.signal);if(!current())throw abort();
  const context=descriptor.readOptions();if(!context||context.restrictionGeneration!==restriction)throw abort();selection=selectPrimerPair(result,candidate);if(!selection)return null;tracks=selectedPrimerTracks(selection,result,{publisher:originalPublisher,workspaceId:context.workspaceId,historyIndex:context.historyIndex,draftPending:context.draftPending});if(!tracks.length||!current())throw abort();
  const gate=tracks[0][AUTOMATIC_PRESENTATION_GATE];
  if(!gate||typeof gate.isCurrent!=='function'||typeof gate.subscribe!=='function')throw Error('Original selected primer gate unavailable.');gateCurrent=gate.isCurrent;gateSubscribe=gate.subscribe;
  gate.isCurrent=()=>current()&&gateCurrent?.()===true&&current();gate.subscribe=listener=>{if(typeof listener!=='function')throw TypeError('Original selected primer listener required.');if(!gateSubscribe||!current()){try{listener();}catch{}return()=>{};}const unsubscribe=gateSubscribe(listener);controller.signal.addEventListener('abort',listener,{once:true});if(controller.signal.aborted)try{listener();}catch{}return()=>{controller.signal.removeEventListener('abort',listener);unsubscribe();};};
  body={selection,tracks};members=new WeakSet();work=freezeNewAutomaticLayerWork(body,parent,allocation.bounds,current,members);for(;;){const step=work.next();if(step.done)break;await wait(schedule(step.value),controller.signal);}work=null;if(!current())throw abort();
  controlPin=controlTicket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});payloadPin=payloadTicket.retainPhysical({token:freeze({}),cost:allocation.retained});purpose=createRecordedRunPurpose({ownerSignal:controller.signal,isOwnerCurrent:current,isCandidateCurrent:current});
  const record={body,members,purpose,ledger:parent.ledger,allocationCounts:allocation.bounds,key:parent.key,origin:'AUTOMATIC-SELECTED-PRIMER-TRACKS'},heldParent=parentHeld,heldControl=parentControl,heldPayload=payloadPin,heldPin=controlPin;body=null;members=null;payloadPin=null;controlPin=null;
  const cleanup=()=>{record.body=null;record.members=null;record.key=null;selection=null;tracks=null;result=null;candidate=null;gateCurrent=null;gateSubscribe=null;detach?.();detach=null;sourceSignal.removeEventListener('abort',stop);publicationSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);descriptor=null;isCurrent=null;schedule=null;parentHeld=null;parentControl=null;heldParent.release();heldControl.release();heldPayload.release();heldPin.release();};
  const first=purpose.commit(cleanup);if(!first){record.body=null;record.members=null;payloadPin=heldPayload;controlPin=heldPin;throw abort();}const app=purpose.retain(),scene=purpose.retain();if(!app||!scene){app?.release();scene?.release();first.release();throw abort();}
  const packet={output:makeHolder(record,first),app:makeHolder(record,app),scene:makeHolder(record,scene)};for(const holder of Object.values(packet))records.set(holder,record);transferred=true;return freeze(packet);
 }finally{work?.return();work=null;if(!transferred){stop();body=null;members=null;selection=null;tracks=null;result=null;candidate=null;gateCurrent=null;gateSubscribe=null;detach?.();detach=null;sourceSignal.removeEventListener('abort',stop);publicationSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);descriptor=null;isCurrent=null;schedule=null;payloadPin?.release();controlPin?.release();parentHeld?.release();parentHeld=null;parentControl?.release();parentControl=null;}finish(payloadTicket);finish(controlTicket);claim?.finish();claim=null;}
}
