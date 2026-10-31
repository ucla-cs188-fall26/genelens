import {isOwnedAutomaticPublicationAdapter} from './owned-automatic-publication-bridge.js';
import {claimOwnedOriginalAutomaticFamily} from './owned-original-automatic-family.js';
import {constructAutomaticPublisherControl} from '../shared/automatic-presentation.js';
import {prepareAutomaticPublisherConstructionControl} from './automatic-presentation-control.js';
import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {readOwnedNavigationActorPurpose,readOwnedWorkspaceActorControlLedger,readOwnedWorkspaceActorControlSignal} from './owned-workspace-publication.js';
const controls=new WeakMap(),freeze=Object.freeze;
const abort=()=>new DOMException('Original Automatic publisher actor retired.','AbortError');
/** PRIVATE construction/control only. No Automatic result, callback graph,
 * sequence or output-queue backing is certified by this factory. UNACTIVATED. */
export async function prepareOwnedOriginalAutomaticPublisher({family,scope,workspaceId,signal,setPresentation,transition,readContext}={}){
 if(signal!==undefined&&!(signal instanceof AbortSignal)||typeof setPresentation!=='function'||typeof transition!=='function'||typeof readContext!=='function')throw TypeError('Original publisher callbacks and cancellation required.');
 let ledger=readOwnedWorkspaceActorControlLedger(scope,workspaceId);if(!ledger)throw abort();let constructionSourceSignal=readOwnedWorkspaceActorControlSignal(scope,workspaceId);if(!constructionSourceSignal)throw abort();
 const familyClaim=claimOwnedOriginalAutomaticFamily(family,scope,workspaceId);family=null;
 // Do not retain callback closure graphs across a queued construction grant.
 let callbacks=[new WeakRef(setPresentation),new WeakRef(transition),new WeakRef(readContext)];setPresentation=null;transition=null;readContext=null;
 const stopControl={signal:familyClaim.signal};let purpose=null,control=null,cap=null,record=null,remaining=3,transferred=false,pendingAbsences=0,deferredLast=null,releaseGeneration=null;
 const stop=()=>{cap?.retirePayload();record?.adapter?.retire();familyClaim.cancel();};signal?.addEventListener('abort',stop,{once:true});constructionSourceSignal.addEventListener('abort',stop,{once:true});if(signal?.aborted||constructionSourceSignal.aborted)stop();
 familyClaim.setCleanup(()=>{callbacks=null;});
 const current=()=>!stopControl.signal.aborted&&(purpose?purpose.isCurrent():familyClaim.isCurrent());
 const cleanup=()=>{familyClaim.release();constructionSourceSignal?.removeEventListener('abort',stop);constructionSourceSignal=null;cap=null;callbacks=null;const old=purpose;purpose=null;old?.retirementSignal.removeEventListener('abort',stop);old?.release();signal?.removeEventListener('abort',stop);signal=null;scope=null;ledger=null;};
 try{
  await familyClaim.waitForAdmission();if(!current())throw abort();
  control=await prepareAutomaticPublisherConstructionControl({ledger,ownerSignal:stopControl.signal,isOwnerCurrent:current,signal});
  if(!current())throw abort();
  purpose=readOwnedNavigationActorPurpose(scope,workspaceId);if(!purpose)throw abort();purpose.retirementSignal.addEventListener('abort',stop,{once:true});if(!current())throw abort();constructionSourceSignal.removeEventListener('abort',stop);constructionSourceSignal=null;
  let write=callbacks[0].deref(),defer=callbacks[1].deref(),context=callbacks[2].deref();callbacks=null;if(!write||!defer||!context)throw abort();
  // Original methods/maths/publication semantics; permission is independently
  // revoked before late callbacks can act under a successor actor/workspace.
  cap=constructAutomaticPublisherControl({setPresentation:(value,intent)=>{if(current())return record?.adapter?record.adapter.enqueue(value,intent):write?.(value);},transition:(value,intent)=>{if(current())return record?.adapter?record.adapter.defer(value,intent):defer?.(value);},readContext:()=>current()?context?.():null},current);
  const releaseCallbacks=()=>{write=null;defer=null;context=null;};
  const packet={origin:'PRIVATE-ORIGINAL-AUTOMATIC-PUBLISHER',sourceQualified:false,get publisher(){return current()?cap?.publisher??null:null;},isCurrent:current,retirementSignal:stopControl.signal,retire:stop};
  const finalize=()=>{if(remaining||pendingAbsences||!deferredLast)return;const last=deferredLast;deferredLast=null;releaseGeneration?.();releaseGeneration=null;releaseCallbacks();cleanup();if(record){record.cap=null;record.scope=null;record.pendingAbsence=null;record.adapter=null;record.bridgeClaim=null;record.write=null;record.defer=null;}record=null;control=null;last.release();};
  for(const kind of ['owner','app','scene']){let held=control[kind];packet[kind]=freeze({release(){if(!held)return;const old=held;held=null;if(--remaining===0){deferredLast=old;stop();finalize();}else old.release();}});}
  freeze(packet);record={scope,workspaceId,cap,current,adapter:null,bridgeClaim:null,write:value=>{if(current())return write?.(value);},defer:action=>{if(current())return defer?.(action);},signal:stopControl.signal,pendingAbsence:null,absenceAdmission:null,beginPending(cancel){
   pendingAbsences++;record.pendingAbsence=cancel;let held=true,done=null,resolve=null;
   const entry={get done(){return done;},async wait(){const prior=record.absenceAdmission;if(prior)await prior.done;if(!record.current()||record.pendingAbsence!==cancel||record.absenceAdmission)throw abort();done=new Promise(accept=>{resolve=accept;});record.absenceAdmission=entry;},finish(){if(!held)return;held=false;if(record.absenceAdmission===entry){record.absenceAdmission=null;const accept=resolve;resolve=null;done=null;accept?.();}if(record.pendingAbsence===cancel)record.pendingAbsence=null;pendingAbsences--;finalize();}};return entry;
  }};
  releaseGeneration=cap.publisher.subscribeScene(()=>record?.pendingAbsence?.());controls.set(packet,record);familyClaim.complete();transferred=true;return packet;
 }finally{if(!transferred){stop();cleanup();control?.owner.release();control?.app.release();control?.scene.release();}}
}
// Independently admitted, weak absence metadata; no original output backing.
export async function prepareOwnedOriginalAutomaticAbsence(value,{scope,signal}={}){
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original absence cancellation required.');
 let record=controls.get(value);if(!record||record.scope!==scope||!record.current())throw abort();
 const generation=record.cap?.absenceGeneration();if(generation===null||generation===undefined)throw abort();
 record.pendingAbsence?.();
 let weak=new WeakRef(value),pin=null,ticket=null,transferred=false,pendingCleanup=null;const ownerSignal=record.signal;value=null;
 const current=()=>{const owner=weak?.deref(),actual=owner&&controls.get(owner);return !signal?.aborted&&!!actual&&actual.scope===scope&&actual.current()&&actual.cap?.absenceGeneration()===generation;};
 const pending=new AbortController();let unsubscribe=null;const stop=()=>{pending.abort();const remove=unsubscribe;unsubscribe=null;remove?.();};ownerSignal.addEventListener('abort',stop,{once:true});signal?.addEventListener('abort',stop,{once:true});pendingCleanup=record.beginPending(stop);record=null;
 try{
  await pendingCleanup.wait();if(pending.signal.aborted||!current())throw abort();const envelope=estimateEvidenceEnvelope({intentUnits:0,aliasCount:12});
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});
  await new Promise((resolve,reject)=>{const cancel=()=>reject(abort());pending.signal.addEventListener('abort',cancel,{once:true});if(pending.signal.aborted)cancel();Promise.resolve(ticket.ready).then(value=>{pending.signal.removeEventListener('abort',cancel);resolve(value);},error=>{pending.signal.removeEventListener('abort',cancel);reject(error);});});
  if(!current())throw abort();pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});let held=true;
  let selected=weak.deref(),actual=selected&&controls.get(selected);if(!actual||!actual.current())throw abort();unsubscribe=actual.cap.publisher.subscribeScene(stop);selected=null;actual=null;if(!current())throw abort();
  const witness=freeze({isCurrent:()=>held&&!pending.signal.aborted&&current(),retirementSignal:pending.signal,release(){if(!held)return;held=false;stop();ownerSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);weak=null;scope=null;signal=null;const old=pin;pin=null;old.release();}});transferred=true;return witness;
 }finally{if(!transferred){stop();ownerSignal.removeEventListener('abort',stop);signal?.removeEventListener('abort',stop);weak=null;scope=null;pin?.release();}if(ticket){const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();ticket=null;}const completed=pendingCleanup;pendingCleanup=null;completed?.finish();}
}

