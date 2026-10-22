import {api} from './api.js';

export function createWorkspaceRevisionCommands({historyIndex,readOnlyProject,work,user,state,range,bookmarkName,bookmarkNameIntent,restorePreview,workRef,statusIdentity,loadGeneration,committedDraftAcceptance,navigationPreviewRef,isCurrentInteraction=()=>true,retainedUndo,queue,accept,action,captureModalSession,isCurrentModalSession,setNotice,fail,setPlaying,setModal,setRestorePreview,setHistoryIndex,setBookmarkName}){
  const bookmarkRenderIntent=bookmarkNameIntent.current;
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
    try {
      if(!owns()||!editable())return;
      await queue.current.catch(() => {});
      if(!owns()||!editable())return;
      const result = await api(`/workspaces/${workspaceId}/undo`, { redo });
      if(!owns())return;
      accept(result.workspace); setNotice(redo ? "Your change was redone." : "Your change was undone.");
    } catch (error) { if(owns()){if (error.workspace) accept(error.workspace); fail(error.message);} }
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
      await action('restore',{revision:preview.revision});
      if(!ownsCompletion())return;
      setHistoryIndex(null);setPlaying(false);setModal(null);setRestorePreview(null);setNotice('Version restored as a new revision.');
    }catch{
      if(ownsCompletion())setRestorePreview({...preview,session,submitting:false});
    }
  }
  async function resolvePreservedConflict(conflict,resolution){
    const workspaceId=work.id,actor=user?.id;
    const owns=()=>isCurrentInteraction()&&workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor&&committedDraftAcceptance.current?.historyIndex===historyIndex;
    if(!owns())return;
    try{
      const current=workRef.current;
      if(historyIndex!==null||committedDraftAcceptance.current?.historyIndex!==null||navigationPreviewRef.current||current.owner!==actor&&current.roles?.[actor]==='viewer')throw new Error('Return to an editable live project to resolve conflicts.');
      if(current.revision!==work.revision)throw new Error('The project changed. Review the proposal and selected interval again before resolving it.');
      const canonical=(current.conflicts||[]).find(item=>item.id===conflict.id&&item.status==='open');
      if(!canonical)throw new Error('This proposal is no longer open in the reviewed workspace.');
      if(!['keep-current','apply-reviewed'].includes(resolution))throw new Error('Choose a supported proposal resolution.');
      const result=await api(`/workspaces/${workspaceId}/conflicts/${canonical.id}/resolve`,{revision:current.revision,resolution,payload:{start:range.start,end:range.end,sequence:canonical.payload.sequence}});
      if(owns()&&result.workspace?.id===workspaceId)accept(result.workspace);
    }catch(error){
      if(!owns())return;
      if(error.workspace?.id===workspaceId)accept(error.workspace);
      fail(error.message);
    }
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
  return {undo,previewRestore,restorePreviewCurrent,confirmVersionRestore,resolvePreservedConflict,saveNamedVersion,selectNamedVersion};
}
