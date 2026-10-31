import {AUTOMATIC_OUTPUT_PROTOCOL,automaticOutputConstructionWork} from '../shared/automatic-output-construction.js';
import {createRecordedRunPurpose} from '../shared/recorded-run-purpose.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {workspaceSourceReservation} from './owned-workspace-publication.js';
import {bindLocalResult} from '../shared/automatic-analysis.js';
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
export function createOwnedAutomaticOutputWorker({ledger,ownerSignal,isOwnerCurrent,onMessage,onError,onSettled=()=>{},schedule=()=>new Promise(resolve=>setTimeout(resolve,0))}={}){
 if(!(ownerSignal instanceof AbortSignal)||typeof isOwnerCurrent!=='function'||typeof onMessage!=='function'||typeof onError!=='function'||typeof onSettled!=='function'||typeof schedule!=='function')throw TypeError('Original Automatic owner and delegates required.');
 let worker=null,retired=false,faulted=false;const jobs=new Map(),purposes=new Set();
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
  const job=jobs.get(data?.id);if(!job||data.key!==job.key||data.outputAdmission?.protocol!==AUTOMATIC_OUTPUT_PROTOCOL||data.outputAdmission.nonce!==job.nonce)return;
  if(data.type==='automatic-output-discarded'){if(job.granted)return;closeJob(job,'worker-discarded');if(current())onMessage(freeze({id:job.id,key:job.key,cancelled:true}));return;}
  if(data.error){if(job.granted)return;closeJob(job,'worker-error');if(current())onMessage(freeze({id:job.id,key:job.key,error:data.error}));return;}
  if(data.type==='automatic-output-offer'){
   if(job.offered)return;job.offered=true;job.counts=countsOf(data.counts);
   if(!job.purpose.isCurrent()){worker.postMessage({type:'automatic-output-reject',protocol:AUTOMATIC_OUTPUT_PROTOCOL,id:job.id,key:job.key,nonce:job.nonce});return;}
   const bound=workspaceSourceReservation(job.counts);job.retainedCost=bound.retained;
   job.outputTicket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:bound.reservation});
   try{await wait(job.outputTicket.ready,job.purpose.signal);if(!job.purpose.isCurrent())throw abort();job.granted=true;worker.postMessage({type:'automatic-output-grant',protocol:AUTOMATIC_OUTPUT_PROTOCOL,id:job.id,key:job.key,nonce:job.nonce});}
   catch(error){if(!job.granted){finish(job.outputTicket);job.outputTicket=null;worker.postMessage({type:'automatic-output-reject',protocol:AUTOMATIC_OUTPUT_PROTOCOL,id:job.id,key:job.key,nonce:job.nonce});}if(error.name!=='AbortError')notify(error,job,'offer');}return;
  }
  if(data.type!=='automatic-output-body'||!job.granted||job.received)return;job.received=true;
  let body=data.result,members=new WeakSet(),pin,controlPin;data=null;
  try{
   if(!job.purpose.isCurrent())throw abort();
   job.work=automaticOutputConstructionWork(body,{freeze:true,isCurrent:()=>job.purpose.isCurrent(),onContainer:node=>members.add(node)});
   let actual;for(;;){const step=job.work.next();if(step.done){actual=step.value;break;}await wait(schedule(step.value),job.purpose.signal);}
   job.work=null;if(fields.some(key=>actual[key]!==job.counts[key]))throw Error('Original Automatic output census changed across its transfer.');
   pin=job.outputTicket.retainPhysical({token:freeze({}),cost:job.retainedCost});
   controlPin=job.controlTicket.retainPhysical({token:freeze({}),cost:job.envelope.retainedCost});
   const record={body,members,pin,controlPin,purpose:job.purpose,ledger,counts:actual,key:job.key,origin:'AUTOMATIC-WORKER-OUTPUT'};body=null;members=null;pin=null;controlPin=null;
   const first=job.purpose.commit(()=>{record.body=null;record.members=null;record.key=null;record.pin.release();record.controlPin.release();record.pin=null;record.controlPin=null;purposes.delete(record.purpose);});
   if(!first){record.body=null;record.members=null;record.pin.release();record.controlPin.release();throw abort();}
   const receipt=makeHolder(record,first);records.set(receipt,record);closeJob(job,'published');onMessage(freeze({id:job.id,key:job.key,output:receipt}));
  }catch(error){body=null;members=null;pin?.release();controlPin?.release();closeJob(job,error.name==='AbortError'?'main-discarded':'main-error');if(error.name!=='AbortError')notify(error,job,'main');}
 }
 return freeze({
  async dispatch({id,key,input,isCandidateCurrent}){
   if(!current()||faulted)throw abort();if(jobs.size)throw Error('Original Automatic Worker already has an active owned job.');if(!Number.isSafeInteger(id)||typeof key!=='string'||typeof isCandidateCurrent!=='function')throw TypeError('Exact original Automatic job required.');
   const nonce=crypto.randomUUID(),purpose=createRecordedRunPurpose({ownerSignal,isOwnerCurrent:current,isCandidateCurrent}),envelope=estimateEvidenceEnvelope({intentUnits:key.length+nonce.length,aliasCount:8});purposes.add(purpose);
   const job={id,key,input,nonce,purpose,envelope,dispatched:false,granted:false,offered:false,received:false};jobs.set(id,job);
   try{job.controlTicket=ledger.request({key:ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});await wait(job.controlTicket.ready,purpose.signal);if(!purpose.isCurrent())throw abort();ensureWorker();job.dispatched=true;worker.postMessage({id,key,input,outputAdmission:{protocol:AUTOMATIC_OUTPUT_PROTOCOL,nonce}});job.input=null;}
   catch(error){if(!job.dispatched){discard(job,'dispatch-error');purpose.retire();purposes.delete(purpose);}throw error;}
  },
  cancel(id){const job=jobs.get(id);if(!job)return false;job.purpose.cancelPending();if(job.dispatched)worker.postMessage({type:'cancel',id,nonce:job.nonce});else discard(job);return true;},
  retire:revoke,
  // After all native responses AND final consumer cleanup, the owning caller
  // may close this idle Worker. A queued-body/fatal job deliberately denies it.
  closeIdle(){if(jobs.size||purposes.size)return false;worker?.terminate();worker=null;ownerSignal.removeEventListener('abort',revoke);retired=true;return true;}
 });
}
function makeHolder(record,held,metadataPin=null){let live=true;return freeze({
 origin:record.origin,sourceQualified:false,counts:record.counts,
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
  const bounds=bindingBounds(parent.counts,revision.length),cost=workspaceSourceReservation(bounds);ticket=parent.ledger.request({key:parent.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:cost.reservation});await wait(ticket.ready,combined);if(!current())throw abort();
  body=bindLocalResult({result:source.result,key:parent.key},input,key);if(!body)throw abort();members=new WeakSet();work=automaticOutputConstructionWork(body,{freeze:true,isCurrent:current,onContainer:node=>members.add(node)});let counts;
  for(;;){const step=work.next();if(step.done){counts=step.value;break;}await wait(schedule(step.value),combined);}work=null;
  if(fields.some(field=>counts[field]>bounds[field]))throw Error('Original Automatic binding exceeded its admitted construction bound.');if(!current())throw abort();
  pin=ticket.retainPhysical({token:freeze({}),cost:cost.retained});purpose=createRecordedRunPurpose({ownerSignal:parent.purpose.signal,isOwnerCurrent:()=>source?.isCurrent()===true,isCandidateCurrent:current});
  const record={body,members,pin,purpose,ledger:parent.ledger,counts,key:parent.key,origin:'AUTOMATIC-BOUND-OUTPUT'},heldSource=source;body=null;members=null;pin=null;
  const first=purpose.commit(()=>{record.body=null;record.members=null;record.key=null;record.pin.release();record.pin=null;heldSource.release();source=null;});if(!first){record.body=null;record.members=null;record.pin.release();throw abort();}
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
