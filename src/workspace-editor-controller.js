import {useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import {acknowledgedLocalDraft} from '../shared/acknowledged-local-draft.js';
import {recordDiagnosticTrigger} from '../shared/commit-diagnostic.js';
import {acceptEditorDraft,editorDraftOrigin} from '../shared/accept-editor-draft.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';

export function useAcknowledgedEditorDraft({localDraft,work,setLocalDraft}){
  useEffect(()=>{
    if(!localDraft)return;
    const acknowledged=localDraft.owner!==work?.id?null:acknowledgedLocalDraft(localDraft,work);
    if(acknowledged!==null)return;
    recordDiagnosticTrigger(globalThis.window,'ack-draft-clear');
    setLocalDraft(previous=>previous===localDraft?acknowledged:previous?.owner!==work?.id?null:acknowledgedLocalDraft(previous,work));
  },[work?.id,work?.state.sequence,work?.state.sequenceRevision?.id,localDraft]);
}

export function useEditorDraftAcceptance({work,historyIndex,workRef,automaticPublisher,setLocalDraft}){
  const committedDraftAcceptance=useRef(null);
  useLayoutEffect(()=>{committedDraftAcceptance.current={origin:editorDraftOrigin(work),historyIndex};},[work,historyIndex]);
  useLayoutEffect(()=>()=>{committedDraftAcceptance.current=null;},[]);
  const onEditorDraft=useMemo(()=>{
    const origin=editorDraftOrigin(work);
    return draft=>acceptEditorDraft({origin,committed:committedDraftAcceptance.current,currentWork:workRef.current,draft,publisher:automaticPublisher,setDraft:setLocalDraft});
  },[work?.id,work?.state.genome,work?.state.chrom,work?.state.start,automaticPublisher]);
  return {committedDraftAcceptance,onEditorDraft};
}

export function useAutomaticDraftContext({work,historyIndex,browsingOutsideProject,sourceData,draftPending,localDraft,automaticPublicationContext,automaticPublisher}){
  useLayoutEffect(()=>{
    const expected=browsingOutsideProject?sourceData:draftPending?{...work.state,sequence:localDraft.sequence,sequenceRevision:localDraft.sequenceRevision}:work?.state;
    automaticPublicationContext.current={owner:work?.id,historyIndex,domain:browsingOutsideProject?'reference':'project',sequence:expected?.sequence,genome:expected?.genome,chrom:expected?.chrom,start:expected?.start,revision:browsingOutsideProject?'initial':expected?.sequenceRevision?.id||'initial',sourceVersion:expected?declaredSourceVersion(expected):null};
    automaticPublisher.reconcileContext();
  },[work,historyIndex,browsingOutsideProject,sourceData,draftPending,localDraft]);
}

export function createWorkspaceDraftCommands({state,work,user,workRef,recoveryRetry,action,range,editSequence,setNotice,fail}){
  function editDNA(payload, { expectedSequence, operationId, retry = false }) {
    if (state.selection?.kind === "interval-set") return Promise.reject(new Error("Choose one contiguous interval before editing DNA."));
    if (workRef.current?.id !== work.id) return Promise.reject(new Error("Workspace switched. Your draft is retained locally."));
    if (workRef.current.state.sequence !== expectedSequence) return Promise.reject(new Error("DNA changed while typing. Your draft is retained for conflict review."));
    if(retry&&recoveryRetry.current?.workspaceId===work.id&&recoveryRetry.current.userId===user?.id&&!['permanent','conflict'].includes(recoveryRetry.current.controller.state().status))recoveryRetry.current.controller.start({status:'saved'});
    return action("edit", payload, false, null, operationId);
  }
  async function applyEdit(mode) {
    if (state.selection?.kind === "interval-set") return fail("Choose one contiguous interval before editing DNA.");
    try {
      await action("edit", {
        start: range.start,
        end: mode === "insert" ? range.start : range.end,
        sequence: mode === "delete" ? "" : editSequence.replace(/\s/g, ""),
      });
      setNotice("Sequence edit saved to version history.");
    } catch {}
  }
  return {editDNA,applyEdit};
}
