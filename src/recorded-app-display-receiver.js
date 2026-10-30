import {readOwnedResumePresentation} from './owned-resume-presentation.js';
import {readOwnedRecordedDisplayState,readOwnedRecordedDisplayLocation} from './owned-recorded-display-state.js';
import {readOwnedPreparedNavigationDisplay} from './owned-navigation-display-intent.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';

const freeze=Object.freeze,displayReceipts=new WeakMap();
// Queue control is physical ownership only. It cannot read payloads or grant
// native/display permission; exact wrapper membership is minted by navigation.
export function hasOwnedRecordedQueueControl(receipt,value,scope){const record=displayReceipts.get(receipt);return !!record?.queueRetention&&isOwnedRecordedAppDisplayReceipt(receipt,value,scope);}
export function captureOwnedRecordedQueueCleanup(receipt,kind){return displayReceipts.get(receipt)?.captureQueue?.(kind)??null;}
export function isOwnedRecordedAppDisplayReceipt(receipt,value,scope){
 const record=displayReceipts.get(receipt);
 if(!record||record.scope!==scope||record.value!==value||record.phase==='retired'||!record.app||!record.scene||!record.pin)return false;
 try{if(record.owned()!==true)return false;const source=record.source;return !!source&&(source.isCurrent()||source.isPrepared?.()===true)&&displayReceipts.get(receipt)===record&&record.scope===scope&&record.value===value&&record.phase!=='retired'&&!!record.app&&!!record.scene&&!!record.pin;}catch{return false;}
}
const abort=()=>new DOMException('Recorded App display retired.','AbortError');
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}

