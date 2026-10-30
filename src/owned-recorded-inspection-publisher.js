import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import {createRecordedRunPurpose} from '../shared/recorded-run-purpose.js';
import {readOwnedPrivateRunConsumerOwner,readOwnedWorkspaceRun,readOwnedPrivateWorkingRun,readOwnedPrivateCurrentRun,readOwnedCurrentNavigationBodySource,readOwnedWorkspaceHistorySource,readOwnedPrivateWorkspaceHistorySource} from './owned-workspace-publication.js';
import {prepareOwnedSavedRunSession,prepareOwnedPrivateWorkingRunSession,prepareOwnedPrivateCurrentRunSession,prepareOwnedHistoricalRunSession,prepareOwnedRecoveredRunSession,prepareOwnedPrivateAppPurposeSession,prepareOwnedResearchReadIndex} from './owned-recorded-run-session.js';
import {prepareOwnedHistoricalWorkspace,prepareOwnedPrivateHistoricalWorkspace} from './owned-historical-workspace.js';
import {readNativeComputationRun} from './owned-computation-run-source.js';
import {prepareOwnedRecoveredRunManifest} from './owned-recovered-run-manifest.js';
import {prepareOwnedPrivateWorkingRun} from './owned-private-working-run.js';
import {prepareOwnedPrivateRunSource,prepareOwnedPrivateRunAppPurpose} from './owned-private-run-source.js';
import {prepareOwnedRecordedInspectionCandidate} from './owned-recorded-inspection-candidate.js';
import {prepareOwnedRecordedRunDerivatives} from './owned-recorded-run-derivatives.js';
import {prepareOwnedRecordedDisplayDerivatives} from './owned-recorded-live-derivatives.js';
import {hasOwnedRecordedDisplayOrigin,readOwnedRecordedDisplayState} from './owned-recorded-display-state.js';
import {prepareOwnedRecordedGeometrySlot} from './owned-recorded-geometry-slot.js';
import {isOwnedRecordedDisplayReadRetirement} from './owned-recorded-display-cache.js';
import {workspaceFieldStore as store} from './workspace-field-owner.js';