// Genuine control reader, not result/body authority. A source bridge must also
// prove its exact original output ledger/membership and prehold that payload.
export function readOwnedOriginalAutomaticPublisher(value,scope){
 const record=controls.get(value);if(!record||record.scope!==scope||!record.current())return null;
 return Object.freeze({ledger:scope.ledger,workspaceId:record.workspaceId,retirementSignal:record.signal,isCurrent:record.current,publisher:record.cap.publisher,activeGeneration:(result,key)=>record.current()?record.cap?.activeGeneration(result,key)??null:null,primerPresentationContext:result=>record.current()?record.cap?.primerPresentationContext(result)??null:null,publishOwned:(result,status,adapter)=>{if(!record.current()||record.adapter!==adapter||!isOwnedAutomaticPublicationAdapter(adapter,value,scope))throw abort();return record.cap.publishOwned(result,status);},retirePayload:()=>record.cap?.retirePayload(),clearGeneration:(generation,adapter)=>{if(record.adapter!==adapter||!isOwnedAutomaticPublicationAdapter(adapter,value,scope))return false;return record.cap?.clearGeneration(generation)??false;},write:(state,adapter)=>{if(record.adapter!==adapter||!isOwnedAutomaticPublicationAdapter(adapter,value,scope))throw abort();return record.write?.(state);},defer:(action,adapter)=>{if(record.adapter!==adapter||!isOwnedAutomaticPublicationAdapter(adapter,value,scope))throw abort();return record.defer?.(action);},claimBridge(){if(!record.current()||record.bridgeClaim||record.adapter)throw abort();const claim=Object.freeze({});record.bridgeClaim=claim;return claim;},releaseBridgeClaim(claim){if(record.bridgeClaim===claim)record.bridgeClaim=null;},uninstall(adapter){if(record.adapter===adapter)record.adapter=null;},install(adapter){if(!record.current()||record.adapter||!isOwnedAutomaticPublicationAdapter(adapter,value,scope))throw abort();record.adapter=adapter;record.cap.requireOwned();}});
}