// Actual typed display admission precedes React publication. The two fixed
// consumer slots are App and scene; neither subscriber notification nor a new
// render refunds a slot which has already been presented.
export function createRecordedAppDisplayReceiver({isCurrent,queueRetention=false}){
 if(typeof isCurrent!=='function')throw TypeError('Committed App owner required.');
 if(typeof queueRetention!=='boolean')throw TypeError('Explicit queue retention policy required.');
 let ownerCurrent=isCurrent;isCurrent=null;
 const receipts=new WeakMap(),pending=new Set();let retired=false,revoked=false;
 const current=()=>{if(retired||revoked)return false;try{if(ownerCurrent?.()===true&&!retired&&!revoked)return true;}catch{}revoked=true;return false;};
 function acquireRecordedDisplay(root,options){return acquire(root,options,'display');}
 function acquireResumePresentation(root,options){return acquire(root,options,'resume');}
 async function acquire(root,{scope,signal}={},family){
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('App display cancellation signal required.');
  let value=root?.value;root=null;
  let descriptor=family==='resume'?readOwnedResumePresentation(value,scope):readOwnedRecordedDisplayState(value,scope)??readOwnedPreparedNavigationDisplay(value,scope);if(!descriptor||!current())throw abort();
  // acquire captures the actual source reference synchronously, before either
  // its own wrapper grant or the receiver control grant can wait.
  const controller=new AbortController();let cancellationTicket=null;const stop=()=>{controller.abort();cancellationTicket?.release();};
  const sourceSignal=descriptor.retirementSignal;signal?.addEventListener('abort',stop,{once:true});sourceSignal.addEventListener('abort',stop,{once:true});if(signal?.aborted||sourceSignal.aborted)stop();
  let source=null,location=null,pin=null,ticket=null,transferred=false;
  let locationDescriptor=family==='display'?readOwnedRecordedDisplayLocation(value,scope):null,locationValue=locationDescriptor?.value??null;
  let locationPromise=locationDescriptor?.descriptor.acquire({signal:controller.signal})??Promise.resolve(null);locationDescriptor=null;
  let sourcePromise=descriptor.acquire({signal:controller.signal});descriptor=null;
  try{
   // Queue mode includes both fixed queue slots, exact-wrapper sidecar and
   // clearable-cell/cleanup callback controls before any wrapper is published.
   const queueControls=queueRetention&&family==='display';
   const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:queueControls?18:6});
   ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});cancellationTicket=ticket;if(controller.signal.aborted)ticket.release();
   // Always consume both outcomes, including abort/failure during the other
   // admission, so a late source grant cannot escape its cleanup owner.
   let results=await Promise.allSettled([sourcePromise,ticket.ready,locationPromise]);
   if(results[0].status==='fulfilled')source=results[0].value;
   if(results[2].status==='fulfilled')location=results[2].value;
   if(results[0].status==='rejected')throw results[0].reason;
   if(results[1].status==='rejected')throw results[1].reason;
   if(results[2].status==='rejected')throw results[2].reason;
   results=null;sourcePromise=null;locationPromise=null;
   if(controller.signal.aborted||!current()||!(source.isCurrent()||source.isPrepared?.()===true))throw abort();
   pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});
   const receipt=freeze({publish:()=>publish(receipt),abandon:()=>abandon(receipt)});
   const record={family,value,scope,owned:current,source,pin,phase:'pending',app:'unclaimed',scene:'unclaimed',locationSource:location,locationValue,locationSlot:location?'unclaimed':null,...(queueControls?{queueRetention:true,previewQueue:'unclaimed',localQueue:'unclaimed'}:{})};value=null;source=null;location=null;locationValue=null;pin=null;
   if(record.queueRetention)record.captureQueue=kind=>captureQueue(receipt,kind);
   receipts.set(receipt,record);displayReceipts.set(receipt,record);pending.add(receipt);transferred=true;return receipt;
  }finally{
   signal?.removeEventListener('abort',stop);sourceSignal.removeEventListener('abort',stop);cancellationTicket=null;descriptor=null;value=null;
   if(!transferred){controller.abort();if(source)source.release();else await sourcePromise?.then(held=>held.release(),()=>{});if(location)location.release();else await locationPromise?.then(held=>held?.release(),()=>{});locationValue=null;pin?.release();}
   finish(ticket);
  }
 }
 function drop(receipt,record){
  if(record.app||record.scene||record.previewQueue||record.localQueue)return;
  record.value=null;const source=record.source;record.source=null;source?.release();
  if(record.locationSlot)return;
  const location=record.locationSource;record.locationSource=null;record.locationValue=null;location?.release();
  pending.delete(receipt);receipts.delete(receipt);displayReceipts.delete(receipt);record.value=null;record.scope=null;record.owned=null;if(record.queueRetention)record.captureQueue=null;
  const pin=record.pin;record.pin=null;pin?.release();
 }
 function publish(receipt){const record=receipts.get(receipt);if(!record||record.phase!=='pending'||!current()||!record.source.isCurrent())return false;record.phase='published';return true;}
 function abandon(receipt,kind){if(kind!==undefined&&kind!=='app'&&kind!=='scene')throw TypeError('Exact App or scene cleanup required.');const record=receipts.get(receipt);if(!record)return;if(kind!==undefined){if(record[kind]==='unclaimed')record[kind]=null;drop(receipt,record);return;}record.phase='retired';if(record.locationSlot==='unclaimed')record.locationSlot=null;if(record.app==='unclaimed')record.app=null;if(record.scene==='unclaimed')record.scene=null;if(record.previewQueue==='unclaimed')record.previewQueue=null;if(record.localQueue==='unclaimed')record.localQueue=null;drop(receipt,record);}
 function captureQueue(receipt,kind){
  if(kind!=='preview'&&kind!=='local')throw TypeError('Exact navigation queue required.');
  const record=receipts.get(receipt),key=kind==='preview'?'previewQueue':'localQueue',other=kind==='preview'?'localQueue':'previewQueue';
  if(!record||record.phase!=='published'||record[key]!=='unclaimed'||!current()||!record.source?.isCurrent())return null;
  let held=record;
  const lease=freeze({release(){if(!held)return;const previous=held;held=null;previous[key]=null;drop(receipt,previous);}});
  record[key]=lease;if(record[other]==='unclaimed')record[other]=null;return lease;
 }
 function capture(receipt,kind){return captureConsumer(receipt,kind,'display');}
 function captureFamily(receipt,kind){return captureConsumer(receipt,kind,'resume');}
 function captureConsumer(receipt,kind,family){
  if(kind!=='app'&&kind!=='scene')throw TypeError('Exact App or scene consumer required.');
  const record=receipts.get(receipt);if(!record||record.family!==family||record.phase!=='published'||record[kind]!=='unclaimed'||!current()||!record.source.isCurrent())return null;
  let held=record,released=false;
  const lease=freeze({get value(){return held?.value??null;},get state(){return held?.source?.state??null;},get saved(){return held?.source?.saved??null;},get recovered(){return held?.source?.recovered??null;},isCurrent:()=>!released&&current()&&held?.source?.isCurrent()===true,release(){if(released)return;released=true;const previous=held;held=null;previous[kind]=null;drop(receipt,previous);}});
  record[kind]=lease;return lease;
 }

 function captureLocation(receipt){
  const record=receipts.get(receipt);if(!record||record.phase!=='published'||record.locationSlot!=='unclaimed'||!current()||!record.locationSource?.isCurrent())return null;
  let held=record;const lease=freeze({get value(){return held?.locationValue??null;},get location(){return held?.locationSource?.location??null;},isCurrent:()=>!!held&&current()&&held.locationSource?.isCurrent()===true,release(){if(!held)return;const previous=held;held=null;previous.locationSlot=null;drop(receipt,previous);}});record.locationSlot=lease;return lease;
 }
 function abandonLocation(receipt){const record=receipts.get(receipt);if(record?.locationSlot==='unclaimed'){record.locationSlot=null;drop(receipt,record);}}
 function isFamilyCurrent(receipt){const record=receipts.get(receipt);return !!record&&record.family==='resume'&&record.phase==='published'&&current()&&record.source?.isCurrent()===true;}
 function read(receipt){const record=receipts.get(receipt);return record&&record.family==='display'&&record.phase==='published'&&current()&&record.source?.isCurrent()?record.source.state:null;}
 function subscribe(receipt,listener){const record=receipts.get(receipt);if(!record?.source)return()=>{};const signal=record.source.retirementSignal;signal.addEventListener('abort',listener);return()=>signal.removeEventListener('abort',listener);}
 function retire(){if(retired)return;retired=true;ownerCurrent=null;for(const receipt of [...pending])abandon(receipt);pending.clear();}
 return freeze({acquireRecordedDisplay,acquireResumePresentation,capture,captureFamily,isFamilyCurrent,captureLocation,abandonLocation,read,subscribe,abandon,retire});
}
