import {api} from './api.js';
import {applyAction} from '../shared/model.js';
import {browsingState} from '../shared/browsing.js';
import {readSelectionIntent} from '../shared/selection-intent.js';
import {captureWorkingTarget,resolveWorkingTarget} from '../shared/working-target.js';
import {retireDocumentOpenRead} from './document-open-read.js';
import {workspacePublicationScope,readOwnedWorkspaceNavigationSource,readOwnedCurrentNavigationBodySource} from './owned-workspace-publication.js';
import {prepareOwnedNavigationDisplayIntent,readOwnedNavigationParent,prepareOwnedNavigationLocation,prepareOwnedCurrentWorkspaceNavigationLocation} from './owned-navigation-display-intent.js';

import {prepareOwnedCurrentNavigationDisplayState} from './owned-recorded-display-state.js';
import {isOwnedRecordedAppDisplayReceipt,hasOwnedRecordedQueueControl} from './recorded-app-display-receiver.js';
import {isOwnedOriginalNavigationQueuePublication,isOwnedOriginalNavigationQueueHandler} from './owned-navigation-queue-frame.js';

const dispatchByController=new WeakMap(),preparedIntents=new WeakMap(),pendingByController=new WeakMap(),activeByController=new WeakMap();
const originalPublications=new WeakMap();
// Only the original typed producer below can mint wrapper membership. The
// sidecar contains no biological payload; freezing this newly constructed
// wrapper prevents later caller fields from piggybacking on its source hold.
function ownOriginalPublication(wrapper,scope,kind){
 if(!isOwnedRecordedAppDisplayReceipt(wrapper.recordedDisplayReceipt,wrapper.recordedDisplay,scope))throw retiredIntent();
 if(!hasOwnedRecordedQueueControl(wrapper.recordedDisplayReceipt,wrapper.recordedDisplay,scope))return wrapper;
 Object.freeze(wrapper);originalPublications.set(wrapper,Object.freeze({scope,kind,receipt:wrapper.recordedDisplayReceipt}));return wrapper;
}
export function readOwnedOriginalNavigationPublication(wrapper,scope){
 const entry=wrapper&&typeof wrapper==='object'?originalPublications.get(wrapper):null;
 return entry&&entry.scope===scope?entry:null;
}
function publishOriginalNavigationWrapper(wrapper,scope,kind,legacySetter,queuedSetter){
 const member=readOwnedOriginalNavigationPublication(wrapper,scope);
 if(!member){legacySetter(wrapper);return;}
 if(member.kind!==kind||!isOwnedOriginalNavigationQueueHandler(queuedSetter))throw unavailableIntent();
 const cell=queuedSetter(wrapper,scope);
 if(!isOwnedOriginalNavigationQueuePublication(cell,wrapper,scope))throw retiredIntent();
}
const retiredIntent=()=>new DOMException('Original navigation intent retired.','AbortError');
const unavailableIntent=()=>Object.assign(Error('Original owned navigation request unavailable.'),{name:'UnpreparableInputError'});
function retirePreparedNavigation(controller){const entry=controller&&pendingByController.get(controller);if(entry){pendingByController.delete(controller);entry.controller.abort();}}
// Only original controller preparation below mints membership. Request metadata
// is a fixed original literal, not a state/viewPatch DTO registration API.
export function readOwnedOriginalNavigationIntent(value,scope){
 const entry=value&&typeof value==='object'?preparedIntents.get(value):null;value=null;
 if(!entry||entry.scope!==scope||entry.claimed||!entry.current())return null;
 return Object.freeze({kind:entry.kind,get request(){return entry.request;},origin:entry.parent.origin,counts:entry.parent.counts,generation:entry.parent.generation,workspaceId:entry.parent.workspaceId,retirementSignal:entry.controller.signal,isCurrent:entry.current,isGenerationCurrent:entry.parent.isGenerationCurrent,acquire(options){if(entry.claimed||!entry.current())return Promise.reject(retiredIntent());entry.claimed=true;return entry.parent.acquire(options);},commit(value){if(entry.committed||!entry.current())return false;entry.committed=true;if(pendingByController.get(entry.key)===entry)pendingByController.delete(entry.key);entry.navigationValue=value;activeByController.set(entry.key,{value,scope:entry.scope});return true;},release(){entry.controller.abort();preparedIntents.delete(entry.value);if(pendingByController.get(entry.key)===entry)pendingByController.delete(entry.key);if(activeByController.get(entry.key)?.value===entry.navigationValue)activeByController.delete(entry.key);entry.request=null;entry.parent=null;entry.current=null;entry.key=null;}});
}

