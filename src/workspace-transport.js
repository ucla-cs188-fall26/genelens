import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {ownedWorkspaceActionProtocol} from '../shared/owned-workspace-action-protocol.js';
import {api} from './api.js';
import * as recoveryJournal from './recovery-journal.js';
import {applyAction,mapSelectionAfterEdit,transformEdit} from '../shared/model.js';
import {advanceWorkingTarget} from '../shared/working-target.js';
import {acknowledgedLocalDraft} from '../shared/acknowledged-local-draft.js';
import {viewAcknowledged} from '../shared/presentation-sync.js';
import {splitPresentation} from '../shared/layout-preferences.js';
import {isSyncPaused} from './sync-pause.js';
import {retryableRecoveryError} from '../shared/recovery-retry-controller.js';
import {recordDiagnosticTrigger} from '../shared/commit-diagnostic.js';
import {inspectionSelectionContext} from '../shared/selection-source-context.js';
import {createNeverIssuedFailure,markOperationJournalAttempt,markOperationDispatch} from '../shared/never-issued-operation.js';
import {dispatchRecoveryOperation} from './recovery-operation-dispatch.js';
import {isWorkspaceSourceRetirement,confirmOwnedWorkspaceViewOutcome} from './owned-workspace-publication.js';

// Pure per-render closure construction. All mutable owners are supplied by App.
export function createWorkspaceTransport({user,historyIndex,readCommittedHistory,browsingReference,readFollowing,workRef,statusIdentity,workingTargets,loadGeneration,navigationPreviewRef,viewTimer,gestureSamples,viewDirty,viewRef,submittedActions,queue,recoveryRetry,invalidateModalOwner,setRange,setLensOpen,setSelected,setRecoveryCount,setNavigationPreview,setLocalBrowse,setFollowing,setStream,setPanel,setHover,setPropertiesOpen,setAdvancedEditing,setContextMenu,setInteractionMode,setLocalDraft,setWork,setView,setPresentation,setPendingActions,setModal,setUnresolvedResume,fail,readSavedWorkspace,publicationOwner}){
  function accept(w) {
    const readOnlyRefresh=arguments[1]?.readOnlyRefresh===true;
    const nativeCanonical=publicationOwner?.nativeTrackCanonicalStatus?.(w);
    if(nativeCanonical==='newer-current'||nativeCanonical==='metadata-conflict')return false;
    const previousRevision=workRef.current?.revision;
    const sameWorkspace = workRef.current?.id === w.id;
    const preservePresentation=sameWorkspace&&arguments[1]?.preservePresentation===true;
    const livePresentation=!sameWorkspace||(typeof readCommittedHistory==='function'?readCommittedHistory()===null:historyIndex===null);
    if (
      !workRef.current ||
      w.id !== workRef.current.id ||
      w.revision >= workRef.current.revision
    ) {
      const authContinuity=arguments[1]?.authContinuity,acceptanceOptions=authContinuity===undefined?undefined:{authContinuity};
      const publication=publicationOwner?.prepareAccept(w,acceptanceOptions)??publicationOwner?.prepareCanonicalAccept?.(w,acceptanceOptions);
      const cachedTarget=workingTargets.current.get(w.id);
      if(cachedTarget)workingTargets.current.set(w.id,advanceWorkingTarget(cachedTarget,sameWorkspace?workRef.current:null,w));
      if (livePresentation && sameWorkspace && user && w.revision > workRef.current.revision) {
        const previous = workRef.current;
        const changes = w.events.slice(previous.revision);
        if (changes.some(event => ["load", "restore"].includes(event.type))) {
          setRange({ start: 0, end: Math.min(1, w.state.sequence.length) }); setLensOpen(false); setSelected(null);
        } else if (changes.some(event => event.userId !== user.id && ["edit", "batch"].includes(event.type))) {
          setRange(current => {
            let before = previous.state, mapped = { kind: current.start === current.end ? "boundary" : "interval", ...current, boundary: current.start, strand: before.view.strand || "+" };
            for (const event of changes) {
              if (event.userId !== user.id) mapped = mapped && mapSelectionAfterEdit(mapped, before, event);
              before = applyAction(before, event);
            }
            return mapped && Number.isInteger(mapped.start) ? { start: mapped.start, end: mapped.end } : { start: 0, end: 0 };
          });
        }
      }
      try {
        if (recoveryJournal.acknowledgeResolutions(w, user?.id)) {
          setRecoveryCount(recoveryJournal.list({ workspaceId: w.id, userId: user.id }).length,{workspaceId:w.id,userId:user.id});
          if(!readOnlyRefresh)window.dispatchEvent(new Event("online"));
        }
      } catch (error) { fail(error.message); }
      if (!workRef.current || w.id !== workRef.current.id) {
        invalidateModalOwner(statusIdentity.current?.userId,w.id);
        loadGeneration.current++;
        navigationPreviewRef.current = null;
        setNavigationPreview(null);
        setLocalBrowse({workspaceId:w.id,location:w.state.browseLocation||null});
        setFollowing(null);
        setStream(null);
        clearTimeout(viewTimer.current);
        gestureSamples.current = [];
        viewDirty.current = false;
        // Opening a document restores its scientific state and camera, while
        // tool drawers wait for an explicit choice in this browser session.
        setPanel("explore");
        setRange({start:0,end:Math.min(1,w.state.sequence?.length??0)});
        setSelected(null);
        setUnresolvedResume?.(null);
        setHover(null);
        setPropertiesOpen(false);
        setLensOpen(false);
        setAdvancedEditing(false);
        setContextMenu(null);
        setInteractionMode("orbit");
      }
      const previousSource=workRef.current?.state,nextSource=w.state,lastEvent=w.events.at(-1);
      const sameViewSource=sameWorkspace&&previousSource&&nextSource&&previousSource.genome===nextSource.genome&&previousSource.chrom===nextSource.chrom&&previousSource.start===nextSource.start&&previousSource.sequence===nextSource.sequence&&previousSource.reference===nextSource.reference&&previousSource.sequenceRevision?.id===nextSource.sequenceRevision?.id&&declaredSourceVersion(previousSource)===declaredSourceVersion(nextSource);
      const acknowledgedLocalView=livePresentation&&sameViewSource&&viewDirty.current&&lastEvent?.type==='view'&&lastEvent.userId===user?.id&&submittedActions.current.has(lastEvent.id)&&viewAcknowledged(viewRef.current,w.state.view)&&viewAcknowledged(w.state.view,viewRef.current);
      workRef.current = w;
      let committedPublication=false;
      if(publication){committedPublication=publication.commit();if(!committedPublication)publicationOwner.forgetCurrent(w);}
      else publicationOwner?.forgetCurrent(w);
      // Only the original controller's successful actual session transition
      // authorizes this reset. Raw/canonical fallback in the SAME session must
      // preserve private/followed poses even when scientific support is absent.
      const preservedAuthContinuity=sameWorkspace&&committedPublication&&publication.presentationContextPreserved===true;
      const resetPresentationContext=sameWorkspace&&committedPublication&&publication.presentationContextChanged===true&&!preservedAuthContinuity;
      if(resetPresentationContext){
        clearTimeout(viewTimer.current);gestureSamples.current=[];viewDirty.current=false;
        navigationPreviewRef.current=null;setNavigationPreview(null);setLocalBrowse(null);setFollowing(null);setStream(null);
        setRange({start:0,end:Math.min(1,w.state.sequence?.length??0)});setSelected(null);setUnresolvedResume?.(null);
      }
      setLocalDraft(previous=>acknowledgedLocalDraft(previous,w));
      setWork(w);
      if (livePresentation && viewDirty.current && viewAcknowledged(viewRef.current, w.state.view)) viewDirty.current = false;
      const remotePresentation = sameWorkspace && user && w.events.at(-1)?.userId && w.events.at(-1).userId !== user.id;
      const appliesPresentation = !sameWorkspace || ["view", "browse", "load", "restore"].includes(w.events.at(-1)?.type);
      if (resetPresentationContext || livePresentation && appliesPresentation && !preservePresentation && !preservedAuthContinuity && !navigationPreviewRef.current && !remotePresentation && !viewDirty.current && !gestureSamples.current.length) {
        // Preserve only the exact locally submitted view object after its own
        // matching ACK; canonical workspace publication above remains unchanged.
        const acceptedView=!resetPresentationContext&&acknowledgedLocalView?viewRef.current:w.state.view;
        viewRef.current = acceptedView;
        setView(acceptedView);
      }
      const follow=publication?.following;if(!resetPresentationContext&&livePresentation&&sameWorkspace&&follow&&follow.throughRevision>previousRevision&&typeof readFollowing==='function'&&follow.actor===readFollowing()){if(follow.browse)setLocalBrowse({workspaceId:w.id,location:follow.browse});if(follow.view){viewRef.current={...viewRef.current,...follow.view};setView(viewRef.current);}}
    }
  }
  function action(type, payload, allowHistorical = false, navigationGeneration = null, operationId = null, issueTicket = null) {
    const originatingActor=user?.id;
    const issueIdentity={operationId,userId:originatingActor,workspaceId:workRef.current?.id,type};
    const localFailure=message=>createNeverIssuedFailure(message,{ticket:issueTicket,identity:issueIdentity,readJournalEntries:()=>recoveryJournal.list({workspaceId:issueIdentity.workspaceId,userId:originatingActor})});
    if(['view','browse'].includes(type)&&typeof readCommittedHistory==='function'&&readCommittedHistory()!==historyIndex)return Promise.resolve();
    if(!originatingActor||statusIdentity.current?.userId!==originatingActor)return Promise.reject(localFailure('Verify the current browser session before changing a workspace.'));
    if (historyIndex !== null && type !== "restore" && !allowHistorical) {
      const message = "Return to live before changing this workspace.";
      fail(message);
      return Promise.reject(localFailure(message));
    }
    const currentWorkspace=workRef.current,viewer=!!user&&currentWorkspace?.owner!==user.id&&currentWorkspace?.roles?.[user.id]==='viewer';
    if(viewer){
      if(type==='view'){
        const [local,shared]=splitPresentation(payload);if(Object.keys(local).length)setPresentation(local);
        viewDirty.current=false;viewRef.current={...viewRef.current,...shared};setView(viewRef.current);return Promise.resolve({type,payload});
      }
      if(type==='browse'){
        if(historyIndex!==null)return Promise.reject(localFailure('Return to live before browsing another locus.'));
        if(navigationGeneration!==null&&navigationGeneration!==loadGeneration.current)return Promise.resolve();
        const localState=applyAction(currentWorkspace.state,{type,payload});setLocalBrowse({workspaceId:currentWorkspace.id,location:localState.browseLocation});viewRef.current=localState.view;setView(localState.view);return Promise.resolve({type,payload});
      }
      return Promise.reject(localFailure('This project is read-only. Create your own copy to edit.'));
    }
    if(browsingReference&&(['edit','batch'].includes(type)||type==='annotation'&&payload.anchor?.domain!=='reference'))return Promise.reject(localFailure('Open this reference region as a working construct before editing or annotating project bases.'));
    if (navigationPreviewRef.current && ["edit", "annotation", "updateAnnotation", "removeAnnotation", "restoreAnnotation", "freeformAnnotation", "removeFreeformAnnotation", "selection", "batch", "track", "removeTrack", "restore"].includes(type)) {
      return Promise.reject(localFailure("Wait for chromosome navigation to finish before changing its DNA or annotations."));
    }
    // Preserve a gesture before a later edit or panel/navigation action enters
    // the queue, so its recorded path cannot appear after that later action.
    if (!payload?.samples && gestureSamples.current.length) {
      clearTimeout(viewTimer.current);
      const samples = gestureSamples.current;
      gestureSamples.current = [];
      action("view", { ...viewRef.current, samples }, allowHistorical).catch(() => {});
    }
    const id = operationId || crypto.randomUUID(),
      workspaceId = workRef.current?.id,
      originatingRevision = workRef.current?.revision,
      originatingStart = workRef.current?.state.start,
      capturedPayload = structuredClone(payload);
    const readGeneration=loadGeneration.current;
    const presentationGeneration = type === "view" ? loadGeneration.current : null;
    const releaseSubmittedAction=submittedActions.current.register(id);
    if(type==='edit')recordDiagnosticTrigger(globalThis.window,'action-pending-increment');
    setPendingActions(count => count + 1);
    const promise = queue.current
      .catch(() => {})
      .then(async () => {
        if(type==='edit')recordDiagnosticTrigger(globalThis.window,'action-dispatch');
        if(statusIdentity.current?.userId!==originatingActor)throw localFailure('Account switched. Retry the action from its original account.');
        if(['view','browse'].includes(type)&&typeof readCommittedHistory==='function'&&readCommittedHistory()!==historyIndex)return;
        if (navigationGeneration !== null && navigationGeneration !== loadGeneration.current ||
            presentationGeneration !== null && presentationGeneration !== loadGeneration.current) return;
        if (!workRef.current || workspaceId !== workRef.current.id)
          throw localFailure("Workspace switched. Retry the action.");
        if(user&&workRef.current.owner!==user.id&&workRef.current.roles?.[user.id]==='viewer')return action(type,capturedPayload,allowHistorical,navigationGeneration,id,issueTicket);
        let recoveryRequest,request,nativeActionScope,dispatched=false,ownedSourceWorkspace=null,ownedSourceAttempt=false;
        try {
          const later = workRef.current.events.slice(originatingRevision);
          // Coordinate edits retain their original revision: the server transforms
          // them through both our queued edits and collaborator edits exactly once.
          // Metadata actions can advance over our own harmless queued view events.
          const revision = !["edit", "annotation", "selection"].includes(type) &&
            later.every((event) => submittedActions.current.has(event.id) &&
              (navigationGeneration !== null || !["edit", "load", "restore"].includes(event.type)))
            ? workRef.current.revision : originatingRevision;
          let outgoingPayload = capturedPayload;
          if (type === "selection" && later.length && !inspectionSelectionContext(capturedPayload)) {
            if (capturedPayload.kind === "interval-set") {
              outgoingPayload = { ...capturedPayload, intervals: capturedPayload.intervals.map(interval => {
                const mapped = transformEdit({ ...interval, sequence: "" }, later);
                return { start: mapped.start, end: mapped.end };
              }) };
            } else {
            const transformed = transformEdit({
              start: capturedPayload.kind ? capturedPayload.start : capturedPayload.start - originatingStart,
              end: capturedPayload.kind ? capturedPayload.end : capturedPayload.end - originatingStart,
              sequence: "",
            }, later);
            outgoingPayload = { ...capturedPayload,
              start: transformed.start + (capturedPayload.kind ? 0 : workRef.current.state.start),
              end: transformed.end + (capturedPayload.kind ? 0 : workRef.current.state.start),
              ...(capturedPayload.kind === "boundary" ? { boundary: transformed.start } : {}) };
            }
          }
          request = {
            revision,
            type,
            payload: JSON.parse(JSON.stringify(outgoingPayload)),
            id,
            compact: true,
          };
          if (["edit", "annotation", "updateAnnotation", "removeAnnotation", "restoreAnnotation", "freeformAnnotation", "removeFreeformAnnotation", "rename"].includes(type) && user?.id) {
            recoveryRequest = { ...request, workspaceId, userId: user.id };
            if(type==='edit')recordDiagnosticTrigger(globalThis.window,'action-journal-begin');
            markOperationJournalAttempt(issueTicket,issueIdentity);
            const retained=recoveryJournal.enqueue(recoveryRequest,{reuseOriginalRequest:type==='edit'&&operationId!==null});
            // History/panel events can advance the document after a failed edit.
            // Its stable ID still denotes the exact original parent and payload.
            request.revision=retained.request.revision;recoveryRequest=retained.request;
            setRecoveryCount(recoveryJournal.list({ workspaceId, userId: user.id }).length,{workspaceId,userId:user.id});
            if(type==='edit')recordDiagnosticTrigger(globalThis.window,'action-journal-end');
          }
          if(recoveryRequest&&isSyncPaused({workspaceId,userId:user.id}))throw Object.assign(new Error('Syncing paused. The operation is retained locally; resume syncing to send it.'),{syncPaused:true});
          const admission=recoveryJournal.admitDirectRequest({workspaceId,userId:originatingActor,id,type,payload:capturedPayload},{workspace:workRef.current});
          if(admission.status!=='ready')throw Object.assign(new Error(admission.reason),{waitingUndo:true});
          dispatched=true;
          markOperationDispatch(issueTicket,issueIdentity);
          const nativeActionProtocol=publicationOwner?ownedWorkspaceActionProtocol(type):null;
          const nativeSelectionSupported=type!=='selection'||!request.payload?.kind||['interval','boundary','interval-set'].includes(request.payload.kind);
          const nativeActionParent=nativeActionProtocol&&(nativeSelectionSupported||nativeActionProtocol.fallback==='current-full')&&(nativeActionProtocol.origin==='current-request'||nativeActionProtocol.fallback==='current-full'||publicationOwner.readSupport?.(workRef.current))?workRef.current:null;
          const privateNativeBrowse=type==='browse'&&nativeActionParent&&!publicationOwner.readSupport?.(nativeActionParent)&&publicationOwner.readCurrentNativeMetadataSupport?.(nativeActionParent,type);
          const nativeActionRead=privateNativeBrowse?'readCurrentNativeMetadataAction':nativeActionProtocol?.fallback==='current-full'&&nativeActionParent&&(!nativeSelectionSupported||!publicationOwner.readSupport?.(nativeActionParent))?'readCurrentWorkspaceAction':nativeActionProtocol?.read;
          const send=()=>{if(!nativeActionParent)return api("/workspaces/" + workspaceId + "/events", request);ownedSourceAttempt=true;if(type==='view')nativeActionScope=publicationOwner.readSupport?.(nativeActionParent)?.scope;return publicationOwner[nativeActionRead](nativeActionParent,request,{isCurrent:()=>workRef.current===nativeActionParent&&statusIdentity.current?.userId===originatingActor&&loadGeneration.current===readGeneration&&(type!=='load'||typeof readCommittedHistory!=='function'||readCommittedHistory()===null),...((nativeActionProtocol.mode==='workspace'||nativeActionRead==='readCurrentWorkspaceAction')&&typeof readFollowing==='function'?{readFollowing}:{})}).then(response=>{ownedSourceWorkspace=response.workspace;return response;},error=>{if(error?.workspace&&publicationOwner.hasCandidate?.(error.workspace))ownedSourceWorkspace=error.workspace;throw error;});};
          const r = await (recoveryRequest?dispatchRecoveryOperation(recoveryRequest,send):send());
          if (recoveryRequest) {
            if(type==='edit')recordDiagnosticTrigger(globalThis.window,'ack-recovery-begin');
            recoveryJournal.remove(recoveryRequest); setRecoveryCount(recoveryJournal.list({ workspaceId, userId: user.id }).length,{workspaceId,userId:user.id});
            if(type==='edit')recordDiagnosticTrigger(globalThis.window,'ack-recovery-end');
          }
          if (workRef.current?.id === workspaceId&&statusIdentity.current?.userId===originatingActor) {
            if (r.workspace) {
              if(type==='edit')recordDiagnosticTrigger(globalThis.window,'ack-workspace-begin');
              accept(r.workspace);
              if(type==='edit')recordDiagnosticTrigger(globalThis.window,'ack-workspace-end');
            }
            else {
              const current = workRef.current;
              if (r.revision > current.revision) {
                if (r.event?.revision === current.revision + 1 && r.revision === r.event.revision) {
                  if(type==='edit')recordDiagnosticTrigger(globalThis.window,'ack-apply-begin');
                  accept({ ...current, state: applyAction(current.state, r.event), events: [...current.events, r.event], revision: r.revision, updatedAt: r.event.time });
                  if(type==='edit')recordDiagnosticTrigger(globalThis.window,'ack-apply-end');
                } else {
                  if(readSavedWorkspace)await readSavedWorkspace({workspaceId,userId:originatingActor,generation:readGeneration,reason:'ack-gap',...(typeof readFollowing==='function'?{readFollowing,fromRevision:current.revision}:{})});
                  else {
                    const currentRead=()=>workRef.current?.id===workspaceId&&statusIdentity.current?.userId===originatingActor&&loadGeneration.current===readGeneration;
                    let refreshed;try{refreshed=publicationOwner?await publicationOwner.read(`/workspaces/${workspaceId}`,{isCurrent:currentRead,...(typeof readFollowing==='function'?{readFollowing,fromRevision:current.revision}:{})}):await api(`/workspaces/${workspaceId}`);}catch(error){if(error?.name!=='AbortError'||currentRead())throw error;}
                    if(refreshed&&workRef.current?.id===workspaceId&&statusIdentity.current?.userId===originatingActor)accept(refreshed);
                  }
                }
              }
            }
          }
          return r.event;
        } catch (e) {
          if (recoveryRequest) {
            if (e.status === 409) recoveryJournal.update(recoveryRequest, { status: "conflict", error: e.message, ...(e.conflict ? { conflict: e.conflict } : {}) });
            else if (e.status && e.status < 500 && !retryableRecoveryError(e)) recoveryJournal.update(recoveryRequest,{status:'rejected',error:e.message});
          }
          const currentOwner=workRef.current?.id===workspaceId&&statusIdentity.current?.userId===originatingActor;
          const currentHistory=typeof readCommittedHistory==='function'?readCommittedHistory():historyIndex;
          const currentPresentation=(!['view','browse'].includes(type)||currentHistory===historyIndex)&&(type!=='view'||presentationGeneration===loadGeneration.current)&&(type!=='browse'||navigationGeneration===null||navigationGeneration===loadGeneration.current);
          if (e.workspace && currentOwner) accept(e.workspace);
          if(ownedSourceAttempt&&!(ownedSourceWorkspace&&workRef.current===ownedSourceWorkspace&&publicationOwner.readSupport?.(ownedSourceWorkspace))&&currentOwner&&loadGeneration.current===readGeneration&&readSavedWorkspace){
            const refresh=readSavedWorkspace({workspaceId,userId:originatingActor,generation:readGeneration,reason:type+'-ack-unavailable'});
            if(type==='view'&&nativeActionScope&&isWorkspaceSourceRetirement(e)){
              const outcomeCurrent=()=>workRef.current?.id===workspaceId&&statusIdentity.current?.userId===originatingActor&&loadGeneration.current===readGeneration&&(typeof readCommittedHistory==='function'?readCommittedHistory():historyIndex)===historyIndex&&nativeActionScope.actorId===originatingActor&&nativeActionScope.ledger.owns(nativeActionScope);
              let confirmed=false;try{const result=await refresh;if(result?.status==='available'&&result.workspace===workRef.current&&outcomeCurrent())confirmed=await confirmOwnedWorkspaceViewOutcome(result.workspace,nativeActionScope,request,{isCurrent:outcomeCurrent});}catch{}
              if(confirmed&&outcomeCurrent())return;
              if(!outcomeCurrent())throw e;
            }
          }
          if (e.conflict && currentOwner && currentPresentation) setModal("conflicts");
          const retryOwner=recoveryRetry.current;
          if(dispatched&&recoveryRequest&&retryOwner?.workspaceId===workspaceId&&retryOwner.userId===user?.id)retryOwner.controller.notifyFailure(e);
          if(currentOwner&&currentPresentation)fail(e.message);
          throw e;
        }finally{publicationOwner?.finishSourceAction?.(ownedSourceWorkspace,id,originatingActor,type);}
      }).finally(() => {releaseSubmittedAction();if(type==='edit')recordDiagnosticTrigger(globalThis.window,'action-pending-decrement');setPendingActions(count => Math.max(0, count - 1));});
    queue.current = promise;
    return promise;
  }
  return {accept,action};
}