const freeze=Object.freeze,displays=new WeakMap(),rendererLeases=new WeakMap(),geometryClaims=new WeakMap(),presentedPanels=new WeakSet(),presentedAppConsumers=new WeakSet(),publishers=new WeakSet();
export function isOwnedRecordedInspectionPublisher(value){return publishers.has(value);}
export function isOwnedRecordedInspectionRenderer(lease,surface){return rendererLeases.get(lease)===surface;}
// A layout presentation flag alone cannot distinguish two roots which render
// before either commits. Claim the preheld original once, even before layout.
// An abandoned claim is NOT a cleanup ACK; another root admits its own lease.
export function claimOwnedRecordedInitialGeometry(lease,surface,consumerOwner){
 if(!['app','scene'].includes(surface)||typeof consumerOwner!=='symbol')throw TypeError('Exact geometry surface and primitive consumer required.');
 if(!isOwnedRecordedInspectionRenderer(lease,surface))return null;
 const claim=geometryClaims.get(lease);if(!claim?.geometry?.isCurrent()||claim.owner!==null&&claim.owner!==consumerOwner)return null;
 claim.owner=consumerOwner;return claim.geometry;
}
export function acknowledgeOwnedRecordedPanelPresentation(lease){if(!isOwnedRecordedInspectionRenderer(lease,'panel'))throw TypeError('Exact original panel consumer required.');presentedPanels.add(lease);}
export function acknowledgeOwnedRecordedAppPresentation(lease,surface){if(!['app','scene'].includes(surface)||!isOwnedRecordedInspectionRenderer(lease,surface))throw TypeError('Exact original App or scene consumer required.');presentedAppConsumers.add(lease);}
// Typed lookup of PREHELD consumers, not a holder/source registrar. This is ready
// before synchronous canonical subscribers can render the original result JSX.
export function readOwnedRecordedInspectionRenderers(value){const request=displays.get(value);return request?.committed&&!request.closed&&request.purpose.isCurrent()?request.renderers:null;}
export function readOwnedRecordedInspectionDerivative(value){const request=displays.get(value);return request?.committed&&!request.closed&&request.purpose.isCurrent()?request.scene:null;}
export function readOwnedRecordedInspectionGeometry(value){const request=displays.get(value);return request?.committed&&!request.closed&&request.purpose.isCurrent()?request.geometry:null;}
export function readOwnedRecordedInspectionDisplay(value){const request=displays.get(value);return request?.committed&&!request.closed&&request.purpose.isCurrent()?request.display:null;}
const abort=()=>new DOMException('Recorded inspection request retired.','AbortError');
const unavailable=()=>Object.assign(Error('Original recorded inspection source is unavailable. The current draft and previous inspection are retained.'),{name:'UnpreparableInputError'});
function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}
function wait(value,signal){const promise=Promise.resolve(value);if(signal.aborted){promise.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}

// The UI prewarms one panel control slot before enabling Inspect. Source payload,
// derived presentations and actual renderer consumers require their own grants.
export async function prepareOwnedRecordedInspectionPublisher({workspace,publicationOwner,panel,signal,readDisplay,geometrySlots=false}={}){
 // Activate with the actual Main/Canvas cleanup hooks. Legacy callers retain
 // their original path until those independently owned surfaces are installed.
 if(typeof geometrySlots!=='boolean'||geometrySlots&&typeof readDisplay!=='function')throw TypeError('Geometry slots require an original display reader.');
 if(!['optimization','research'].includes(panel)||readDisplay!==undefined&&typeof readDisplay!=='function'||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Original panel and owner cancellation required.');
 let support=publicationOwner?.readRunInspectionSupport(workspace);if(!support)throw unavailable();
 const scope=support.scope,workspaceId=workspace.id,actorEpoch=store.actorVersion();support=null;workspace=null;publicationOwner=null;
 if(!store.actorAvailable(scope.actorId))throw abort();
 let ticket,pin,owner,controller,unsubscribeActor,requests,transferred=false,rootClosed=false,references=1,pending=null;
 const stop=()=>controller?.abort();
 const ownerCurrent=()=>!controller.signal.aborted&&store.actorAvailable(scope.actorId)&&store.actorVersion()===actorEpoch&&owner.isCurrent();
 const drop=()=>{if(--references)return;controller.abort();unsubscribeActor();signal?.removeEventListener('abort',stop);owner.retirementSignal.removeEventListener('abort',stop);owner.release();owner=null;pin.release();pin=null;};
 try{
  const envelope=estimateEvidenceEnvelope({intentUnits:workspaceId.length+panel.length,aliasCount:16});ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:envelope.reservation});
  if(signal)await wait(ticket.ready,signal);else await ticket.ready;
  if(signal?.aborted||!store.actorAvailable(scope.actorId)||store.actorVersion()!==actorEpoch)throw abort();
  pin=ticket.retainPhysical({token:freeze({}),cost:envelope.retainedCost});requests=new Set();owner=readOwnedPrivateRunConsumerOwner(scope,workspaceId);if(!owner)throw unavailable();
  controller=new AbortController();controller.signal.addEventListener('abort',()=>{for(const request of [...requests])request.cancel();});signal?.addEventListener('abort',stop,{once:true});owner.retirementSignal.addEventListener('abort',stop,{once:true});unsubscribeActor=store.subscribeActor(()=>{if(store.actorVersion()!==actorEpoch||!store.actorAvailable(scope.actorId))controller.abort();});
  if(signal?.aborted||owner.retirementSignal.aborted||!ownerCurrent())throw abort();

  async function prepare(build,{owner:presentationOwner,isCurrent,readOnly=false,signal:candidateSignal,consumerOwner=presentationOwner}={}){
   if(candidateSignal!==undefined&&!(candidateSignal instanceof AbortSignal)||consumerOwner!==presentationOwner&&typeof consumerOwner!=='symbol')throw TypeError('Exact pending inspection signal and primitive consumer cohort required.');
   if(rootClosed||!ownerCurrent()||typeof isCurrent!=='function'||!presentationOwner||!Object.isFrozen(presentationOwner))throw abort();
   pending?.cancel();
   const request={consumerOwner,purpose:null,value:null,session:null,candidate:null,targets:null,presentation:null,scene:null,geometry:null,display:null,upstream:[],fork:null,closed:false,ready:false,committed:false,cancel:null,entry:null,selection:null,panelHold:null,appHold:null,unsubscribePanel:null,unsubscribeApp:null};requests.add(request);references++;pending=request;
   const candidateCurrent=()=>{if(rootClosed||pending!==request||candidateSignal?.aborted)return false;let allowed=false;try{allowed=isCurrent()===true&&ownerCurrent();}catch{}return allowed&&!rootClosed&&pending===request&&!candidateSignal?.aborted;};
   request.purpose=createRecordedRunPurpose({ownerSignal:controller.signal,isOwnerCurrent:ownerCurrent,isCandidateCurrent:candidateCurrent});request.dataPurpose=request.purpose;
   const options={scope,owner:presentationOwner,isCurrent:request.purpose.isCurrent,signal:request.purpose.signal,readOnly};
   function cleanup(){if(request.closed)return;request.closed=true;candidateSignal?.removeEventListener('abort',cancelCandidate);request.unsubscribePanel?.();request.unsubscribeApp?.();request.unsubscribePanel=null;request.unsubscribeApp=null;request.entry=null;request.consumerOwner=null;request.selection=null;request.renderers=null;request.panelHold=null;request.appHold=null;displays.delete(request.value);request.value=null;build=null;isCurrent=null;request.presentation?.release();request.presentation=null;request.display=null;if(request.geometry){request.geometry.retire();request.geometry.acknowledgeUnmount('app');request.geometry.acknowledgeUnmount('scene');request.geometry=null;}else request.scene?.release();request.scene=null;request.targets?.release();request.targets=null;request.candidate?.release();request.candidate=null;request.session?.retirementSignal.removeEventListener('abort',request.cancel);request.session?.release();request.session=null;for(let index=request.upstream.length-1;index>=0;index--)request.upstream[index].release();request.upstream.length=0;request.fork=null;request.dataPurpose=null;requests.delete(request);if(pending===request)pending=null;drop();}
   request.cancel=()=>{if(request.closed)return;if(request.committed){
    // Permission retirement is immediate. Physical backing still belongs to
    // independent renderer holders until their actual cleanup acknowledgement.
    if(request.revoking)return;if(!request.purpose.isCurrent()||request.session?.isCurrent()!==true){request.revoking=true;try{request.purpose.retire();if(request.entry)store.releaseTransient(request.entry,request.value);if(request.selection)store.releaseRecordedSelection(request.selection);reconcile();}finally{request.revoking=false;}}return;
   }request.purpose.cancelPending();if(request.ready)cleanup();};
   function reconcile(){
    if(!request.committed)return;
    if(request.panelHold&&store.value(request.entry)!==request.value){const hold=request.panelHold;request.panelHold=null;hold.release();}
    if(request.appHold&&store.recordedSelection()?.value!==request.value){const hold=request.appHold;request.appHold=null;hold.release();}
   }
   function rendererHold(holder,surface){
    if(!holder)return null;let captured=request,held=holder,geometry=null;
    if(request.geometry&&surface!=='panel'){geometry=request.geometry.capture(request.geometry.snapshot(),surface,Symbol(surface));if(!geometry){holder.release();return null;}}
    const lease=freeze({surface,get geometry(){return geometry;},retirementSignal:request.purpose.signal,get value(){return captured&&held.isCurrent()?captured.value:null;},isCurrent:()=>!!captured&&held.isCurrent(),release(){if(!captured)return;captured=null;const previous=held;held=null;const previousGeometry=geometry;geometry=null;geometryClaims.delete(lease);previousGeometry?.release();previous.release();}});rendererLeases.set(lease,surface);if(geometry)geometryClaims.set(lease,{owner:null,geometry});return lease;
   }
   function commit(entry,expectedReceipt){
    if(request.closed||request.committed||!request.ready||!candidateCurrent()||!request.candidate.isCurrent())return null;
    let stage=store.prepareRecordedInspection(entry,request.candidate.token,expectedReceipt);if(!stage)return null;
    // All holders exist BEFORE canonical publication and subscriber callbacks.
    // They are cleanup ACKs, not React batching or a claim that DOM cleaned up.
    let canonical,panelRenderer,appRenderer,sceneRenderer,appCanonical,published=false;
    try{
     if(!candidateCurrent()||request.fork&&!request.fork.commit())return null;
     canonical=request.purpose.commit(cleanup);if(!canonical)return null;if(request.geometry&&!request.geometry.publish())return null;candidateSignal?.removeEventListener('abort',cancelCandidate);
     panelRenderer=rendererHold(request.purpose.retain(),'panel');
     const changesApp=!request.panelOnly&&request.value.manifest?.workspaceId===workspaceId;
     if(changesApp){appCanonical=request.purpose.retain();appRenderer=rendererHold(request.purpose.retain(),'app');sceneRenderer=rendererHold(request.purpose.retain(),'scene');}
     if(!panelRenderer||changesApp&&(!appCanonical||!appRenderer||!sceneRenderer))return null;
     request.entry=entry;request.panelHold=canonical;request.appHold=appCanonical;request.committed=true;
     request.unsubscribePanel=store.subscribe(entry,reconcile);request.unsubscribeApp=store.subscribeRecordedSelection(reconcile);
     request.renderers=freeze({panelRenderer,appRenderer:appRenderer??null,sceneRenderer:sceneRenderer??null});displays.set(request.value,request);
     const result=stage.commit();stage=null;if(!result)return null;
     request.selection=result.selection;published=true;if(pending===request)pending=null;
     request.session.completePublication();reconcile();
     return freeze({receipt:result.receipt,appChanged:result.appChanged,notificationError:result.notificationError,panelRenderer,appRenderer:appRenderer??null,sceneRenderer:sceneRenderer??null});
    }finally{
     stage?.cancel();if(!published){request.purpose.retire();request.unsubscribePanel?.();request.unsubscribeApp?.();request.unsubscribePanel=null;request.unsubscribeApp=null;request.panelHold=null;request.appHold=null;canonical?.release();appCanonical?.release();panelRenderer?.release();appRenderer?.release();sceneRenderer?.release();if(!canonical)cleanup();}
    }
   }
   function commitApp(expectedReceipt=store.recordedSelection()?.receipt??null){
    if(!request.appOnlyEligible||request.closed||request.committed||!request.ready||!candidateCurrent()||!request.candidate.isCurrent())return null;
    let stage=store.prepareRecordedAppInspection(request.candidate.token,expectedReceipt);if(!stage)return null;
    let canonical,appRenderer,sceneRenderer,published=false;
    try{
     if(!candidateCurrent()||request.fork&&!request.fork.commit())return null;
     canonical=request.purpose.commit(cleanup);if(!canonical)return null;if(request.geometry&&!request.geometry.publish())return null;candidateSignal?.removeEventListener('abort',cancelCandidate);
     appRenderer=rendererHold(request.purpose.retain(),'app');sceneRenderer=rendererHold(request.purpose.retain(),'scene');if(!appRenderer||!sceneRenderer)return null;
     request.appHold=canonical;request.committed=true;request.unsubscribeApp=store.subscribeRecordedSelection(reconcile);
     request.renderers=freeze({panelRenderer:null,appRenderer,sceneRenderer});displays.set(request.value,request);
     const result=stage.commit();stage=null;if(!result)return null;
     request.selection=result.selection;published=true;if(pending===request)pending=null;request.session.completePublication();reconcile();
     return freeze({receipt:result.receipt,appChanged:true,notificationError:result.notificationError,panelRenderer:null,appRenderer,sceneRenderer});
    }finally{
     stage?.cancel();if(!published){request.purpose.retire();request.unsubscribeApp?.();request.unsubscribeApp=null;request.appHold=null;canonical?.release();appRenderer?.release();sceneRenderer?.release();if(!canonical)cleanup();}
    }
   }
   const cancelCandidate=()=>request.cancel();candidateSignal?.addEventListener('abort',cancelCandidate,{once:true});if(candidateSignal?.aborted){request.purpose.cancelPending();cleanup();throw abort();}
   try{
    request.session=await build(options,request);build=null;request.session.retirementSignal.addEventListener('abort',request.cancel,{once:true});if(!candidateCurrent())throw abort();request.value=request.session.value;
    if(request.value.kind==='motif')request.targets=await prepareOwnedRecordedRunDerivatives(request.value,{scope,isCurrent:request.purpose.isCurrent,signal:request.purpose.signal});
    if(readDisplay!==undefined&&!request.panelOnly&&request.value.manifest?.workspaceId===workspaceId){
     const attempted=new WeakSet(),retiredReads=new WeakSet();
     for(;;){
      let display;
      try{display=await wait(readDisplay({scope,signal:request.purpose.signal,isCurrent:request.purpose.isCurrent}),request.purpose.signal);}
      catch(error){if(!candidateCurrent()||request.purpose.signal.aborted||!isOwnedRecordedDisplayReadRetirement(error,scope)||retiredReads.has(error))throw error;retiredReads.add(error);await wait(new Promise(resolve=>setTimeout(resolve,0)),request.purpose.signal);continue;}
      if(!candidateCurrent())throw abort();
      const original=hasOwnedRecordedDisplayOrigin(display,scope);if(original&&attempted.has(display))throw unavailable();if(original)attempted.add(display);
      try{
       // The callback supplies intent, not source authority. Every new attempt
       // still validates both genuine parents and pays the original admission.
       request.scene=await prepareOwnedRecordedDisplayDerivatives(request.value,display,{scope,signal:request.purpose.signal,isCurrent:request.purpose.isCurrent});request.display=display;if(!candidateCurrent())throw abort();
       // The metadata wait can cross the same authentic head retirement as
       // the H build. Transfer only on success; failed attempts stay ours.
       if(geometrySlots){request.geometry=await prepareOwnedRecordedGeometrySlot(request.scene,request.value,display,{scope,isCurrent:request.purpose.isCurrent,signal:request.purpose.signal});request.scene=null;}
       break;
      }catch(error){
       request.scene?.release();request.scene=null;request.display=null;
       // Only a genuinely retired display may be rebased. Budget refusal,
       // malformed DTOs, cancelled input and revoked owners never retry.
       if(!original||!['AbortError','UnpreparableInputError'].includes(error?.name)||!candidateCurrent()||request.purpose.signal.aborted||readOwnedRecordedDisplayState(display,scope))throw error;
       await wait(new Promise(resolve=>setTimeout(resolve,0)),request.purpose.signal);
      }
     }
    }
    request.candidate=await prepareOwnedRecordedInspectionCandidate(request.value,{scope,isCurrent:candidateCurrent,signal:request.purpose.signal});if(!candidateCurrent())throw abort();
    // Rendering admission and exact consumer ACK wiring are completed by the
    // publisher's commit stage; callers cannot register a substitute DTO.
    request.ready=true;const current=()=>!request.closed&&request.purpose.isCurrent()&&request.session.isCurrent()&&(request.committed||request.candidate.isCurrent());
    return freeze({get value(){return current()?request.value:null;},isCurrent:current,cancel:request.cancel,commit,commitApp});
   }catch(error){request.purpose.cancelPending();cleanup();throw error;}
  }

  const api=freeze({scope,panel,workspaceId,retirementSignal:controller.signal,isCurrent:()=>!rootClosed&&ownerCurrent(),
   ownsWorkspaceSource(source){return !rootClosed&&ownerCurrent()&&!!(readOwnedWorkspaceHistorySource(source,scope)||readOwnedPrivateWorkspaceHistorySource(source,scope)||readOwnedCurrentNavigationBodySource(source,scope));},
   // Call only after the actual original panel committed this canonical view.
   // Superseded render attempts never reached their own hook cleanup. A newer
   // canonical pointer conservatively defers ACK until its real React commit.
   acknowledgePanelRender(owner,entry,value,consumerOwner=owner){if(!entry||store.value(entry)!==value)return false;for(const request of requests)if(request.committed&&!request.closed&&request.entry===entry&&request.consumerOwner===consumerOwner&&request.value?.owner===owner&&request.value!==value&&!presentedPanels.has(request.renderers?.panelRenderer))request.renderers?.panelRenderer.release();return true;},
   // Policy teardown acknowledges only never-presented consumers in its exact
   // primitive cohort. Presented panels own their real subtree cleanup ACK.
   // App, scene, snapshot and export consumers are independent and untouched.
   acknowledgePanelUnmount(owner,entry,consumerOwner=owner){for(const request of requests)if(request.committed&&!request.closed&&request.entry===entry&&request.consumerOwner===consumerOwner&&request.value?.owner===owner&&!presentedPanels.has(request.renderers?.panelRenderer))request.renderers?.panelRenderer.release();},
   // Only an actual committed App/scene view may acknowledge skipped renders.
   // A canonical replacement alone never acknowledges a presented consumer.
   acknowledgeAppRender(value,surface='app'){if(!['app','scene'].includes(surface))throw TypeError('Exact App or scene consumer required.');if((store.recordedSelection()?.value??null)!==value)return false;for(const request of requests){const lease=request.renderers?.[surface==='app'?'appRenderer':'sceneRenderer'];if(request.committed&&!request.closed&&request.value!==value&&lease&&!presentedAppConsumers.has(lease))lease.release();}return true;},
   acknowledgeAppUnmount(surface='app'){if(!['app','scene'].includes(surface))throw TypeError('Exact App or scene consumer required.');for(const request of requests){const lease=request.renderers?.[surface==='app'?'appRenderer':'sceneRenderer'];if(request.committed&&!request.closed&&lease&&!presentedAppConsumers.has(lease))lease.release();}},
   cancelPending(){pending?.cancel();},
   prepareSaved(row,source,options){return prepare(async(config,request)=>{if(readOwnedWorkspaceRun(row,source,scope))return prepareOwnedSavedRunSession(row,source,config);if(!readOwnedPrivateWorkingRun(row,source,scope)){if(readOwnedCurrentNavigationBodySource(source,scope)&&readOwnedPrivateCurrentRun(row,source,scope))return prepareOwnedPrivateCurrentRunSession(row,source,config);throw unavailable();}const original=await prepareOwnedPrivateWorkingRun(row,source,config);request.upstream.push(original);return prepareOwnedPrivateWorkingRunSession(original.row,config);},options);},
   prepareHistory(source,historyIndex,index,options){return prepare(async(config,request)=>{const field=panel==='research'?'researchRuns':'analyses';if(!Number.isSafeInteger(index)||index<0)throw unavailable();let original;if(readOwnedWorkspaceHistorySource(source,scope))original=await prepareOwnedHistoricalWorkspace(source,historyIndex,config);else if(readOwnedPrivateWorkspaceHistorySource(source,scope))original=await prepareOwnedPrivateHistoricalWorkspace(source,historyIndex,config);else throw unavailable();request.upstream.push(original);const row=original.state[field]?.[index];if(!row)throw unavailable();return prepareOwnedHistoricalRunSession(row,original.state,source,historyIndex,config);},options);},
   prepareRecovered(runId,options){return prepare(async(config,request)=>{const native=await readNativeComputationRun({workspaceId,runId,...config});request.upstream.push(native);const restored=await prepareOwnedRecoveredRunManifest(native.snapshot,config);request.upstream.push(restored);return prepareOwnedRecoveredRunSession(restored.manifest,restored.result,config);},options);},
   prepareReadIndex(value,readIndex,options){return prepare(async(config,request)=>{const original=displays.get(value);if(panel!=='research'||!original||original.closed||original.value.owner!==config.owner||!original.purpose.isCurrent())throw unavailable();const dataPurpose=original.dataPurpose,hold=dataPurpose.retain();if(!hold)throw abort();request.upstream.push(hold);request.dataPurpose=dataPurpose;request.panelOnly=true;return prepareOwnedResearchReadIndex(value,readIndex,config);},options);},
   preparePrivate(kind,options){return prepare(async(config,request)=>{request.appOnlyEligible=true;const original=await prepareOwnedPrivateRunSource({workspaceId,panel,kind,...config});request.upstream.push(original);const fork=await prepareOwnedPrivateRunAppPurpose(original.manifest,original.result,{scope,signal:config.signal});request.upstream.push(fork);request.fork=fork;return prepareOwnedPrivateAppPurposeSession(fork,config);},options);},
   release(){if(rootClosed)return;rootClosed=true;pending?.cancel();readDisplay=null;drop();}
  });publishers.add(api);transferred=true;return api;
 }finally{finish(ticket);if(!transferred){controller?.abort();unsubscribeActor?.();signal?.removeEventListener('abort',stop);owner?.retirementSignal.removeEventListener('abort',stop);owner?.release();pin?.release();}}
}