// Fresh render snapshots; all navigation authority and resources remain supplied.
export function createWorkspaceNavigation({work,user,state,historyIndex,selected,range,organisms,inspectionDocument,workRef,statusIdentity,loadGeneration,navigationPreviewRef,workingTargets,selectionIntent,viewRef,viewDirty,viewTimer,gestureSamples,documentOpenRead,sourceIntentContextOwned=false,readCommittedDraftAcceptance,action,accept,publicationOwner,acquireRecordedDisplay,enqueueRecordedPreview,enqueueRecordedLocal,refreshList,fail,setNavigationPreview,setLocalBrowse,setView,setStream,setSelected,setHover,setLensOpen,setRange,setBusy,setMatches,setSearch,setReplayView,setNotice}){
  function prepareRecordedIntent(m,kind,loadRead=null){
    const loading=kind==='load-preview'&&loadRead&&documentOpenRead?.current===loadRead&&loadRead.isCurrent(),requestWorkspaceId=loading?workRef.current?.id:work.id;
    if(kind==='load-preview'&&!loading||historyIndex!==null||readCommittedDraftAcceptance()?.historyIndex!==null||workRef.current?.id!==requestWorkspaceId||statusIdentity.current?.userId!==user?.id)return Promise.reject(retiredIntent());
    // Actual App supplies its publication controller, not the private native
    // owner. Treat bridge scope as a hint only: independently revalidate body
    // and scope in the original private WeakMap, never trust caller descriptor.
    const active=activeByController.get(navigationPreviewRef),scope=publicationOwner?.readNavigationSupport?.(workRef.current)?.scope??workspacePublicationScope(publicationOwner)??active?.scope,parent=readOwnedWorkspaceNavigationSource(workRef.current,scope)??readOwnedNavigationParent(active?.value,workRef.current,scope)??readOwnedCurrentNavigationBodySource(workRef.current,scope);if(!parent)return Promise.reject(unavailableIntent());
    const genome=kind==='working-clear'?null:m.genome||state.genome,chrom=kind==='working-clear'?null:m.chrom,start=kind==='working-clear'?null:m.start,end=kind==='working-clear'?null:m.end;
    // The actual original producers supply scalar coordinates. Arbitrary raw
    // viewPatch/object coercion remains the unchanged ordinary path; it never
    // borrows this fixed-literal producer's source authority.
    if([genome,chrom,start,end,...(loading?[m.span]:[])].some(value=>value!==null&&(typeof value==='object'||typeof value==='function')))return Promise.reject(unavailableIntent());
    retirePreparedNavigation(navigationPreviewRef);if(!loading)retireDocumentOpenRead(documentOpenRead);
    const controller=new AbortController(),value=Object.freeze({}),workspaceId=requestWorkspaceId,actor=user.id,entry={value,key:navigationPreviewRef,scope,parent,kind,request:Object.freeze({genome,chrom,start,end,...(loading?{span:m.span}:{})}),controller,claimed:false,current:null};
    entry.current=()=>{if(controller.signal.aborted)return false;const ready=pendingByController.get(navigationPreviewRef)===entry&&workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor&&readCommittedDraftAcceptance()?.historyIndex===null&&(!loading||documentOpenRead?.current===loadRead&&loadRead.isCurrent());if(!ready)controller.abort();return ready&&!controller.signal.aborted;};
    pendingByController.set(navigationPreviewRef,entry);preparedIntents.set(value,entry);
    return prepareOwnedNavigationDisplayIntent(value,{scope}).catch(error=>{controller.abort();preparedIntents.delete(value);if(pendingByController.get(navigationPreviewRef)===entry)pendingByController.delete(navigationPreviewRef);entry.request=null;entry.parent=null;entry.current=null;throw error;});
  }
  // Source-only preparation. No POST, generation advance or UI publication.
  // Eventual activation must prehold actual renderer ACKs and consume this exact
  // request rather than re-entering ordinary navigate and canceling its nonce.
  const prepareRecordedBrowseIntent=m=>prepareRecordedIntent(m,'browse');
  const prepareRecordedFrameGeneIntent=m=>prepareRecordedIntent(m,'frame-gene-browse');
  function previewNavigation(generation, payload, type='load', preserveSelection=false) {
    retirePreparedNavigation(navigationPreviewRef);
    if(type==='browse'&&!state.browsingReference)workingTargets.current.set(workRef.current.id,captureWorkingTarget(workRef.current,user?.id,selected,range,{strand:viewRef.current?.strand??'+'}));
    navigationPreviewRef.current?.recordedDisplayReceipt?.abandon();
    const preview = { generation, workspaceId: workRef.current.id,
      state: applyAction(workRef.current.state, { type, payload }) };
    navigationPreviewRef.current = preview;
    setNavigationPreview(preview);
    viewRef.current = preview.state.view;
    setView(preview.state.view);
    setStream(null);
    if(!preserveSelection)setSelected(null);
    setHover(null);
    setLensOpen(false);
    if(type!=='browse')setRange({ start: 0, end: 0 });
  }
  function finishNavigation(generation, failed = false, localState=null,preserveSelection=false,ownedFinal=null,ownedFinalScope=null) {
    if (generation !== loadGeneration.current) return;
    if(statusIdentity.current?.userId!==user?.id)return;
    const preview=navigationPreviewRef.current;
    if(!preview||preview.generation!==generation||preview.workspaceId!==workRef.current?.id)return;
    navigationPreviewRef.current = null;
    setNavigationPreview(null);
    preview.recordedDisplayReceipt?.abandon();
    setBusy("");
    if(readCommittedDraftAcceptance()?.historyIndex!==historyIndex)return;
    if (failed) viewDirty.current = false;
    const destination=localState||workRef.current.state;
    if(!failed){const local={workspaceId:workRef.current.id,location:destination.browseLocation||null,...(ownedFinal||{})};if(ownedFinal)publishOriginalNavigationWrapper(ownOriginalPublication(local,ownedFinalScope,'local'),ownedFinalScope,'local',setLocalBrowse,enqueueRecordedLocal);else setLocalBrowse(local);}
    const priorTarget=workingTargets.current.get(workRef.current.id);
    if(!preserveSelection&&priorTarget&&!browsingState(destination).browsingReference)restoreWorkingTarget();
    if (failed || !viewDirty.current) {
      viewRef.current = destination.view;
      setView(destination.view);
    } else action("view", viewRef.current).catch(() => {});
    setBusy("");
  }
  function restoreWorkingTarget(){
    const current=workRef.current;
    // Deferred navigation may still hold a live-era closure after the user
    // enters replay or changes account. Existing committed owner context wins.
    if(!current||readCommittedDraftAcceptance()?.historyIndex!==null||statusIdentity.current?.workspaceId!==current.id)return;
    const resolved=resolveWorkingTarget(workingTargets.current.get(current.id),current,statusIdentity.current?.userId);
    if(resolved.status==='absent')return;
    workingTargets.current.set(current.id,resolved);
    if(resolved.status!=='available'){setRange({start:0,end:0});setSelected(null);setLensOpen(false);setNotice(resolved.reason);return;}
    setRange(resolved.range);setSelected(resolved.selected);
  }
  async function loadRegion(genome, chrom, start, end, span = end - start, onLoaded) {
    if(historyIndex!==null){setNotice('Return to the current revision before opening a sequence.');return;}
    if(readCommittedDraftAcceptance()?.historyIndex!==null||statusIdentity.current?.userId!==user?.id)return;
    retirePreparedNavigation(navigationPreviewRef);retireDocumentOpenRead(documentOpenRead);
    const controller=new AbortController();
    const actor=user?.id;let owner=workRef.current?.id,generation=++loadGeneration.current;
    const active=()=>!controller.signal.aborted&&generation===loadGeneration.current&&workRef.current?.id===owner&&statusIdentity.current?.userId===actor&&readCommittedDraftAcceptance()?.historyIndex===null;
    const read={controller,isCurrent:active};if(documentOpenRead)documentOpenRead.current=read;
    let auxiliaryStarted=false,recordedRoot=null,recordedReceipt=null,finalRoot=null,finalReceipt=null,recordedLocation=null,finalPublished=false,finalPreparation=null,retireFinalPreparation=null;
    try{
    // Opening an editable reference is deliberate, but must not replace another construct.
    if(workRef.current?.state.sequence.length||workRef.current?.owner!==actor&&workRef.current?.roles?.[actor]==='viewer'){
      const body={name:`${chrom}:${Math.round(start)+1}–${Math.round(end)} working construct`};
      let created;
      try{
        created=publicationOwner?await publicationOwner.readDocumentBirth(body,{isCurrent:active,canPublish:active}):await api('/workspaces',body);
        if(!active())return;
        accept(created);
        // This accepted, owned workspace handoff intentionally advances the same
        // navigation intent once. No asynchronous gap may claim a newer intent.
        owner=created.id;generation=loadGeneration.current;
        await refreshList();if(!active())return;
      }finally{if(created)publicationOwner?.releaseDocumentResponse(created);}
    }
    clearTimeout(viewTimer.current);
    gestureSamples.current = [];
    viewDirty.current = false;
    const destinationView = { center: (start + end) / 2, span, sceneLevel: span >= 5e6 ? "chromosome" : "sequence", camera: null };
    if(typeof acquireRecordedDisplay==='function'){
      const selectionToken=selectionIntent?.capture();
      recordedRoot=await prepareRecordedIntent({genome,chrom,start,end,span},'load-preview',read);recordedReceipt=await acquireRecordedDisplay(recordedRoot,{scope:recordedRoot.scope});
      if(selectionIntent&&!readSelectionIntent(selectionToken))return;
      if(!active()||!recordedRoot.isPrepared()||!isOwnedRecordedAppDisplayReceipt(recordedReceipt,recordedRoot.value,recordedRoot.scope)||!recordedRoot.activate(generation)||!recordedReceipt.publish())throw retiredIntent();
      const preview=ownOriginalPublication({generation,workspaceId:owner,state:recordedRoot.previewState,recordedDisplay:recordedRoot.value,recordedDisplayReceipt:recordedReceipt},recordedRoot.scope,'preview');navigationPreviewRef.current?.recordedDisplayReceipt?.abandon();navigationPreviewRef.current=preview;publishOriginalNavigationWrapper(preview,recordedRoot.scope,'preview',setNavigationPreview,enqueueRecordedPreview);viewRef.current=preview.state.view;setView(preview.state.view);setStream(null);setSelected(null);setHover(null);setLensOpen(false);setRange({start:0,end:0});recordedRoot.completePublication();
    }else previewNavigation(generation, { genome, chrom, start: Math.max(0, Math.round(start)), sequence: "", tracks: [], source: "UCSC", view: destinationView });
    setBusy("Streaming UCSC region");
      const r = await api(
        "/region?" +
          new URLSearchParams({
            genome,
            chrom,
            start: Math.max(0, Math.round(start)),
            end: Math.max(Math.round(start) + 1, Math.round(end)),
            tracks: "false",
            purpose:'visible-sequence',
          }),
        undefined,{signal:controller.signal},
      );
      if (!active()) return;
      await action("load", { ...r, view: destinationView }, false, generation);
      if (!active()) return;
      if(recordedRoot){
        const scope=recordedRoot.scope;finalPreparation=new AbortController();retireFinalPreparation=()=>{if(!finalPublished)finalPreparation.abort();};controller.signal.addEventListener('abort',retireFinalPreparation,{once:true});if(controller.signal.aborted)retireFinalPreparation();recordedLocation=await prepareOwnedCurrentWorkspaceNavigationLocation(workRef.current,{scope,signal:finalPreparation.signal});finalRoot=await prepareOwnedCurrentNavigationDisplayState(workRef.current,recordedLocation.value,{scope,signal:finalPreparation.signal,isCurrent:()=>generation===loadGeneration.current&&workRef.current?.id===owner&&statusIdentity.current?.userId===actor&&readCommittedDraftAcceptance()?.historyIndex===null});finalReceipt=await acquireRecordedDisplay(finalRoot,{scope,signal:finalPreparation.signal});
        if(!active()||!isOwnedRecordedAppDisplayReceipt(finalReceipt,finalRoot.value,scope)||!finalReceipt.publish())throw retiredIntent();finalPublished=true;
        finishNavigation(generation,false,null,false,{recordedLocation:recordedLocation.value,recordedDisplay:finalRoot.value,recordedDisplayReceipt:finalReceipt},scope);finalRoot.completePublication();finalPublished=true;
      }else finishNavigation(generation);
      setStream(null);
      setSelected(null);
      setRange({ start: 0, end: 1 });
      const workspaceId = workRef.current?.id, loadedSequence = r.sequence;
      // Optional tracks must never delay the first usable scene or overwrite edits.
      if(!sourceIntentContextOwned){auxiliaryStarted=true;api("/region?" + new URLSearchParams({ genome, chrom, start: r.start, end: r.end, tracks: "true" }),undefined,{signal:controller.signal})
        .then(async enriched => {
          for (const track of enriched.tracks) {
            const current = workRef.current;
            if (!active() || current?.id !== workspaceId || current.state.genome !== genome || current.state.chrom !== chrom || current.state.start !== r.start || current.state.sequence !== loadedSequence) return;
            await action("track", track);
          }
          if (active() && enriched.warnings?.length) setNotice("Some tracks unavailable: " + enriched.warnings.join(" · "));
        }).catch(e => { if (active()) fail(e.message); }).finally(()=>{if(documentOpenRead?.current===read)documentOpenRead.current=null;});}
      if (r.warnings?.length)
        setNotice("Some tracks unavailable: " + r.warnings.join(" · "));
      if(active()&&typeof onLoaded==='function')onLoaded(Object.freeze({workspace:workRef.current,generation,isCurrent:active}));
      return true;
    } catch (e) {
      if(active()){finishNavigation(generation, true);fail(e.message);}
    } finally {
      if(retireFinalPreparation)controller.signal.removeEventListener('abort',retireFinalPreparation);
      if(recordedReceipt&&navigationPreviewRef.current?.recordedDisplayReceipt!==recordedReceipt)recordedReceipt.abandon();recordedRoot?.release();if(!finalPublished)finalReceipt?.abandon();finalRoot?.release();recordedLocation?.release();
      if (active()) setBusy("");
      if(!auxiliaryStarted&&documentOpenRead?.current===read)documentOpenRead.current=null;
    }
  }
  async function navigateRecorded(m,{preserveSelection=false,kind='browse',onActivated}={}) {
    const request={},key=navigationPreviewRef,selectionToken=selectionIntent?.capture();let previewPublished=false;dispatchByController.set(key,request);
    const candidate=()=>dispatchByController.get(key)===request&&(previewPublished||!selectionIntent||readSelectionIntent(selectionToken))&&workRef.current?.id===work.id&&statusIdentity.current?.userId===user?.id&&readCommittedDraftAcceptance()?.historyIndex===null;
    let root,receipt,location,finalRoot,finalReceipt,generation,operationError=null,completed=false;
    const active=()=>candidate()&&generation===loadGeneration.current;
    try{
      root=await prepareRecordedIntent(m,kind);receipt=await acquireRecordedDisplay(root,{scope:root.scope});
      if(!candidate()||!root.isPrepared()||!isOwnedRecordedAppDisplayReceipt(receipt,root.value,root.scope))throw retiredIntent();
      location=await prepareOwnedNavigationLocation(root.value,{scope:root.scope});
      if(!candidate()||!root.isPrepared()||!isOwnedRecordedAppDisplayReceipt(receipt,root.value,root.scope))throw retiredIntent();
      const scope=root.scope,payload=root.payload,previewState=root.previewState,value=root.value;
      generation=++loadGeneration.current;if(!root.activate(generation)||!receipt.publish())throw retiredIntent();previewPublished=true;onActivated?.(generation);
      retireDocumentOpenRead(documentOpenRead);setMatches([]);setSearch('');clearTimeout(viewTimer.current);gestureSamples.current=[];viewDirty.current=false;
      if(!state.browsingReference)workingTargets.current.set(work.id,captureWorkingTarget(workRef.current,user?.id,selected,range,{strand:viewRef.current?.strand??'+'}));
      const preview=ownOriginalPublication({generation,workspaceId:work.id,state:previewState,recordedDisplay:value,recordedDisplayReceipt:receipt},scope,'preview');navigationPreviewRef.current?.recordedDisplayReceipt?.abandon();navigationPreviewRef.current=preview;publishOriginalNavigationWrapper(preview,scope,'preview',setNavigationPreview,enqueueRecordedPreview);viewRef.current=previewState.view;setView(previewState.view);setStream(null);if(!preserveSelection)setSelected(null);setHover(null);setLensOpen(false);
      root.completePublication();
      try{await action('browse',payload,false,generation);}catch(error){operationError=error;throw error;}if(!active())return;
      const current=workRef.current,viewer=!!user&&current.owner!==user.id&&current.roles?.[user.id]==='viewer',destination=viewer?applyAction(current.state,{type:'browse',payload}):current.state;
      if(!viewer){location.release();location=await prepareOwnedCurrentWorkspaceNavigationLocation(current,{scope});}
      if(!active())return;
      finalRoot=await prepareOwnedCurrentNavigationDisplayState(workRef.current,location.value,{scope,isCurrent:()=>generation===loadGeneration.current&&workRef.current?.id===work.id&&statusIdentity.current?.userId===user?.id&&readCommittedDraftAcceptance()?.historyIndex===null});finalReceipt=await acquireRecordedDisplay(finalRoot,{scope});
      if(!active()||!isOwnedRecordedAppDisplayReceipt(finalReceipt,finalRoot.value,scope)||!finalReceipt.publish())throw retiredIntent();
      finishNavigation(generation,false,viewer?destination:null,preserveSelection,{recordedLocation:location.value,recordedDisplay:finalRoot.value,recordedDisplayReceipt:finalReceipt},scope);
      finalRoot.completePublication();location.release();location=null;receipt.abandon();receipt=null;completed=true;
      if(!preserveSelection&&(browsingState(destination).browsingReference||!workingTargets.current.has(current.id)))setSelected({...m,kind:'Search result'});
    }catch(error){const stillActive=active();if(stillActive)finishNavigation(generation,true,null,preserveSelection);if(error===operationError){if(stillActive)throw error;}else if(candidate()&&error.name!=='AbortError')throw error;}
    finally{if(receipt&&navigationPreviewRef.current?.recordedDisplayReceipt!==receipt)receipt.abandon();if(!completed)finalReceipt?.abandon();finalRoot?.release();location?.release();root?.release();}
  }
  async function navigate(m,{preserveSelection=false,viewPatch={},onActivated}={}) {
    if(readCommittedDraftAcceptance()?.historyIndex!==historyIndex||workRef.current?.id!==work.id||statusIdentity.current?.userId!==user?.id)return;
    const ownsNavigation=()=>workRef.current?.id===work.id&&statusIdentity.current?.userId===user?.id;
    if(historyIndex!==null){setNotice('Return to the current revision before navigating.');return;}
    if(typeof acquireRecordedDisplay==='function'){
      const keys=Reflect.ownKeys(viewPatch).filter(key=>Object.getOwnPropertyDescriptor(viewPatch,key)?.enumerable),gene=keys.length===5&&keys.every(key=>['center','span','sceneLevel','geneView','camera'].includes(key))&&viewPatch.center===(m.start+m.end)/2&&viewPatch.span===Math.max(72,(m.end-m.start)*1.2)&&viewPatch.sceneLevel==='sequence'&&viewPatch.geneView===true&&viewPatch.camera===null;
      if(keys.length===0||gene)return navigateRecorded(m,{preserveSelection,kind:gene?'frame-gene-browse':'browse',onActivated});
    }
    dispatchByController.set(navigationPreviewRef,{});
    retirePreparedNavigation(navigationPreviewRef);retireDocumentOpenRead(documentOpenRead);
    let destinationState=null;
    setMatches([]);
    setSearch("");
    // A deliberate destination supersedes pending camera saves and older loads.
    clearTimeout(viewTimer.current);
    gestureSamples.current = [];
    viewDirty.current = false;
    {
      // Chromosome navigation needs metadata only, not a blocking DNA fetch.
      const generation = ++loadGeneration.current;onActivated?.(generation);
      const payload = { genome: m.genome||state.genome, chrom: m.chrom, start: Math.max(0, Math.floor(m.start)), end:Math.max(Math.floor(m.start)+1,Math.ceil(m.end)),
        view: { center: (m.start + m.end) / 2, span: Math.max(72,m.end - m.start), sceneLevel: m.end - m.start >= 5e6 ? "chromosome" : "sequence", camera: null,...viewPatch } };
      previewNavigation(generation, payload,'browse',preserveSelection);
      try {
        await action("browse", payload, false, generation);
        if (generation !== loadGeneration.current||!ownsNavigation()) return;
        if(readCommittedDraftAcceptance()?.historyIndex!==historyIndex){finishNavigation(generation);return;}
        const current=workRef.current,viewer=!!user&&current.owner!==user.id&&current.roles?.[user.id]==='viewer';
        destinationState=viewer?applyAction(current.state,{type:'browse',payload}):current.state;
        finishNavigation(generation,false,viewer?destinationState:null,preserveSelection);
      } catch (error) {
        finishNavigation(generation, true,null,preserveSelection);
        if(!ownsNavigation()||generation!==loadGeneration.current||readCommittedDraftAcceptance()?.historyIndex!==historyIndex)return;
        throw error;
      }
    }
    const current=workRef.current;
    if(!preserveSelection&&(browsingState(destinationState||current.state).browsingReference||!workingTargets.current.has(current.id)))setSelected({ ...m, kind: "Search result" });
  }
  async function organismChange(id) {
    const o = organisms.find((o) => o.id === id);
    await navigate({genome:id,chrom:o.defaultChrom,start:o.start,end:o.start+300});
  }
  async function frameWorkingRecorded(patch,{restoreTarget=true,onActivated}={}){
    const current=workRef.current;
    if(historyIndex!==null||readCommittedDraftAcceptance()?.historyIndex!==historyIndex||current?.id!==work.id||statusIdentity.current?.userId!==user?.id)return;
    const request={},key=navigationPreviewRef,selectionToken=selectionIntent?.capture();dispatchByController.set(key,request);
    const candidate=()=>dispatchByController.get(key)===request&&(!selectionIntent||readSelectionIntent(selectionToken))&&workRef.current?.id===current.id&&statusIdentity.current?.userId===user?.id&&readCommittedDraftAcceptance()?.historyIndex===historyIndex;
    let root,receipt,location,display,displayReceipt,generation,published=false;
    try{
      if(typeof acquireRecordedDisplay==='function'){
        root=await prepareRecordedIntent(null,'working-clear');receipt=await acquireRecordedDisplay(root,{scope:root.scope});location=await prepareOwnedNavigationLocation(root.value,{scope:root.scope});
        if(!candidate()||!root.isPrepared()||!isOwnedRecordedAppDisplayReceipt(receipt,root.value,root.scope))throw retiredIntent();
      }
      if(!root)retirePreparedNavigation(navigationPreviewRef);retireDocumentOpenRead(documentOpenRead);
      generation=++loadGeneration.current;const actor=user?.id;clearTimeout(viewTimer.current);gestureSamples.current=[];
      if(root){
        if(!root.activate(generation))throw retiredIntent();
        onActivated?.(generation);
        const scope=root.scope;display=await prepareOwnedCurrentNavigationDisplayState(workRef.current,location.value,{scope,isCurrent:()=>generation===loadGeneration.current&&workRef.current?.id===current.id&&statusIdentity.current?.userId===actor&&readCommittedDraftAcceptance()?.historyIndex===historyIndex});displayReceipt=await acquireRecordedDisplay(display,{scope});
        if(!candidate()||generation!==loadGeneration.current||!isOwnedRecordedAppDisplayReceipt(displayReceipt,display.value,scope)||!displayReceipt.publish())throw retiredIntent();
      }
      if(!root)onActivated?.(generation);
      navigationPreviewRef.current?.recordedDisplayReceipt?.abandon();navigationPreviewRef.current=null;setNavigationPreview(null);setBusy('');setStream(null);
      if(restoreTarget&&state.browsingReference)restoreWorkingTarget();
      const local={workspaceId:current.id,location:null,...(display?{recordedLocation:location.value,recordedDisplay:display.value,recordedDisplayReceipt:displayReceipt}:{})};if(display)publishOriginalNavigationWrapper(ownOriginalPublication(local,root.scope,'local'),root.scope,'local',setLocalBrowse,enqueueRecordedLocal);else setLocalBrowse(local);
      if(display){display.completePublication();published=true;}
      const prior=restoreTarget&&state.browsingReference?resolveWorkingTarget(workingTargets.current.get(current.id),current,actor):null;
      const originalStrand=prior?.workspaceId===current.id&&prior?.userId===actor?(prior.selection?.strand||prior.strand):null;
      const next={...current.state.view,...(['+','-'].includes(originalStrand)?{strand:originalStrand}:{}),...patch};
      viewRef.current=next;viewDirty.current=true;setView(next);
      action('view',next).catch(error=>{if(workRef.current?.id===current.id&&loadGeneration.current===generation&&statusIdentity.current?.userId===actor&&readCommittedDraftAcceptance()?.historyIndex===historyIndex)fail(error.message);});
    }catch(error){if(candidate()&&error.name!=='AbortError')throw error;}
    finally{receipt?.abandon();root?.release();if(!published)displayReceipt?.abandon();display?.release();location?.release();}
  }
  function frameWorkingDNA(patch,{restoreTarget=true,onActivated}={}){
    if(typeof acquireRecordedDisplay==='function')return frameWorkingRecorded(patch,{restoreTarget,onActivated});
    const current=workRef.current;
    if(historyIndex!==null||readCommittedDraftAcceptance()?.historyIndex!==historyIndex||current?.id!==work.id||statusIdentity.current?.userId!==user?.id)return;
    retirePreparedNavigation(navigationPreviewRef);retireDocumentOpenRead(documentOpenRead);
    const generation=++loadGeneration.current,actor=user?.id;onActivated?.(generation);clearTimeout(viewTimer.current);gestureSamples.current=[];
    navigationPreviewRef.current=null;setNavigationPreview(null);setBusy('');setStream(null);
    if(restoreTarget&&state.browsingReference)restoreWorkingTarget();
    setLocalBrowse({workspaceId:current.id,location:null});
    const prior=restoreTarget&&state.browsingReference?resolveWorkingTarget(workingTargets.current.get(current.id),current,actor):null;
    const originalStrand=prior?.workspaceId===current.id&&prior?.userId===actor?(prior.selection?.strand||prior.strand):null;
    const next={...current.state.view,...(['+','-'].includes(originalStrand)?{strand:originalStrand}:{}),...patch};
    viewRef.current=next;viewDirty.current=true;setView(next);
    action('view',next).catch(error=>{if(workRef.current?.id===current.id&&loadGeneration.current===generation&&statusIdentity.current?.userId===actor&&readCommittedDraftAcceptance()?.historyIndex===historyIndex)fail(error.message);});
  }
  function frameOpenedDNA() {
    const working=historyIndex===null?workRef.current.state:inspectionDocument;
    const patch={center:working.start+working.sequence.length/2,span:72,rotation:0,sceneLevel:'sequence',geneView:false,camera:null};
    if(historyIndex!==null){setReplayView(previous=>({...working.view,...previous,...patch}));return;}
    return frameWorkingDNA(patch);
  }
  return {previewNavigation,finishNavigation,restoreWorkingTarget,loadRegion,navigate,organismChange,frameWorkingDNA,frameOpenedDNA,prepareRecordedBrowseIntent,prepareRecordedFrameGeneIntent};
}
