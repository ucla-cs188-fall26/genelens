import {useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import {acknowledgedLocalDraft} from '../shared/acknowledged-local-draft.js';
import {recordDiagnosticTrigger} from '../shared/commit-diagnostic.js';
import {acceptEditorDraft,editorDraftOrigin} from '../shared/accept-editor-draft.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {withEditStatus} from '../shared/edit-operation-descriptor.js';
import {prepareAnalysisDraft} from '../shared/automatic-analysis.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
import {undoSource} from '../shared/retained-undo.js';
import {acknowledgeEditFeedback,captureEditFeedback} from './edit-feedback-evidence.js';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
import {advancedEditPayload,prepareAdvancedEditPreview} from '../shared/advanced-edit-preview.js';
const preparedAdvancedEdits=new WeakMap();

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

export function createWorkspaceDraftCommands({state,work,user,workRef,recoveryRetry,action,range,editSequence,setNotice,fail,strand='+',onEditFeedback,onEditFeedbackUnavailable,onEditNotIssued,onEditorDraft,readEditEvidence,selectionIntent,exactSelectionScope}){
  let feedbackGeneration=0;
  const scopedTarget=selectionIntent!==undefined||exactSelectionScope!==undefined;
  const targetReady=!!selectionIntent&&!!exactSelectionScope&&['object','function'].includes(typeof exactSelectionScope)&&['capture','isCurrent','getSelectionSnapshot'].every(key=>typeof selectionIntent[key]==='function');
  const formTarget=targetReady?selectionIntent.capture():null;
  const sourceCurrent=targetReady?createSettingsSourceGuard({...work,state}):null;
  function targetReason(){
    const current=workRef.current;
    if(state.selection?.kind==='interval-set'||current?.state.selection?.kind==='interval-set')return 'Choose one contiguous interval before editing DNA.';
    if(!scopedTarget)return null;
    if(!targetReady)return 'The exact edit target connection is unavailable. Review the current target before editing DNA.';
    try{
      if(state.browsingReference||!sourceCurrent(current))return 'The original editable source changed. Review the current target before editing DNA.';
      const records=selectionIntent.getSelectionSnapshot(exactSelectionScope);
      if(!Array.isArray(records))return 'The exact edit target connection is unavailable. Review the current target before editing DNA.';
      if(records.some(record=>record.phase==='pending'))return 'Wait for the current selection to be confirmed before editing DNA.';
      if(records.length)return 'The selection outcome is unconfirmed. Choose and confirm one contiguous interval before editing DNA.';
      if(!selectionIntent.isCurrent(formTarget))return 'The exact edit target changed. Review the current target before editing DNA.';
      return null;
    }catch{return 'The exact edit target connection is unavailable. Review the current target before editing DNA.';}
  }
  function editDNA(payload, { expectedSequence, operationId, retry = false }) {
    if (state.selection?.kind === "interval-set") return Promise.reject(new Error("Choose one contiguous interval before editing DNA."));
    if (workRef.current?.id !== work.id) return Promise.reject(new Error("Workspace switched. Your draft is retained locally."));
    if (workRef.current.state.sequence !== expectedSequence) return Promise.reject(new Error("DNA changed while typing. Your draft is retained for conflict review."));
    if(retry&&recoveryRetry.current?.workspaceId===work.id&&recoveryRetry.current.userId===user?.id&&!['permanent','conflict'].includes(recoveryRetry.current.controller.state().status))recoveryRetry.current.controller.start({status:'saved'});
    return action("edit", payload, false, null, operationId);
  }
  const identity={workspaceId:work?.id,userId:user?.id},unavailable='The original editable source is unavailable. Review this edit in its original workspace.';
  function baseAdmissionReason(){
    const before=targetReason();if(before)return before;
    if(workRef.current?.id!==work?.id||readEditEvidence&&!readEditEvidence(identity))return unavailable;
    const after=targetReason();return after||(workRef.current?.id!==work?.id?unavailable:null);
  }
  function reviewAdmissionReason(isReviewCurrent,phase){
    const before=baseAdmissionReason();if(before)return before;
    try{if(typeof isReviewCurrent!=='function'||isReviewCurrent(phase)!==true)return 'This advanced edit review changed or closed. Prepare a current review before applying DNA.';}catch{return 'This advanced edit review changed or closed. Prepare a current review before applying DNA.';}
    return baseAdmissionReason();
  }
  async function issueEdit(mode,prepared=null) {
    let descriptor=null,actionEntered=false;
    const admissionReason=()=>prepared?reviewAdmissionReason(prepared.isReviewCurrent,'confirm'):baseAdmissionReason();
    const refuse=reason=>{
      prepared?.onRefuse(reason);
      if(descriptor&&!actionEntered)try{onEditNotIssued?.(descriptor);}catch{/* Presentation cleanup cannot admit a refused operation. */}
      return fail(reason);
    };
    const initialReason=admissionReason();if(initialReason)return refuse(initialReason);
    const current=workRef.current;
    const owner=current;
    const active=()=>workRef.current?.id===owner.id&&(!readEditEvidence||!!readEditEvidence(identity));
    const operationId=crypto.randomUUID(),payload=prepared?.payload??advancedEditPayload(mode,range,editSequence);
    let refusal=null;const retiredTarget={};
    const requireTarget=()=>{refusal=admissionReason();if(refusal)throw retiredTarget;};
    try{
      const draft=prepareAnalysisDraft(current.state,null,payload,`draft:${operationId}`);
      descriptor=captureEditFeedback({operationId,actorId:user?.id,workspaceId:current.id,source:undoSource(current.state),baseline:{acknowledgedRevision:current.revision,sequenceRevision:sequenceRevision(current.state).id},beforeSequence:current.state.sequence,beforeState:{...current.state,sequenceRevision:sequenceRevision(current.state)},splice:{...payload,sequence:payload.sequence.toUpperCase()},strand,draftGeneration:++feedbackGeneration,mapping:{status:'mapped',beforeRevision:sequenceRevision(current.state).id,afterRevision:draft.sequenceRevision.id,provenance:{kind:'canonical-working-splice'}}});
      requireTarget();onEditFeedback?.(descriptor);
      requireTarget();onEditorDraft?.({...draft,operationId,owner:current.id,genome:current.state.genome,chrom:current.state.chrom,start:current.state.start,parentSequence:current.state.sequence,status:'pending',editDescriptor:descriptor});
      requireTarget();onEditFeedback?.(withEditStatus(descriptor,'saving'));
    }catch(error){if(error===retiredTarget)return refuse(refusal);if(active()){onEditFeedbackUnavailable?.();setNotice(`Exact edit explanation unavailable: ${error.message} The original operation will still be handled normally.`);}}
    const beforeIssue=admissionReason();if(beforeIssue)return refuse(beforeIssue);
    try {
      actionEntered=true;
      prepared?.onIssue();
      const event=await action('edit',payload,false,null,operationId);
      if(!active())return;
      const journal={baseRevision:owner.revision,baseSequence:owner.state.sequence,source:owner.state,operations:[{id:operationId,payload,expectedSequence:owner.state.sequence,nextSequence:owner.state.sequence.slice(0,payload.start)+payload.sequence.toUpperCase()+owner.state.sequence.slice(payload.end)}]};
      const confirmed=descriptor?acknowledgeEditFeedback(descriptor,{workspace:readEditEvidence?.(identity)||workRef.current,event,journal}):null;
      if(confirmed)onEditFeedback?.(confirmed);
      setNotice(confirmed?.persistence.state==='saved'?`Sequence edit saved to version history at revision ${confirmed.persistence.revision}.`:'Original edit outcome is unconfirmed. Reconcile its existing operation before retrying.');
    } catch(error) {if(active()&&descriptor)onEditFeedback?.(withEditStatus(descriptor,error.status===409||error.conflict?'conflict':'outcome-unconfirmed'));}
  }
  function applyEdit(mode){return issueEdit(mode);}
  function prepareAdvancedEdit(mode,{isReviewCurrent}={}){
    const reason=!targetReady?'The owned advanced edit review connection is unavailable.':reviewAdmissionReason(isReviewCurrent,'prepare');
    if(reason){fail(reason);return {prepared:false,reason};}
    const preview=prepareAdvancedEditPreview({mode,state,range,replacementDNA:editSequence,strand,workspaceId:work.id,revision:work.revision});
    const after=reviewAdmissionReason(isReviewCurrent,'prepare');if(after){fail(after);return {prepared:false,reason:after};}
    const receipt=Object.freeze({}),entry={workspaceId:work.id,actorId:user?.id,phase:'prepared',promise:null,reason:null};
    entry.confirm=()=>{
      if(entry.phase!=='prepared')return entry.promise;
      const refused=reviewAdmissionReason(isReviewCurrent,'confirm');
      if(refused){entry.phase='retired';entry.reason=refused;fail(refused);return entry.promise=Promise.resolve({issued:false,reason:refused});}
      entry.phase='confirming';
      const attempt=issueEdit(mode,{payload:preview.payload,isReviewCurrent,onIssue:()=>{entry.phase='issued';},onRefuse:reason=>{entry.reason=reason;}});
      entry.promise=Promise.resolve(attempt).then(()=>{const issued=entry.phase==='issued';if(!issued)entry.phase='retired';return {issued,reason:entry.reason};},error=>{if(entry.phase!=='issued')entry.phase='retired';throw error;});
      return entry.promise;
    };
    preparedAdvancedEdits.set(receipt,entry);return Object.freeze({prepared:true,preview,receipt});
  }
  function applyPreparedEdit(receipt){
    const entry=preparedAdvancedEdits.get(receipt);
    if(!entry||entry.workspaceId!==work?.id||entry.actorId!==user?.id){const reason='The original prepared edit is unavailable. Prepare a current review before applying DNA.';fail(reason);return Promise.resolve({issued:false,reason});}
    return entry.confirm();
  }
  return {editDNA,applyEdit,prepareAdvancedEdit,applyPreparedEdit};
}
