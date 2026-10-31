import {api} from './api.js';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
import {prepareAdvancedEditPreview} from '../shared/advanced-edit-preview.js';
const preparedConflictResolutions=new WeakMap();
const conflictFields=record=>[record?.id,record?.operationId,record?.parentRevision,record?.actor,record?.payload?.start,record?.payload?.end,record?.payload?.sequence];
const sameConflict=(record,fields)=>record?.status==='open'&&conflictFields(record).every((value,index)=>Object.is(value,fields[index]));

export function createWorkspaceRevisionCommands({historyIndex,readOnlyProject,work,user,state,range,bookmarkName,bookmarkNameIntent,restorePreview,workRef,statusIdentity,loadGeneration,committedDraftAcceptance,navigationPreviewRef,isCurrentInteraction=()=>true,retainedUndo,publicationOwner,readFollowing,queue,accept,action,onRestoreAccepted,captureModalSession,isCurrentModalSession,selectionIntent,exactSelectionScope,conflictAttempts,conflictReferences,setNotice,fail,setPlaying,setModal,setRestorePreview,setHistoryIndex,setBookmarkName}){
  const bookmarkRenderIntent=bookmarkNameIntent.current;
  const targetReady=!!selectionIntent&&!!exactSelectionScope&&['object','function'].includes(typeof exactSelectionScope)&&['capture','isCurrent','getSelectionSnapshot'].every(key=>typeof selectionIntent[key]==='function')&&typeof captureModalSession==='function'&&typeof isCurrentModalSession==='function';
  const originalTarget=targetReady?selectionIntent.capture():null,originalSource=targetReady?createSettingsSourceGuard(work):null,originalGeneration=loadGeneration?.current,originalRange=Object.freeze({start:range?.start,end:range?.end});
  let originalModal=null;try{if(targetReady)originalModal=captureModalSession();}catch{/* Unavailable context cannot prepare a mutation. */}
  function conflictCurrent(){return isCurrentInteraction()&&workRef.current?.id===work?.id&&statusIdentity.current?.userId===user?.id&&committedDraftAcceptance.current?.historyIndex===historyIndex;}
  function currentConflict(conflict,attemptToken=null){
    if(!conflictCurrent())throw Error('This proposal no longer belongs to the current workspace interaction.');
    const current=workRef.current,actor=user?.id;
    if(historyIndex!==null||committedDraftAcceptance.current?.historyIndex!==null||navigationPreviewRef.current||readOnlyProject||current.owner!==actor&&current.roles?.[actor]==='viewer')throw Error('Return to an editable live project to resolve conflicts.');
    if(current.revision!==work.revision)throw Error('The project changed. Review the proposal and selected interval again before resolving it.');
    const matches=(current.conflicts||[]).filter(item=>item.id===conflict?.id&&item.status==='open');
    if(matches.length!==1)throw Error('This proposal is no longer uniquely open in the reviewed workspace.');
    const canonical=matches[0];
    if((conflictAttempts?.read({workspaceId:work.id,actor:user?.id,conflict:canonical})||conflictReferences?.read(canonical))&&!conflictAttempts?.owns(attemptToken,{workspaceId:work.id,actor:user?.id,conflict:canonical,revision:current.revision}))throw Error('The original conflict resolution is pending or unconfirmed. Read its saved status before another choice.');
    return {current,canonical};
  }
  function targetReason(){
    if(!targetReady)return 'The exact conflict target connection is unavailable. Reopen recovery before reviewing an application.';
    try{
      const current=workRef.current;
      if(state?.browsingReference||!originalSource(current)||loadGeneration.current!==originalGeneration||!originalModal||!isCurrentModalSession(originalModal))return 'The original working source or recovery opening changed. Review the current proposal again.';
      if(state?.selection?.kind==='interval-set'||current.state.selection?.kind==='interval-set')return 'Choose and confirm one contiguous working target before applying a conflict proposal.';
      const records=selectionIntent.getSelectionSnapshot(exactSelectionScope);
      if(!Array.isArray(records))return 'The exact conflict target connection is unavailable.';
      if(records.some(record=>record.phase==='pending'))return 'Wait for the current selection to be confirmed before reviewing a conflict application.';
      if(records.length)return 'The selection outcome is unconfirmed. Choose and confirm one contiguous working target before reviewing this proposal.';
      if(!selectionIntent.isCurrent(originalTarget))return 'The selected conflict target changed. Review the current target again.';
      return null;
    }catch{return 'The exact conflict target connection is unavailable.';}
  }
  function admitConflictReview(conflict,isReviewCurrent,phase,attemptToken=null){
    const before=currentConflict(conflict,attemptToken),fields=Object.freeze(conflictFields(before.canonical)),reason=targetReason();if(reason)throw Error(reason);
    if(typeof isReviewCurrent!=='function'||isReviewCurrent(phase)!==true)throw Error('This conflict comparison is no longer the current review.');
    const after=currentConflict(conflict,attemptToken),laterReason=targetReason();if(laterReason)throw Error(laterReason);
    if(before.current!==after.current||before.canonical!==after.canonical||!sameConflict(after.canonical,fields))throw Error('The original proposal changed while its review was being checked.');
    return {...after,fields};
  }
  function preparePreservedConflict(conflict,{isReviewCurrent}={}){
    try{
      const captured=admitConflictReview(conflict,isReviewCurrent,'prepare'),canonical=captured.canonical;
      if(!Number.isInteger(originalRange.start)||!Number.isInteger(originalRange.end))throw Error('Specify an exact integer working interval before reviewing the proposal.');
      if(typeof canonical.payload?.sequence!=='string')throw Error('This original proposal has no complete DNA replacement sequence to apply.');
      if(!Number.isSafeInteger(canonical.parentRevision)||canonical.parentRevision<0)throw Error('This original proposal has no supported parent revision for conflict resolution.');
      const payload=Object.freeze({...originalRange,sequence:canonical.payload.sequence}),comparison=prepareAdvancedEditPreview({mode:'replace',state:captured.current.state,range:originalRange,replacementDNA:payload.sequence,strand:state?.view?.strand,workspaceId:work.id,revision:work.revision});
      const checked=admitConflictReview(conflict,isReviewCurrent,'prepare');
      if(checked.current!==captured.current||checked.canonical!==canonical||!sameConflict(checked.canonical,captured.fields))throw Error('The original conflict changed during comparison preparation.');
      const receipt=Object.freeze({}),preview=Object.freeze({...comparison,payload,conflict:Object.freeze({id:canonical.id,operationId:canonical.operationId??null,parentRevision:canonical.parentRevision??null,actor:canonical.actor??null})});
      const originalConflict=Object.freeze({id:canonical.id}),prepared={receipt,preview,payload,matches:record=>sameConflict(record,captured.fields),workspaceId:work.id,actor:user?.id,phase:'prepared',promise:null,isReviewCurrent};
      prepared.admit=(phase,attemptToken)=>{const current=admitConflictReview(originalConflict,isReviewCurrent,phase,attemptToken);if(!prepared.matches(current.canonical))throw Error('The exact original conflict is no longer current.');};
      prepared.issue=()=>resolvePreservedConflict(originalConflict,'apply-reviewed',prepared);
      preparedConflictResolutions.set(receipt,prepared);return Object.freeze({prepared:true,receipt,preview});
    }catch(error){return Object.freeze({prepared:false,reason:error?.message||String(error)});}
  }
  function applyPreparedConflict(receipt){
    const prepared=receipt&&preparedConflictResolutions.get(receipt);
    if(!prepared||prepared.workspaceId!==work?.id||prepared.actor!==user?.id)return Promise.resolve({issued:false,reason:'This is not an original conflict comparison for this workspace and account.'});
    if(prepared.promise)return prepared.promise;
    if(prepared.phase!=='prepared')return Promise.resolve({issued:false,reason:'Prepare a current conflict comparison before applying it.'});
    prepared.phase='confirming';
    prepared.promise=Promise.resolve().then(()=>prepared.issue());return prepared.promise;
  }
  function undo(redo = false) {
    if(!isCurrentInteraction()||!work?.id||workRef.current?.id!==work.id||statusIdentity.current?.userId!==user?.id)return;
    if(historyIndex!==null||readOnlyProject){setNotice('Return to an editable live project before undoing or redoing a change.');return;}
    if(retainedUndo)return retainedUndo.request(redo);
    return legacyAcknowledgedUndo(redo);
  }
  async function legacyAcknowledgedUndo(redo){
    const workspaceId=work.id,actor=user?.id,generation=loadGeneration.current;
    const owns=()=>isCurrentInteraction()&&!!workspaceId&&workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor&&loadGeneration.current===generation&&committedDraftAcceptance.current?.historyIndex===null;
    const editable=()=>!navigationPreviewRef.current&&!(workRef.current?.owner!==actor&&workRef.current?.roles?.[actor]==='viewer');
    let responseWorkspace;
    try {
      if(!owns()||!editable())return;
      await queue.current.catch(() => {});
      if(!owns()||!editable())return;
      const current=workRef.current,body={redo};
      const result = publicationOwner?await publicationOwner.readLegacyUndoAction(current,body,{isCurrent:()=>statusIdentity.current?.userId===actor,canPublish:()=>owns()&&editable()&&workRef.current===current,readFollowing}):await api(`/workspaces/${workspaceId}/undo`,body);
      responseWorkspace=result.workspace;
      if(!owns())return;
      accept(result.workspace); setNotice(redo ? "Your change was redone." : "Your change was undone.");
    } catch (error) { responseWorkspace=error.workspace;if(owns()){if (error.workspace) accept(error.workspace); fail(error.message);} }finally{if(responseWorkspace)publicationOwner?.releaseDocumentResponse(responseWorkspace);} 
  }
  function previewRestore() {
    if (historyIndex === null || readOnlyProject) return;
    const current=workRef.current;
    if(current?.id!==work.id||statusIdentity.current?.userId!==user?.id)return;
    setPlaying(false);
    setModal("restore-preview");
    setRestorePreview({workspaceId:current.id,userId:user.id,workspaceName:current.state.name,session:captureModalSession(),revision:historyIndex,parentRevision:current.revision,target:state,
      source:{genome:current.state.genome,chrom:current.state.chrom,length:current.state.sequence.length,annotations:current.state.annotations.length,sketches:current.state.freeformAnnotations?.length||0,sequenceUnchanged:current.state.sequence===state.sequence}});
  }
  function restorePreviewCurrent(preview=restorePreview){
    const current=workRef.current;
    return !!preview&&isCurrentModalSession(preview.session)&&current?.id===preview.workspaceId&&statusIdentity.current?.userId===preview.userId&&current.revision===preview.parentRevision&&!(current.owner!==preview.userId&&current.roles?.[preview.userId]==='viewer');
  }
  async function confirmVersionRestore(){
    const preview=restorePreview;
    if(!restorePreviewCurrent(preview)||preview.submitting)return;
    // Consume the current confirmation synchronously. A second click from the
    // old render cannot enqueue another restore, even before React commits.
    setModal(value=>value);
    const session=captureModalSession();
    setRestorePreview({...preview,session,submitting:true});
    const ownsCompletion=()=>isCurrentModalSession(session)&&workRef.current?.id===preview.workspaceId&&statusIdentity.current?.userId===preview.userId;
    try{
      const event=await action('restore',{revision:preview.revision});
      if(!ownsCompletion())return;
      const current=workRef.current,saved=Number.isSafeInteger(event?.revision)&&event.revision>0?current.events?.[event.revision-1]:null;
      // Canonical history updates do not move a historical inspection's camera.
      // This exact still-owned, accepted Restore is the deliberate return-live
      // handoff; a newer head or another completion must keep its own pose.
      if(typeof onRestoreAccepted==='function'&&event?.type==='restore'&&typeof event.id==='string'&&event.id&&event.userId===preview.userId&&event.payload?.revision===preview.revision&&current.revision===event.revision&&saved?.id===event.id&&saved.type==='restore'&&saved.userId===preview.userId&&saved.payload?.revision===preview.revision)onRestoreAccepted(current,event);
      setHistoryIndex(null);setPlaying(false);setModal(null);setRestorePreview(null);setNotice('Version restored as a new revision.');
    }catch{
      if(ownsCompletion())setRestorePreview({...preview,session,submitting:false});
    }
  }
  async function resolvePreservedConflict(conflict,resolution,prepared=null){
    const workspaceId=work.id,actor=user?.id;
    const owns=()=>isCurrentInteraction()&&workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor&&committedDraftAcceptance.current?.historyIndex===historyIndex;
    if(!owns())return {issued:false,reason:'This conflict interaction is no longer current.'};
    let entered=false,attemptToken=null,referenceClaim=null,responseWorkspace;
    try{
      const current=workRef.current;
      if(historyIndex!==null||committedDraftAcceptance.current?.historyIndex!==null||navigationPreviewRef.current||current.owner!==actor&&current.roles?.[actor]==='viewer')throw new Error('Return to an editable live project to resolve conflicts.');
      if(current.revision!==work.revision)throw new Error('The project changed. Review the proposal and selected interval again before resolving it.');
      const canonical=(current.conflicts||[]).find(item=>item.id===conflict.id&&item.status==='open');
      if(!canonical)throw new Error('This proposal is no longer open in the reviewed workspace.');
      if(!['keep-current','apply-reviewed'].includes(resolution))throw new Error('Choose a supported proposal resolution.');
      if(resolution==='apply-reviewed'){
        if(!prepared||preparedConflictResolutions.get(prepared.receipt)!==prepared||prepared.phase!=='confirming'||!prepared.matches(canonical))throw Error('Review the exact conflict target and comparison before confirming its application.');
        prepared.admit('confirm');
        // admit rechecks the original interaction before its final target check.
        // No further external reader may create a target intent after that fence.
        if(workRef.current!==current||!current.conflicts.includes(canonical))throw Error('The conflict target changed before its request could be sent.');
      }
      const payload=resolution==='apply-reviewed'?prepared.payload:{start:range.start,end:range.end,sequence:canonical.payload.sequence};
      if(conflictAttempts){attemptToken=conflictAttempts.begin({workspaceId,actor,conflict:canonical,revision:current.revision,resolution,payload},{silent:true});if(!attemptToken)throw Error('The original conflict resolution is pending or unconfirmed. Read its saved status before another choice.');}
      if(conflictReferences){
        if(!attemptToken)throw Error('Original conflict retention is unavailable; no request was sent.');
        referenceClaim=conflictReferences.retain({workspaceId,actor,conflict:canonical,revision:current.revision,resolution,payload});
        if(!referenceClaim||!conflictReferences.claimCurrent(referenceClaim))throw Error('The original request could not be retained on this device. No request was sent.');
        if(prepared)prepared.admit('confirm',attemptToken);else currentConflict(conflict,attemptToken);
        if(workRef.current!==current||!current.conflicts.includes(canonical)||!conflictReferences.claimOwned(referenceClaim))throw Error('The original conflict or retained reference changed before issue. No request was sent.');
      }
      entered=true;if(prepared)prepared.phase='issued';
      const body={revision:current.revision,resolution,payload};
      const response=publicationOwner?publicationOwner.readConflictResolution(current,canonical.id,body,{isCurrent:()=>statusIdentity.current?.userId===actor,canPublish:()=>owns()&&workRef.current===current,readFollowing}):api(`/workspaces/${workspaceId}/conflicts/${canonical.id}/resolve`,body);
      if(attemptToken)conflictAttempts.publish();
      const result=await response;responseWorkspace=result.workspace;
      if(owns()&&result.workspace?.id===workspaceId)accept(result.workspace);
      return {issued:true,outcome:'response'};
    }catch(error){
      responseWorkspace=error.workspace;
      if(prepared&&!entered)prepared.phase='retired';
      if(!owns())return {issued:entered,reason:error.message};
      if(error.workspace?.id===workspaceId)accept(error.workspace);
      fail(error.message);
      return {issued:entered,outcome:entered?(error.status>=400&&!error.transportFailure?'rejected':'unconfirmed'):'not-issued',reason:error.message};
    }finally{try{if(!entered&&referenceClaim)conflictReferences.abandon(referenceClaim);if(attemptToken){if(entered)conflictAttempts.settle(attemptToken);else conflictAttempts.abandon(attemptToken);}}finally{if(responseWorkspace)publicationOwner?.releaseDocumentResponse(responseWorkspace);}}
  }
  function readConflictAttempt(conflict){return conflictAttempts?.read({workspaceId:work?.id,actor:user?.id,conflict})??conflictReferences?.read(conflict)??null;}
  function reconcileConflictAttempts(){
    try{
      const current=workRef.current;
      if(!conflictAttempts||!originalSource||!conflictCurrent()||current.revision!==work.revision||!originalSource(current))return false;
      let changed=conflictReferences?.reconcile(current)===true;
      for(const conflict of current.conflicts||[]){
        if(!conflictCurrent()||workRef.current!==current||!originalSource(current))return changed;
        const subject={workspaceId:work.id,actor:user?.id,conflict};changed=conflictAttempts.reconcile(subject,current)||changed;
        if(conflictReferences&&conflict.status==='resolved'&&conflictReferences.read(conflict)===null&&conflictCurrent()&&workRef.current===current&&originalSource(current))changed=conflictAttempts.releaseConfirmed(subject)||changed;
      }
      return changed;
    }catch{return false;}
  }
  async function saveNamedVersion() {
    const intent=bookmarkRenderIntent,actor=user?.id,workspaceId=work.id,generation=loadGeneration.current;
    const owns=()=>isCurrentInteraction()&&workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor&&committedDraftAcceptance.current?.historyIndex===historyIndex;
    if(!owns())return;
    try {
      await action("bookmark", { label: bookmarkName.trim(), revision: historyIndex ?? work.revision }, true);
      if(!owns()||bookmarkNameIntent.current!==intent||loadGeneration.current!==generation)return;
      bookmarkNameIntent.current++;setBookmarkName("");setNotice("Named version saved.");
    } catch {}
  }
  function selectNamedVersion(revision) {
    if(!isCurrentInteraction()||workRef.current?.id!==work?.id||statusIdentity.current?.userId!==user?.id||committedDraftAcceptance.current?.historyIndex!==historyIndex)return;
    setPlaying(false);setHistoryIndex(revision);
  }
  return {readConflictAttempt,reconcileConflictAttempts,subscribeConflictAttempts:listener=>{const stop=conflictAttempts?.subscribe(listener),stopReferences=conflictReferences?.subscribe(listener);return()=>{stop?.();stopReferences?.();};},conflictAttemptsSnapshot:()=>String(conflictAttempts?.getSnapshot()??0)+':'+String(conflictReferences?.getSnapshot()??0),undo,previewRestore,restorePreviewCurrent,confirmVersionRestore,resolvePreservedConflict,preparePreservedConflict,applyPreparedConflict,saveNamedVersion,selectNamedVersion};
}
