import React, { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useId } from "react";
import {WindowArrangementContext} from './window-arrangement-context.js';
import {useOwnedFieldFocus} from './use-owned-field-focus.js';
import {waitForModalReturn} from './modal-focus-owner.js';
import {useCommitDiagnostic} from './use-commit-diagnostic.js';
import {beginPhaseRender,endPhaseRender} from '../shared/phase-diagnostic.js';
import {recordDiagnosticTrigger} from '../shared/commit-diagnostic.js';
import { reverseComplement } from "../shared/model.js";
import { editorWindowStart, editorWindowBounds } from "../shared/editor-window.js";
import { prepareAnalysisDraft } from '../shared/automatic-analysis.js';
import {recoverAcknowledgedDraft} from '../shared/editor-draft-recovery.js';
import {canonicalEditorEditSequences} from '../shared/editor-strand-snapshot.js';
import {clippedEditorTarget,editorTargetMatches,editorTransaction,validEditorPreview,changeEditorPreviewReplacement,editorReviewCaret,retainEditorPreviewCaret} from '../shared/editor-logical-target.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import ToolDraftStatus from './ToolDraftStatus.jsx';
import {download} from './api.js';
import {nativeEditorIntent,correctionEditorPreview} from '../shared/editor-input-intent.js';
import {createEditorDraftStorage,editorLifetimeIdentity,editorOperationCurrent,editorRetentionAllowsSubmission} from '../shared/editor-draft-storage.js';
import {attachNativeEditorSelection,attachNativeEditorInput,ownedSelectionReceipt,sameNativeSelectionContext} from '../shared/native-editor-selection.js';
import {useSketchPreparation} from './use-sketch-preparation.js';
import {sketchPayloadDigest,sameSketchBaseline,sketchAcknowledgementMatches} from '../shared/sketch-preparation-draft.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
import {createNeverIssuedFailure,isNeverIssuedFailure} from '../shared/never-issued-operation.js';
import {withEditStatus} from '../shared/edit-operation-descriptor.js';
import {undoSource} from '../shared/retained-undo.js';
import {acknowledgeEditFeedback,captureEditFeedback} from './edit-feedback-evidence.js';
import EditFeedback from './EditFeedback.js';
import {useNativeEditorViewport,nativeViewportOffset} from './use-native-editor-viewport.js';

/** Full native editing context with bounded viewed context and explicit bulk review. */
export default function InlineSequenceEditor({ state, range, onRange, onEdit, onAnnotate, onUndo, onRedo, registerUndoTargetProvider, undoStatus, onEditFeedback,editFeedback,onDismissEditFeedback,readEditEvidence,onDraft, bulkPreview, onBulkPreviewChange, showBulkPreview=true, acknowledgedEvents=[],acknowledgedRevision=0,readOnly = false, readOnlyDescription, onError, strand = "+", focusToken = 0, focusEnabled=true, sceneTypingRequest=null, recoveryKey = "", compact = false, viewport = null, annotationColor = "#66dfb1", syncPaused = false, canSync = () => true,userId,isLive=true,readSubmissionEvidence,submissionVersion,onOpenRecovery,annotationFocusRequest,annotationInputRef }) {
  const viewportObstructed=!!useContext(WindowArrangementContext)?.modal;
  const phaseRender=beginPhaseRender(globalThis.window,'InlineSequenceEditor',compact?'lens':'dock');
  useCommitDiagnostic('InlineSequenceEditor',compact?'lens':'dock');
  const reverse = strand === "-", id = useId();
  const shown = value => reverse ? reverseComplement(value) : value;
  const canonicalAuthoritative=state.sequence||'';
  const displayedAuthoritative=useMemo(()=>shown(canonicalAuthoritative),[canonicalAuthoritative,reverse]);
  const toCanonical = (a, b, length) => reverse ? { start: length - b, end: length - a } : { start: a, end: b };
  const [sequence, setSequence] = useState(()=>displayedAuthoritative);
  const [windowStart, setWindowStart] = useState(() => viewport ? editorWindowStart({ ...viewport, start: state.start, length: (state.sequence || '').length, strand }) : Math.max(0, (range?.start || 0) - 60));
  const [isFocused, setIsFocused] = useState(false);
  const previousRange = useRef(`${range?.start}:${range?.end}`);
  const labelOwner=JSON.stringify([userId??null,recoveryKey]);
  const [labelState,setLabelState]=useState(()=>({owner:labelOwner,text:''}));
  const label=labelState.owner===labelOwner?labelState.text:'';
  const setLabel=value=>setLabelState(previous=>{const text=typeof value==='function'?value(previous.owner===labelOwner?previous.text:''):value;return previous.owner===labelOwner&&previous.text===text?previous:{owner:labelOwner,text};});
  const labelIntent=useRef(0),labelRenderIntent=labelIntent.current;
  useLayoutEffect(()=>()=>{labelIntent.current++;},[]);
  const [saving, setSaving] = useState(0);
  const [failed, setFailed] = useState(null), [localBulk, setLocalBulk] = useState(null), [normalization, setNormalization] = useState("");
  const bulk=onBulkPreviewChange?bulkPreview:localBulk,setBulk=onBulkPreviewChange||setLocalBulk;
  const validBulk=validEditorPreview(bulk);
  const editableBulk=typeof bulk?.payload?.sequence==='string'&&validEditorPreview({...bulk,replacementDraft:undefined,payload:{...bulk?.payload,sequence:''},position:bulk?.payload?.start});
  const transaction = useRef(null);
  const composition=useRef(null),compositionEcho=useRef(null);
  const [compositionText,setCompositionText]=useState(null);
  const [compositionConflict,setCompositionConflict]=useState(false);
  const compositionConflictRef=useRef(false);
  const compositionBlocked=()=>!!composition.current||compositionConflictRef.current;
  const input = useRef(null), shadow = useRef(sequence), authoritative = useRef(state.sequence || "");
  const analysisDraft=useRef(null);
  const recoveryJournal=useRef(null);
  const queue = useRef(Promise.resolve()), pending = useRef(0), epoch = useRef(0);
  const deferred=useRef(false),retrying=useRef(false),syncPermission=useRef(null);
  syncPermission.current={syncPaused,canSync,readOnly};
  const maySend=()=>!syncPermission.current.readOnly&&!syncPermission.current.syncPaused&&syncPermission.current.canSync();
  const caret = useRef(null), before = useRef(null), focused = useRef(false);
  const logicalTarget=useRef(null);
  const [wholeSelection,setWholeSelection]=useState(null);
  const nativeSelectionReceipt=useRef(null),committedNativeSelection=useRef(null);
  const identity = `${state.genome}:${state.chrom}:${state.start}:${strand}`;
  // A gate reopening is not a new camera instruction. Null viewport suspends
  // following without forgetting the working source's last consumed intent.
  const followedViewport = useRef(viewport ? {identity,center:viewport.center} : null);
  const lifetimeIdentity=editorLifetimeIdentity(recoveryKey,identity);
  const lastIdentity = useRef(lifetimeIdentity),currentLifetime=useRef(lifetimeIdentity);currentLifetime.current=lifetimeIdentity;
  authoritative.current = displayedAuthoritative;
  const storageKey = recoveryKey ? `biolens:draft:${recoveryKey}:${identity}` : "";
  const draftStorage=useMemo(()=>createEditorDraftStorage({storage:()=>globalThis.localStorage,key:storageKey,strand,source:{genome:state.genome,chrom:state.chrom,start:state.start}}),[storageKey,strand]);
  const [,refreshRecovery]=useState(0),recoveryStatus=draftStorage.status();
  function retain(draft) {const receipt=draftStorage.retain(draft);refreshRecovery(value=>value+1);return receipt;}
  function clearRetained(version){const cleared=draftStorage.clear(version);refreshRecovery(value=>value+1);return cleared;}
  const [undoNotice,setUndoNotice]=useState(null);
  const undoProviderOwner=useMemo(()=>({}),[recoveryKey,userId,state.genome,state.chrom,state.start,state.source,declaredSourceVersion(state),readOnly,focusEnabled]);
  const [localFeedback,setLocalFeedback]=useState(null),[feedbackProblem,setFeedbackProblem]=useState(null);
  const feedbackLatest=useRef(null),feedbackOriginal=useRef(null),feedbackGeneration=useRef(0),feedbackCommitted=useRef(null);
  useLayoutEffect(()=>{feedbackCommitted.current=undoProviderOwner;return()=>{if(feedbackCommitted.current===undoProviderOwner)feedbackCommitted.current=null;if(feedbackOriginal.current?.owner===undoProviderOwner)feedbackOriginal.current=null;};},[undoProviderOwner]);
  function publishEditFeedback(descriptor,replace=false){
    if(feedbackCommitted.current!==undoProviderOwner||!replace&&feedbackLatest.current?.descriptor.operationId!==descriptor.operationId)return;
    if(replace)feedbackOriginal.current={owner:undoProviderOwner,descriptor};
    if(descriptor.persistence.state==='saved')feedbackOriginal.current=null;
    const next={owner:undoProviderOwner,descriptor};feedbackLatest.current=next;setLocalFeedback(next);setFeedbackProblem(null);onEditFeedback?.(descriptor);
  }
  function dismissEditFeedback(operationId){
    if(feedbackCommitted.current!==undoProviderOwner)return;
    if(feedbackOriginal.current?.owner===undoProviderOwner&&feedbackOriginal.current.descriptor.operationId===operationId)feedbackOriginal.current=null;
    if(editFeedback!==undefined){onDismissEditFeedback?.(operationId);return;}
    if(feedbackLatest.current?.owner===undoProviderOwner&&feedbackLatest.current.descriptor.operationId===operationId){feedbackLatest.current=null;setLocalFeedback(null);}
  }
  const displayedFeedback=editFeedback!==undefined?editFeedback:localFeedback?.owner===undoProviderOwner?localFeedback.descriptor:null;
  useLayoutEffect(()=>{
    const original=feedbackOriginal.current;
    if(editFeedback!==undefined&&original?.owner===undoProviderOwner&&editFeedback?.operationId!==original.descriptor.operationId)feedbackOriginal.current=null;
  },[editFeedback,undoProviderOwner]);
  function reconcileEditFeedback(journal,event=null){
    const original=feedbackOriginal.current;
    if(feedbackCommitted.current!==undoProviderOwner||original?.owner!==undoProviderOwner||feedbackLatest.current?.owner!==undoProviderOwner||feedbackLatest.current.descriptor.operationId!==original.descriptor.operationId||!displayedFeedback||displayedFeedback.operationId!==original.descriptor.operationId)return;
    const workspace=readEditEvidence?.({workspaceId:recoveryKey,userId});
    const receipt=event??workspace?.events?.find(item=>item?.id===original.descriptor.operationId);
    if(receipt?.id!==original.descriptor.operationId)return;
    publishEditFeedback(acknowledgeEditFeedback(original.descriptor,{workspace,event:receipt,journal}));
  }
  useLayoutEffect(()=>{
    const owner=undoProviderOwner;let active=true;
    if(!focusEnabled||readOnly||!isLive)return()=>{active=false;};
    const unregister=registerUndoTargetProvider?.(({closeTransaction=false}={})=>{
      if(!active||readOnly||!isLive||compositionBlocked())return null;
      const captured=draftStorage.captureCurrent(),journal=captured?.draft?.journal;
      if(!journal?.operations?.length)return draftStorage.isCurrentEmpty()?{acknowledgedTarget:true,display:{strand,selection:{start:range?.start??0,end:range?.end??0}}}:null;
      const transactionId=journal.operations.at(-1).payload?.transactionId??null;
      const operations=[];
      for(let index=journal.operations.length-1;index>=0;index--){const operation=journal.operations[index];if((operation.payload?.transactionId??null)!==transactionId)break;operations.unshift(operation);if(transactionId===null)break;}
      if(operations.length>1000)return null;
      if(closeTransaction)transaction.current=null;
      return {targetOperationIds:operations.map(operation=>operation.id),transactionId,baselineRevision:journal.baseRevision,
        source:{...journal.source,source:state.source,sourceVersion:declaredSourceVersion(state)},
        display:{strand,selection:{start:range?.start??0,end:range?.end??0}},journal:structuredClone(journal),operations:structuredClone(operations),storageVersion:captured.version};
    },owner);
    return()=>{active=false;unregister?.();};
  });
  function requestUndo(redo=false){
    if(committedClipboardOwner.current!==clipboardOwner||readOnly||compositionBlocked())return;
    const result=(redo?onRedo:onUndo)?.();
    if(result?.message)setUndoNotice({owner:labelOwner,message:result.message});
  }
  const visible = sequence.slice(windowStart, windowStart + 200);
  // The browser owns native word/line editing over the entire displayed DNA.
  // The small context remains presentation/review policy, never an offset base.
  const nativeValue=sequence;
  const outsideContext=(start,end)=>start<windowStart||end>windowStart+visible.length;
  const visibleBounds = editorWindowBounds({ windowStart, visibleLength: visible.length, length: sequence.length, start: state.start, strand });
  const report = error => onError?.(error?.message || String(error));
  function canEditRetained(){
    if(!failed||maySend()||readOnly||retrying.current||!failed.journal)return false;
    const proof=recoverAcknowledgedDraft({journal:failed.journal,events:acknowledgedEvents,authoritative:canonicalAuthoritative,currentSource:state});
    return proof.status==='ready'&&proof.intendedSequence===shown(shadow.current);
  }
  function annotationDNAReady(){
    if(bulk||pending.current||shadow.current!==displayedAuthoritative)return false;
    if(!failed)return true;
    try{const proof=failed.journal?recoverAcknowledgedDraft({journal:failed.journal,events:acknowledgedEvents,authoritative:canonicalAuthoritative,currentSource:state}):null;return proof?.status==='ready'&&proof.remaining.length===0&&shown(proof.intendedSequence)===displayedAuthoritative;}catch{return false;}
  }
  const failureBlocksEditing=!!failed&&!canEditRetained();
  const targetContext=()=>({identity,owner:recoveryKey,sequence:shadow.current,revision:state.sequenceRevision?.id,sourceVersion:declaredSourceVersion(state)});
  const clipboardOwner=useMemo(()=>({}),[recoveryKey,userId,identity,state.source,state.sequence,sequence,state.sequenceRevision?.id,declaredSourceVersion(state),readOnly,focusEnabled]);
  const committedClipboardOwner=useRef(null);
  useLayoutEffect(()=>{
    committedClipboardOwner.current=clipboardOwner;
    if(logicalTarget.current?.wholeSequence)logicalTarget.current=null;
    setWholeSelection(null);
    return()=>{if(committedClipboardOwner.current===clipboardOwner)committedClipboardOwner.current=null;};
  },[clipboardOwner]);
  const ownsClipboard=event=>committedClipboardOwner.current===clipboardOwner&&focusEnabled&&input.current===event.currentTarget&&input.current?.ownerDocument?.activeElement===input.current;
  function retireWholeSelection(){if(committedClipboardOwner.current!==clipboardOwner)return;if(logicalTarget.current?.wholeSequence)logicalTarget.current=null;setWholeSelection(null);}
  function selectWholeSequence(event){
    if(!ownsClipboard(event)||bulk||compositionBlocked()||!shadow.current.length)return false;
    event.preventDefault();transaction.current=null;before.current=null;
    logicalTarget.current={start:0,end:shadow.current.length,...targetContext(),wholeSequence:true};
    setWholeSelection({owner:clipboardOwner,count:shadow.current.length});
    input.current.setSelectionRange(0,shadow.current.length);
    nativeSelectionReceipt.current=ownedSelectionReceipt(input.current,nativeSelectionContext());
    onRange?.(toCanonical(0,shadow.current.length,shadow.current.length));
    return true;
  }
  function copyWholeSequence(event,cut=false){
    const logical=logicalTarget.current;if(!logical?.wholeSequence)return;
    event.preventDefault();
    if(!ownsClipboard(event)||compositionBlocked()||!editorTargetMatches(logical,targetContext()))return;
    try{
      if(typeof event.clipboardData?.setData!=='function')throw Error('Clipboard data is unavailable.');
      event.clipboardData.setData('text/plain',shadow.current.slice(logical.start,logical.end));
    }catch{report('Whole-sequence copy failed. No DNA was removed; use sequence export or try copying again.');return;}
    if(cut&&!readOnly&&!pending.current&&!bulk&&!failureBlocksEditing&&!draftStorage.status().blocked)commit({start:logical.start,end:logical.end,sequence:''},logical.start,false,true,logical.start<windowStart||logical.end>windowStart+visible.length);
  }
  const nativeSelectionContext=()=>({lifetime:lifetimeIdentity,windowStart:0,strand,sequence:shadow.current,revision:state.sequenceRevision?.id,sourceVersion:declaredSourceVersion(state),visible:nativeValue,annotationStart:range?.start,annotationEnd:range?.end});
  useNativeEditorViewport({owner:clipboardOwner,inputRef:input,
    obstructed:viewportObstructed,
    waitUntilReady:({signal})=>waitForModalReturn(input.current?.ownerDocument,signal),
    target:nativeViewportOffset({center:viewport?.center,start:state.start,length:sequence.length,strand}),
    value:nativeValue,
    enabled:!!viewport&&focusEnabled&&!isFocused&&!focused.current&&!saving&&!pending.current&&!failed&&!bulk&&!compositionBlocked()&&!draftStorage.status().blocked&&!draftStorage.status().draft&&shadow.current===displayedAuthoritative,
    readCurrent:()=>committedClipboardOwner.current===clipboardOwner&&currentLifetime.current===lifetimeIdentity&&lastIdentity.current===lifetimeIdentity
      &&!focused.current&&!pending.current&&!compositionBlocked()&&shadow.current===displayedAuthoritative,
  });
  const [annotationMessage,setAnnotationMessage]=useState('');
  const annotationCapability={isLive,readOnly:readOnly||!isLive};
  const annotationBaseline=()=>({genome:state.genome,chrom:state.chrom,start:state.start,sequenceRevisionId:sequenceRevision(state).id,sourceVersion:declaredSourceVersion(state),range:{start:range?.start??0,end:range?.end??0},strand,color:annotationColor});
  const annotationPresentation=useRef(null),annotationMounted=useRef(false);
  const annotationParts=[userId,recoveryKey,isLive,readOnly,state.genome,state.chrom,state.start,sequenceRevision(state).id,declaredSourceVersion(state),canonicalAuthoritative,range?.start,range?.end,strand,annotationColor];
  if(!annotationPresentation.current||annotationParts.some((value,index)=>value!==annotationPresentation.current.parts[index]))annotationPresentation.current={parts:annotationParts};
  const annotationToken=annotationPresentation.current;
  const annotationCurrent=()=>annotationMounted.current&&annotationPresentation.current===annotationToken&&currentLifetime.current===lifetimeIdentity;
  useLayoutEffect(()=>{annotationMounted.current=true;return()=>{annotationMounted.current=false;};},[]);
  useLayoutEffect(()=>{setAnnotationMessage('');},[annotationToken]);
  const annotationPreparation=useSketchPreparation({workspaceId:recoveryKey,userId,kind:'inline-highlight',ownershipToken:annotationToken,isCurrent:annotationCurrent,readSubmissionEvidence,submissionVersion});
  const annotationFocusRef=useOwnedFieldFocus({request:annotationFocusRequest,owner:annotationToken,isCurrent:annotationCurrent,enabled:focusEnabled&&!readOnly&&isLive&&annotationPreparation.parsed.status!=='unknown',inputRef:annotationInputRef});
  const unknownAnnotationRaw=useMemo(()=>{if(annotationPreparation.parsed.status!=='unknown')return '';try{return (JSON.stringify(annotationPreparation.parsed.raw)??String(annotationPreparation.parsed.raw)).slice(0,262144)}catch{return 'Unrecognized preparation cannot be serialized; its original stored value is retained.'}},[annotationPreparation.parsed.status,annotationPreparation.parsed.raw]);
  const annotationSeen=useRef(null),annotationAcknowledged=useRef(null);
  useEffect(()=>{
    const draft=annotationPreparation.parsed.record?.draft,seen=annotationSeen.current,sameOwner=seen?.workspaceId===recoveryKey&&seen?.userId===userId,previous=sameOwner?seen.draft:null;
    let confirmed=false;
    if(!draft&&previous){
      const ack=annotationAcknowledged.current;
      confirmed=ack?.workspaceId===recoveryKey&&ack?.userId===userId&&ack?.draftId===previous.draftId&&ack?.generation===previous.generation;
      if(!confirmed)try{const evidence=readSubmissionEvidence?.({workspaceId:recoveryKey,userId});confirmed=evidence?.workspaceId===recoveryKey&&(seen.submissions||[]).some(item=>item.draftId===previous.draftId&&item.generation===previous.generation&&evidence.events?.some(event=>sketchAcknowledgementMatches(item,'inline-highlight',{workspaceId:recoveryKey,event})));}catch{}
    }
    const clearMirror=!draft&&previous&&confirmed&&!readOnly&&isLive&&labelIntent.current===seen.inputGeneration;
    annotationSeen.current={workspaceId:recoveryKey,userId,draft:draft??(previous&&!clearMirror?previous:null),submissions:annotationPreparation.parsed.record?.submissions.length?annotationPreparation.parsed.record.submissions:sameOwner?seen.submissions:[],inputGeneration:draft&&previous&&sameSketchBaseline(previous,draft)?seen.inputGeneration:(!draft&&previous?seen.inputGeneration:labelIntent.current)};
    if(!sameOwner){setLabel(draft?.text??'');setAnnotationMessage('');}
    else if(draft&&(!previous||!sameSketchBaseline(previous,draft)))setLabel(draft.text);
    else if(clearMirror)setLabel(current=>current===previous.text?'':current);
  },[annotationPreparation.parsed.record?.draft,recoveryKey,userId,readOnly,isLive,annotationToken,submissionVersion]);
  useLayoutEffect(()=>{
    const node=input.current,previous=committedNativeSelection.current,context=nativeSelectionContext();
    // An old queued native event cannot reinterpret offsets in a new source.
    // A subsequent differing native selection is eligible without another gesture.
    if(previous&&node&&!sameNativeSelectionContext(previous.context,context))nativeSelectionReceipt.current=ownedSelectionReceipt(node,context);
    committedNativeSelection.current={node,context,select,captureInput:value=>{if(!readOnly&&!bulk&&!compositionBlocked()&&!failureBlocksEditing&&focusEnabled)before.current=value;},isCurrent:()=>currentLifetime.current===context.lifetime&&lastIdentity.current===context.lifetime&&shadow.current===context.sequence};
  });
  useLayoutEffect(()=>{
    const node=input.current;if(!node)return;
    const offSelection=attachNativeEditorSelection(node,()=>committedNativeSelection.current,nativeSelectionReceipt),offInput=attachNativeEditorInput(node,()=>committedNativeSelection.current);
    return()=>{offSelection();offInput();};
  },[lifetimeIdentity]);
  useEffect(() => () => { epoch.current++; }, []);

  useEffect(() => {
    if (lastIdentity.current===lifetimeIdentity && !readOnly && failed && failed.sequence === displayedAuthoritative) {const proof=failed.journal?recoverAcknowledgedDraft({journal:failed.journal,events:acknowledgedEvents,authoritative:state.sequence||'',currentSource:state}):null;if(proof?.status==='ready'&&!proof.remaining.length){reconcileEditFeedback(failed.journal);setFailed(null);deferred.current=false;recoveryJournal.current=null;clearRetained();}}
    const changedOwner=lastIdentity.current !== lifetimeIdentity;
    if (changedOwner) {
      composition.current=null;compositionEcho.current=null;compositionConflictRef.current=false;setCompositionText(null);setCompositionConflict(false);
      epoch.current++;
      pending.current = 0;
      setSaving(0);
      lastIdentity.current = lifetimeIdentity;
      logicalTarget.current=null;
      analysisDraft.current=null;
      recoveryJournal.current=null;
      deferred.current=false;
      retrying.current=false;
      setFailed(null);
    }
    if (!pending.current && (!failed||changedOwner)) {
      analysisDraft.current=null;
      shadow.current = displayedAuthoritative;
      setSequence(shadow.current);
    }
  }, [state.sequence, lifetimeIdentity,acknowledgedEvents,saving]);

  useEffect(() => {
      if(readOnly||pending.current)return;
      const saved = draftStorage.status().draft;
      if (saved) {
        const proof=saved.journal?recoverAcknowledgedDraft({journal:saved.journal,events:acknowledgedEvents,authoritative:canonicalAuthoritative,currentSource:state}):null;
        if(proof?.status==='ready'&&!proof.remaining.length){reconcileEditFeedback(saved.journal);deferred.current=false;setFailed(null);clearRetained();return;}
        recoveryJournal.current=saved.journal||null;
        deferred.current=true;
        shadow.current = saved.sequence; setSequence(saved.sequence); setFailed({ ...saved, message: "Recovered a local draft. Review and retry syncing." });
        onDraft?.({owner:recoveryKey,genome:state.genome,chrom:state.chrom,start:state.start,parentSequence:shown(saved.parentSequence||''),sequence:shown(saved.sequence),sequenceRevision:null,status:'recovered'});
      }
  }, [draftStorage,readOnly]);

  useLayoutEffect(() => {
    if(composition.current)return;
    // An unresolved working target retains the current copyable window/caret.
    if(range==null)return;
    const rangeKey = `${range?.start}:${range?.end}`;
    const changedRange = previousRange.current !== rangeKey;
    previousRange.current = rangeKey;
    if (viewport && !focused.current && !changedRange) return;
    const canonicalStart = Math.max(0, Math.min(sequence.length, range?.start || 0));
    const canonicalEnd = Math.max(canonicalStart, Math.min(sequence.length, range?.end ?? canonicalStart));
    const { start, end } = toCanonical(canonicalStart, canonicalEnd, sequence.length);
    if (start < windowStart || start > windowStart + 199 || (!focused.current && end > windowStart + 200)) {
      setWindowStart(Math.max(0, start - 60));
    }
    if (!focused.current||changedRange&&clippedEditorTarget({start,end},windowStart,visible.length)) caret.current = { start, end };
  }, [range?.start, range?.end, sequence.length, windowStart, strand]);

  useLayoutEffect(() => {
    // Camera orientation is deliberately irrelevant. Do not move an active
    // typing window, pending transaction, recovered draft, or bulk preview.
    if (!viewport || isFocused || saving || failed || bulk) return;
    const prior=followedViewport.current;
    if(prior?.identity===identity&&Object.is(prior.center,viewport.center))return;
    followedViewport.current={identity,center:viewport.center};
    caret.current = null;
    setWindowStart(editorWindowStart({ center: viewport.center, start: state.start, length: sequence.length, strand }));
  }, [viewport?.center, state.start, identity, sequence.length, isFocused, saving, failed, bulk]);

  useEffect(() => {
    if (!focusToken || !focusEnabled || readOnly || bulk || sceneTypingRequest) return;
    const next = toCanonical(range?.start || 0, range?.end ?? range?.start ?? 0, sequence.length);
    const nextWindow=Math.max(0,next.start-40),clipped=clippedEditorTarget(next,nextWindow,Math.min(200,sequence.length-nextWindow));
    logicalTarget.current=clipped?{...clipped,...targetContext()}:null;
    setWindowStart(nextWindow); caret.current = next;
    input.current?.focus({ preventScroll: true });
  }, [focusToken]);

  useLayoutEffect(()=>{
    const request=sceneTypingRequest;
    if(!request||request.status!=='pending'||!focusEnabled)return;
    if(readOnly||!isLive||bulk||failed||pending.current||compositionBlocked()||draftStorage.status().blocked||draftStorage.status().draft||shadow.current!==displayedAuthoritative){request.refuse('Scene typing is retained. Resolve the existing draft, edit preview, composition or recovery warning before typing at this target.');return;}
    const admitted=request.claim({workspaceId:recoveryKey,userId,genome:state.genome,chrom:state.chrom,start:state.start,revision:state.sequenceRevision?.id,sourceVersion:declaredSourceVersion(state),sequence:canonicalAuthoritative,range,strand,surface:compact?'lens':'dock'});
    if(!admitted)return;
    const target=toCanonical(admitted.range.start,admitted.range.end,shadow.current.length),position=target.start+admitted.text.length,nextWindow=Math.max(0,target.start-40),fullTarget=!!clippedEditorTarget(target,nextWindow,Math.min(200,shadow.current.length-nextWindow));
    setWindowStart(nextWindow);
    try{
      const outcome=commit({start:target.start,end:target.end,sequence:admitted.text},position,false,false,fullTarget);
      request.finish(outcome,'Scene typing is retained; the existing editor could not retain or preview this change safely.');
      if(outcome){input.current?.focus({preventScroll:true});}
    }catch(error){
      request.finish(false,'Scene typing was interrupted. Review the existing editor recovery and retained text before any deliberate retry; no replacement was submitted.');
      epoch.current++;pending.current=0;setSaving(0);deferred.current=true;
      setFailed({sequence:shadow.current,parentSequence:displayedAuthoritative,journal:recoveryJournal.current,message:error.message||'Scene typing could not complete safely.'});
      report(error);
    }
  },[sceneTypingRequest,focusEnabled]);

  useLayoutEffect(() => {
    if (composition.current||!input.current || !caret.current) return;
    // A scene handoff commits inside an earlier layout effect. Its new text
    // and window have not rendered yet; applying the caret to the old window
    // lets the browser clamp it, losing the insertion point for the next key.
    if (sequence !== shadow.current) return;
    const { start, end } = caret.current;
    const clipped=clippedEditorTarget({start,end},windowStart,visible.length);
    const whole=logicalTarget.current?.wholeSequence&&logicalTarget.current.start===start&&logicalTarget.current.end===end&&editorTargetMatches(logicalTarget.current,targetContext());
    logicalTarget.current=whole?{start,end,...targetContext(),wholeSequence:true}:clipped?{...clipped,...targetContext()}:null;
    input.current.setSelectionRange(Math.max(0,start),Math.max(0,end));
    nativeSelectionReceipt.current=ownedSelectionReceipt(input.current,nativeSelectionContext());
    caret.current = null;
  });

  function select() {
    if(compositionBlocked())return;
    if (!input.current || !focused.current) return;
    if(logicalTarget.current)return; // Programmatic clipped selection is not a new logical target.
    // A native user selection wins over any pending external caret update.
    caret.current = null;
    onRange?.(toCanonical(input.current.selectionStart,input.current.selectionEnd,shadow.current.length));
    return true;
  }

  function edit(event) {
    if(bulk)return;
    if(compositionConflictRef.current)return;
    if(composition.current||event.nativeEvent?.isComposing){setCompositionText(event.target.value);return;}
    if(compositionEcho.current===event.target.value){compositionEcho.current=null;return;}
    compositionEcho.current=null;
    const intent=nativeEditorIntent(nativeValue,event.target.value,before.current);
    before.current = null;
    const {start,end,sequence:inserted}=intent;
    const logical=logicalTarget.current;
    if(!intent.valid){retainCorrection(intent.raw,logical?.start??start,logical?.end??end,{start:event.target.selectionStart-start,end:event.target.selectionEnd-start});return;}
    if(logical&&!editorTargetMatches(logical,targetContext())){report('Selected DNA changed. The full target is retained; select it again before editing.');return;}
    const payload = { start: logical?.start??start, end: logical?.end??end, sequence: inserted };
    if (payload.start === payload.end && !inserted) return;
    const position = logical?payload.start+inserted.length:event.target.selectionStart;
    commit(payload,position,false,false,outsideContext(payload.start,payload.end));
  }

  function retainCorrection(raw,start,end,reviewCaret){
    if(readOnly||failed&&!canEditRetained()||bulk||draftStorage.status().blocked||compositionBlocked())return;
    transaction.current=null;
    setBulk(correctionEditorPreview({context:logicalTarget.current||targetContext(),start,end,raw,strand,caret:reviewCaret}));
  }

  function commit(payload, position, confirmed = false, atomic=false, fullTarget=false, onApplied=null) {
    if (readOnly || failed&&!canEditRetained() || draftStorage.status().blocked || compositionBlocked()) return false;
    if (!confirmed && (fullTarget||Math.max(payload.end - payload.start, payload.sequence.length) > 1000)) { setBulk({schema:'biolens-native-edit-preview/1', payload, position,context:targetContext(),canonicalRange:toCanonical(payload.start,payload.end,shadow.current.length),strand }); return 'preview'; }
    const expectedSequence = shadow.current;
    const nextFull = shadow.current.slice(0, payload.start) + payload.sequence + shadow.current.slice(payload.end);
    if (nextFull.length > 100000) {
      report(new Error("Sequence limit is 100,000 bases."));
      return false;
    }
    shadow.current = nextFull;
    setSequence(nextFull);
    caret.current = { start: position, end: position };
    recordDiagnosticTrigger(globalThis.window,'editor-range');
    onRange?.(toCanonical(position, position, nextFull.length));
    const now = Date.now();
    const grouping=editorTransaction(transaction.current,now,atomic,()=>crypto.randomUUID());transaction.current=grouping.next;
    logicalTarget.current=null;
    const canonicalPayload = { ...toCanonical(payload.start, payload.end, expectedSequence.length), sequence: shown(payload.sequence), transactionId: grouping.id, strand };
    const canonical=canonicalEditorEditSequences({expected:expectedSequence,next:nextFull,authoritative:canonicalAuthoritative,displayedAuthoritative,reverse});
    const operationId=crypto.randomUUID();
    if(!pending.current&&!deferred.current&&(authoritative.current===expectedSequence||!recoveryJournal.current))recoveryJournal.current={baseSequence:canonical.expected,baseRevision:acknowledgedRevision,source:{genome:state.genome,chrom:state.chrom,start:state.start},operations:[]};
    recoveryJournal.current.operations.push({id:operationId,payload:canonicalPayload,expectedSequence:canonical.expected,nextSequence:canonical.next});
    recordDiagnosticTrigger(globalThis.window,'editor-retain-begin');
    const retention=retain({sequence:nextFull,parentSequence:authoritative.current,journal:recoveryJournal.current,time:Date.now()});
    recordDiagnosticTrigger(globalThis.window,'editor-retain-end');
    if(!editorRetentionAllowsSubmission(retention)){
      // A concurrent owner replaced storage after the initial read. Preserve
      // both snapshots, but do not submit this unpersisted conflicting operation.
      epoch.current++;pending.current=0;setSaving(0);
      setFailed({...retention.draft,message:retention.message||'Recovery ownership changed; submission was stopped.'});
      report(retention.message||'Recovery ownership changed; submission was stopped.');
      return false;
    }
    recordDiagnosticTrigger(globalThis.window,'editor-prepare-begin');
    // Recovered journals retain exact DNA, but may not retain a verified mapping.
    // Never invent that mapping when extending a recovered local-only draft.
    const feedbackBaseline=recoveryJournal.current.operations.length===1&&canonical.expected===canonicalAuthoritative?sequenceRevision(state).id:analysisDraft.current?.sequenceRevision?.id??null;
    const feedbackBeforeState=state.sequence===canonical.expected&&sequenceRevision(state).id===feedbackBaseline
      ?{...state,sequenceRevision:sequenceRevision(state)}
      :analysisDraft.current?.sequence===canonical.expected&&analysisDraft.current.sequenceRevision?.id===feedbackBaseline
        ?{...state,sequence:analysisDraft.current.sequence,sequenceRevision:analysisDraft.current.sequenceRevision}:null;
    const draft=canonical.expected!==canonicalAuthoritative&&!analysisDraft.current?.sequenceRevision
      ?{sequence:canonical.next,sequenceRevision:null}
      :prepareAnalysisDraft(state,analysisDraft.current,canonicalPayload,`draft:${operationId}`);
    recordDiagnosticTrigger(globalThis.window,'editor-prepare-end');
    analysisDraft.current=draft;
    let descriptor=null;
    try{
      descriptor=captureEditFeedback({operationId,transactionId:grouping.id,actorId:userId,workspaceId:recoveryKey,source:undoSource(state),baseline:{acknowledgedRevision,sequenceRevision:feedbackBaseline},beforeSequence:canonical.expected,beforeState:feedbackBeforeState,splice:canonicalPayload,strand,draftGeneration:++feedbackGeneration.current,mapping:feedbackBaseline&&draft.sequenceRevision?{status:'mapped',beforeRevision:feedbackBaseline,afterRevision:draft.sequenceRevision.id,provenance:{kind:'canonical-working-splice'}}:null});
      publishEditFeedback(descriptor,true);
    }catch(error){if(feedbackCommitted.current===undoProviderOwner){feedbackOriginal.current=null;feedbackLatest.current=null;setLocalFeedback(null);if(displayedFeedback)onDismissEditFeedback?.(displayedFeedback.operationId);setFeedbackProblem({owner:undoProviderOwner,reason:`Exact edit explanation unavailable: ${error.message} The original edit is still retained and handled normally.`});}}
    recordDiagnosticTrigger(globalThis.window,'editor-draft-publication');
    onDraft?.({...draft,operationId,owner:recoveryKey,genome:state.genome,chrom:state.chrom,start:state.start,parentSequence:canonicalAuthoritative,status:'pending',...(descriptor?{editDescriptor:descriptor}:{})});
    if(!maySend()||deferred.current){
      deferred.current=true;
      setFailed({...retention.draft,message:'Local draft retained. Resume sync, then retry to save these edits.'});
      if(descriptor)publishEditFeedback(withEditStatus(descriptor,'sync-paused'));
      onApplied?.();
      return 'retained';
    }
    pending.current++;
    recordDiagnosticTrigger(globalThis.window,'editor-saving');
    setSaving(pending.current);
    if(descriptor)publishEditFeedback(withEditStatus(descriptor,'saving'));
    const generation = epoch.current;
    const currentOperation=()=>editorOperationCurrent(lifetimeIdentity,generation,currentLifetime.current,epoch.current);
    queue.current = queue.current.catch(() => {}).then(async () => {
      if (!currentOperation()) return;
      if(!maySend()||deferred.current){
        deferred.current=true;pending.current--;setSaving(pending.current);
        if(descriptor)publishEditFeedback(withEditStatus(descriptor,'sync-paused'));
        setFailed({...draftStorage.status().draft,message:'Local draft retained. Resume sync, then retry to save these edits.'});
        onApplied?.();return;
      }
      try {
        recordDiagnosticTrigger(globalThis.window,'editor-submit-queue');
        const acknowledged=await onEdit(canonicalPayload, { expectedSequence: canonical.expected,operationId });
        if (currentOperation()) {
          if(descriptor)publishEditFeedback(acknowledgeEditFeedback(descriptor,{workspace:readEditEvidence?.({workspaceId:recoveryKey,userId}),event:acknowledged,journal:recoveryJournal.current}));
          pending.current--;
          setSaving(pending.current);
          if (!pending.current&&!deferred.current) clearRetained(retention.version);
          onApplied?.();
        }
      } catch (error) {
        if (!currentOperation()) return;
        epoch.current++;
        deferred.current=true;
        pending.current = 0;
        setSaving(0);
        const draft = { sequence: shadow.current, parentSequence: expectedSequence,journal:recoveryJournal.current, message: error.message, time: Date.now() };
        retain(draft); setFailed(draft);
        if(descriptor)publishEditFeedback(withEditStatus(descriptor,error.status===409||error.conflict?'conflict':'outcome-unconfirmed'));
        report(error);
      }
    });
    return 'queued';
  }

  async function retry() {
    if(!failed||!maySend()||draftStorage.status().blocked||pending.current||saving)return;
    const retention=retain(failed);
    if(!editorRetentionAllowsSubmission(retention)){report(retention.message);return;}
    const generation=epoch.current,capturedStorage=draftStorage;
    const currentOperation=()=>editorOperationCurrent(lifetimeIdentity,generation,currentLifetime.current,epoch.current);
    if(failed.journal){
      const recovery=recoverAcknowledgedDraft({journal:failed.journal,events:acknowledgedEvents,authoritative:canonicalAuthoritative,currentSource:state});
      if(recovery.status!=='ready'){report(recovery.reason);return;}
      try{
        retrying.current=true;setSaving(1);
        for(const operation of recovery.remaining){
          if(!currentOperation()||!maySend())return;
          const receipt=await onEdit(operation.payload,{expectedSequence:operation.expectedSequence,operationId:operation.id,retry:true});
          if(currentOperation())reconcileEditFeedback(failed.journal,receipt);
        }
        if(!currentOperation())return;
        reconcileEditFeedback(failed.journal);
        setFailed(null);deferred.current=false;recoveryJournal.current=null;
        capturedStorage.clear(retention.version);refreshRecovery(value=>value+1);
      }catch(error){if(currentOperation())report(error);}
      finally{if(currentOperation()){retrying.current=false;setSaving(0);}}
      return;
    }
    if (authoritative.current !== failed.parentSequence) { report("The saved DNA changed. Copy the local draft and compare it before resolving this conflict."); return; }
    try {
      retrying.current=true;setSaving(1);
      const old = failed.parentSequence, next = failed.sequence;
      let start = 0; while (start < old.length && start < next.length && old[start] === next[start]) start++;
      let suffix = 0; while (suffix < old.length - start && suffix < next.length - start && old.at(-1 - suffix) === next.at(-1 - suffix)) suffix++;
      if(!maySend())return;
      await onEdit({ ...toCanonical(start, old.length - suffix, old.length), sequence: shown(next.slice(start, next.length - suffix)), transactionId: crypto.randomUUID(), strand }, { expectedSequence: shown(old), retry:true });
      if(currentOperation()){setFailed(null);deferred.current=false;capturedStorage.clear(retention.version);refreshRecovery(value=>value+1);}
    } catch (error) { if(currentOperation())report(error); } finally { if(currentOperation()){retrying.current=false;setSaving(0);} }
  }

  async function annotate() {
    if(!annotationCurrent())return;
    if (!range || range.end <= range.start || saving || readOnly || compositionBlocked()) return;
    if(!annotationDNAReady()){setAnnotationMessage('Sync or resolve retained DNA draft before highlighting');return;}
    if(!Number.isSafeInteger(range.start)||!Number.isSafeInteger(range.end)||range.start<0||range.end>canonicalAuthoritative.length||label.length>200||!/^#[0-9a-f]{6}$/i.test(annotationColor)){setAnnotationMessage('Select a valid interval in the saved working sequence and a valid highlight name/color.');return;}
    if(labelIntent.current!==labelRenderIntent)return;
    const recovery=annotationPreparation.recovery;
    if(!recovery||!isLive){setAnnotationMessage('Verified live account ownership is required before saving a highlight.');return;}
    const generation=epoch.current,context=nativeSelectionContext();
    const owns=()=>annotationCurrent()&&editorOperationCurrent(lifetimeIdentity,generation,currentLifetime.current,epoch.current)&&labelIntent.current===labelRenderIntent&&!syncPermission.current.readOnly&&sameNativeSelectionContext(context,committedNativeSelection.current?.context)&&context.annotationStart===committedNativeSelection.current?.context.annotationStart&&context.annotationEnd===committedNativeSelection.current?.context.annotationEnd;
    const payload={ start: range.start, end: range.end, label: label.trim() || "Highlight", color: annotationColor, strand };
    const parsed=recovery.read();if(parsed.status==='unknown'){setAnnotationMessage('Unrecognized highlight preparation retained; review it before creating another.');return;}
    const baseline=annotationBaseline(),previous=parsed.record?.draft;
    const draft=previous&&previous.text===label&&sameSketchBaseline(previous.baseline,baseline)?previous:{draftId:previous?.draftId??crypto.randomUUID(),generation:previous?previous.generation+1:0,text:label,baseline};
    const saved=recovery.setDraft(draft,annotationCapability);if(!['updated','unchanged'].includes(saved.status)){setAnnotationMessage(saved.message);return;}
    const operationId=crypto.randomUUID(),claim=recovery.claimSubmission({operationId,draftId:draft.draftId,generation:draft.generation,payloadDigest:sketchPayloadDigest(payload)},annotationCapability);
    if(!claim.canIssue){setAnnotationMessage(claim.message);return;}
    const issueIdentity={operationId,userId,workspaceId:recoveryKey,type:'annotation'},readJournalEntries=()=>{const evidence=readSubmissionEvidence?.({workspaceId:recoveryKey,userId});if(!evidence||!Array.isArray(evidence.journalEntries))throw Error('Canonical recovery status unavailable');return evidence.journalEntries;};
    if(!annotationCurrent()){recovery.observeFailure(operationId,createNeverIssuedFailure('Highlight context changed before issue; no request was sent.',{ticket:claim.issueTicket,identity:issueIdentity,readJournalEntries}));return;}
    setAnnotationMessage('Highlight request issued; awaiting its original acknowledgment.');
    try {
      const event=await onAnnotate(payload,{operationId,issueTicket:claim.issueTicket});
      const confirmed=sketchAcknowledgementMatches(claim.submission,'inline-highlight',{workspaceId:recoveryKey,event});
      if(confirmed)annotationAcknowledged.current={workspaceId:recoveryKey,userId,draftId:draft.draftId,generation:draft.generation};
      recovery.observeAck({workspaceId:recoveryKey,event});
      if(owns()&&confirmed){labelIntent.current++;setLabel("");setAnnotationMessage('Highlight saved.');}
      else if(owns())setAnnotationMessage('Acknowledgment is not yet verified. Find the original operation under Edit > Review edit conflicts > Original save operations.');
    } catch (error) {recovery.observeFailure(operationId,error);if(owns()){setAnnotationMessage(isNeverIssuedFailure(error,issueIdentity)?'Highlight was not sent. Your preparation is retained.':'Highlight outcome is unconfirmed. Find the original operation under Edit > Review edit conflicts > Original save operations; do not create a replacement.');report(error);} }
  }
  function changeAnnotationLabel(event){if(!annotationCurrent())return;const recovery=annotationPreparation.recovery;if(recovery?.read().status==='unknown'){setAnnotationMessage('Unrecognized preparation retained; copy and review it before deliberate discard.');return;}labelIntent.current++;const text=event.target.value;setLabel(text);setAnnotationMessage('');if(recovery){const previous=recovery.read().record?.draft;recovery.setDraft({draftId:previous?.draftId??crypto.randomUUID(),generation:previous?previous.generation+1:0,text,baseline:annotationBaseline()},annotationCapability);}}
  function discardUnknownAnnotation(expectedRaw=annotationPreparation.parsed.raw){if(!annotationCurrent()||readOnly||!isLive||!annotationPreparation.recovery)return;const result=annotationPreparation.recovery.discardUnknown(expectedRaw,annotationCapability);if(annotationCurrent())setAnnotationMessage(result.message);}

  return endPhaseRender(phaseRender,<section className={`inline-sequence-editor${compact ? " is-lens" : ""}`} aria-label="Direct DNA editing">
    <div className="inline-editor-heading">
      <label htmlFor={id}>Edit working DNA · {strand} strand · 5′ → 3′</label>
      <small>Viewed context {(visibleBounds.start + (visible.length ? 1 : 0)).toLocaleString()}–{visibleBounds.end.toLocaleString()} · {sequence.length.toLocaleString()} bases in native editing context · {saving ? "Saving edits…" : readOnly ? (readOnlyDescription||"Read-only playback") : "Working DNA"}</small>
    </div>
    <div className="sequence-focus-status">{range==null? "Working target unavailable — no editing interval is bound" : range?.start === range?.end ? `Insert at boundary ${range?.start || 0}` : `Replace bases ${(range?.start || 0) + 1}–${range?.end || 0} (${(range?.end || 0) - (range?.start || 0)} bp)`}{state.genome !== "custom" && <span> · Working copy of {state.genome} {state.chrom}; reference retained</span>}</div>
    {wholeSelection?.owner===clipboardOwner&&logicalTarget.current?.wholeSequence&&<small role="status">{wholeSelection.count} bases selected · whole {readOnly?'recorded':'intended working'} sequence · {strand} displayed strand. Copy uses this displayed orientation; changes outside viewed context require review.</small>}
    <textarea id={id} ref={input} value={compositionText??nativeValue} readOnly={readOnly || failureBlocksEditing || compositionConflict || !!bulk || recoveryStatus.blocked}
      rows={2} spellCheck={false} autoCapitalize="characters" autoCorrect="off" aria-label="Edit DNA bases directly"
      placeholder="Type A, C, G, T or N to create DNA"
      onFocus={() => { focused.current = true; setIsFocused(true); }} onBlur={() => { focused.current = false; setIsFocused(false); transaction.current = null;retireWholeSelection(); }}
      onCopy={event=>copyWholeSequence(event)} onCut={event=>copyWholeSequence(event,true)}
      onCompositionStart={event=>{composition.current={sequence:shadow.current,identity,start:event.target.selectionStart,end:event.target.selectionEnd};caret.current=null;before.current=null;setCompositionText(event.target.value);}}
      onCompositionEnd={event=>{const active=composition.current;if(!active)return;composition.current=null;
        if(active.sequence!==shadow.current||active.identity!==identity){compositionConflictRef.current=true;setCompositionText(event.target.value);setCompositionConflict(true);report('DNA changed during composition. Composition text is retained for copying; no edit was submitted.');return;}
        const text=event.target.value;setCompositionText(null);before.current={value:active.sequence,start:active.start,end:active.end,type:'insertCompositionText'};edit(event);compositionEcho.current=text;
      }}
      onPaste={event => {
        event.preventDefault(); if (readOnly || failed&&!canEditRetained() || bulk || compositionBlocked()) return;
        const raw = event.clipboardData.getData("text"), text = raw.replace(/\s/g, "").toUpperCase();
        transaction.current = null;
        const logical=logicalTarget.current;
        const start = logical?.start??event.target.selectionStart, end = logical?.end??event.target.selectionEnd;
        if (/[^ACGTRYSWKMBDHVN]/i.test(raw.replace(/\s/g,''))) {retainCorrection(raw,start,end);return;}
        setNormalization(raw !== text ? `Paste normalized: ${raw.length - raw.replace(/\s/g, "").length} whitespace characters removed; uppercase DNA.` : "");
        if(logical&&!editorTargetMatches(logical,targetContext())){report('Selected DNA changed. The full target is retained; select it again before editing.');return;}
        commit({start,end,sequence:text},start+text.length,false,true,outsideContext(start,end));
      }}
      onBeforeInput={event => { if(composition.current)return;before.current = { value: nativeValue, start: event.target.selectionStart, end: event.target.selectionEnd, type: event.nativeEvent.inputType || before.current?.type }; }}
      onKeyDown={event => {
        if(committedClipboardOwner.current!==clipboardOwner)return;
        if(compositionBlocked()||event.nativeEvent.isComposing||event.keyCode===229){event.stopPropagation();return;}
        if(event.key==='Escape'){logicalTarget.current=null;setWholeSelection(null);if(!readOnly&&!pending.current)setBulk(null);transaction.current=null;}
        if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='a'){selectWholeSequence(event);return;}
        if(bulk&&['Backspace','Delete'].includes(event.key)){event.preventDefault();return;}
        if ((event.ctrlKey || event.metaKey) && ["z", "y"].includes(event.key.toLowerCase()) && (readOnly || onUndo)) { event.preventDefault(); transaction.current = null; if (readOnly) { event.stopPropagation(); return; } requestUndo(event.key.toLowerCase() === "y" || event.shiftKey); return; }
        if (event.key.startsWith("Arrow")||['Home','End','PageUp','PageDown'].includes(event.key)) {transaction.current = null;logicalTarget.current=null;setWholeSelection(null);nativeSelectionReceipt.current=null;}
        // React's synthetic beforeInput does not expose inputType consistently
        // across browsers. Preserve the actual insertion/deletion coordinate,
        // especially in repeated-base runs where string diffs are ambiguous.
        if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1 && !/^[ACGTRYSWKMBDHVN]$/i.test(event.key)) {
          event.preventDefault();
          const logical=logicalTarget.current;retainCorrection(event.key,logical?.start??event.target.selectionStart,logical?.end??event.target.selectionEnd);
          return;
        }
        if (!event.ctrlKey && !event.metaKey && (event.key.length === 1 || ["Backspace", "Delete"].includes(event.key))) {
          before.current = { value: nativeValue, start: event.target.selectionStart, end: event.target.selectionEnd,
            type: event.key === "Backspace" ? "deleteContentBackward" : event.key === "Delete" ? "deleteContentForward" : "insertText" };
        }
      }}
      onChange={edit} onSelect={select} onPointerDown={() => {if(committedClipboardOwner.current!==clipboardOwner)return;transaction.current=null;logicalTarget.current=null;setWholeSelection(null);nativeSelectionReceipt.current=null;}} onMouseDown={() => {if(committedClipboardOwner.current!==clipboardOwner)return;transaction.current = null;logicalTarget.current=null;setWholeSelection(null);nativeSelectionReceipt.current=null; }} onMouseUp={select} onKeyUp={select} />
    {reverse && <small>Canonical (+) preview: {reverseComplement(visible)}</small>}
    <EditFeedback descriptor={displayedFeedback} onDismiss={dismissEditFeedback}/>
    {feedbackProblem?.owner===undoProviderOwner&&<p role="status">{feedbackProblem.reason}</p>}
    {compositionConflict&&<p role="alert">DNA changed during composition. Copy the retained text before discarding it; it has not been submitted. <button onClick={()=>{compositionConflictRef.current=false;setCompositionText(null);setCompositionConflict(false);}}>Discard conflicting composition</button></p>}
    {normalization && <small role="status">{normalization}</small>}
    {(recoveryStatus.blocked||recoveryStatus.message)&&<div role="alert" className="editor-recovery-warning"><p>{recoveryStatus.message}{recoveryStatus.blocked?' Original persisted text is retained; editing is blocked until you explicitly resolve or discard it.':''}</p>
      {recoveryStatus.raw!==null&&<button onClick={()=>download('biolens-original-recovery.txt',recoveryStatus.raw)}>Export original recovery text</button>}
      {recoveryStatus.draft&&<button onClick={()=>download('biolens-memory-recovery.json',JSON.stringify(recoveryStatus.draft))}>Export current recovery draft</button>}
      <button disabled={readOnly||saving>0} onClick={()=>{if(readOnly||pending.current)return;if(draftStorage.discard()){setFailed(null);deferred.current=false;recoveryJournal.current=null;analysisDraft.current=null;onDraft?.(null);shadow.current=displayedAuthoritative;setSequence(displayedAuthoritative);}refreshRecovery(value=>value+1);}}>Discard retained recovery snapshot</button></div>}
    {syncPaused&&<p role="status">Sync paused. DNA edits stay in local recovery until you resume and retry.</p>}
    {failed && <div role="alert">{failed.message}<button onClick={retry} disabled={saving > 0||!maySend()}>Retry sync</button><button onClick={() => navigator.clipboard.writeText(shown(shadow.current)).catch(report)}>Copy recovered DNA</button></div>}
    {bulk && showBulkPreview && <div className="bulk-edit-preview" role="dialog" aria-label="Review bulk DNA edit">
      {editableBulk?<>
        <p>Replace {bulk.payload.end - bulk.payload.start} bases {validBulk?`with ${bulk.payload.sequence.length} bases`:`with an unvalidated replacement (${(bulk.replacementDraft??bulk.payload.sequence).length} characters)`}. Canonical interval [{bulk.canonicalRange.start}, {bulk.canonicalRange.end}); {bulk.strand} input strand. Review annotations before applying.</p>
        {bulk.correctionReason&&<p role="alert">{bulk.correctionReason} Original DNA is unchanged. Correct the retained replacement, then explicitly apply or cancel.</p>}
        <label>Replacement DNA ({bulk.strand} input strand)<textarea aria-label="Reviewed replacement DNA" autoFocus={!readOnly} value={bulk.replacementDraft??bulk.payload.sequence} readOnly={readOnly||saving>0} spellCheck={false}
          onFocus={event=>{const node=event.currentTarget,caret=editorReviewCaret(bulk.reviewCaret,node.value.length);node.setSelectionRange(caret.start,caret.end);}}
          onChange={event=>{if(readOnly||saving||pending.current)return;const text=event.target.value,reviewCaret=editorReviewCaret({start:event.target.selectionStart,end:event.target.selectionEnd},text.length);setBulk(current=>changeEditorPreviewReplacement(current,text,reviewCaret));}}
          onSelect={event=>{if(readOnly||saving||pending.current)return;const start=event.target.selectionStart,end=event.target.selectionEnd;setBulk(current=>retainEditorPreviewCaret(current,{start,end},{readOnly,pending:pending.current>0}));}}
          onKeyDown={event=>{if(event.key==='Escape'&&!readOnly&&!pending.current){event.stopPropagation();setBulk(null);}}}/></label>
        {!validBulk&&<p role="alert">Replacement draft is retained. Use only DNA IUPAC symbols; whitespace, U and gaps are not converted. The result must fit 100,000 bases.</p>}
      </>:<p role="alert">Retained edit preview has an unsupported or invalid snapshot. Export it for recovery or cancel; it cannot be applied.</p>}
      <ToolDraftStatus workspaceId={recoveryKey}/><button onClick={()=>download('biolens-retained-edit-preview.json',JSON.stringify(bulk,null,2))}>Export retained edit preview</button>
      <button disabled={!validBulk||readOnly||failureBlocksEditing||compositionText!==null||compositionConflict||saving>0} onClick={() => {if(!validBulk||readOnly||failed&&!canEditRetained()||compositionBlocked()||pending.current)return;if(!editorTargetMatches(bulk.context,targetContext())||shadow.current!==displayedAuthoritative&&!canEditRetained()){report('DNA or source changed after preview. Preview retained; cancel and select the target again.');return;}const captured=bulk;commit(bulk.payload, bulk.position, true,true,false,()=>setBulk(current=>current===captured?null:current)); }}>Apply bulk edit</button><button disabled={readOnly||saving>0} onClick={() => {if(!readOnly&&!pending.current)setBulk(null);}}>Cancel</button>
    </div>}
    <div className="inline-annotation-controls">
      <input ref={annotationFocusRef} aria-label="Name highlighted DNA annotation" placeholder="Name highlighted sequence" value={label}
        maxLength={200} disabled={readOnly||annotationPreparation.parsed.status==='unknown'} onChange={changeAnnotationLabel}
        onKeyDown={event => { if (event.key === "Enter"&&!event.nativeEvent.isComposing&&event.keyCode!==229) { event.preventDefault(); annotate(); } }} />
      <button type="button" disabled={readOnly || compositionText!==null || saving > 0 || !range || range.end <= range.start || !annotationDNAReady()} title={!annotationDNAReady()?'Sync or resolve retained DNA draft before highlighting':undefined} onClick={annotate}>Annotate highlight</button>
      {!annotationDNAReady()&&<small role="status">Sync or resolve retained DNA draft before highlighting</small>}
      {(annotationMessage||annotationPreparation.evidenceError)&&<small role="status">{annotationMessage||annotationPreparation.evidenceError}</small>}
      <small role="status">{annotationPreparation.storageStatus.message}</small>
      {annotationPreparation.evidenceError&&annotationMessage&&<small role="status">{annotationPreparation.evidenceError}</small>}
      {annotationPreparation.parsed.status==='unknown'&&<details><summary>Review unrecognized highlight preparation</summary><p>Copy this retained preparation before deliberate discard. Preview is limited to 262,144 characters; the original stored value is not rewritten. Issued requests may still complete; discarding preparation does not cancel or remove their original recovery operations.</p><textarea aria-label="Unrecognized highlight preparation" readOnly value={unknownAnnotationRaw}/><button type="button" disabled={readOnly||!isLive||!annotationPreparation.verified} onClick={()=>discardUnknownAnnotation()}>Discard unrecognized highlight preparation</button></details>}
      {!!annotationPreparation.parsed.record?.submissions.length&&<button type="button" onClick={onOpenRecovery} disabled={!onOpenRecovery}>Review original highlight operation (Edit &gt; Review edit conflicts)</button>}
      {undoStatus!==undefined?(undoStatus?.message&&<span role="status">{undoStatus.message}</span>):undoNotice?.owner===labelOwner&&<span role="status">{undoNotice.message}</span>}
      {onUndo && <button disabled={readOnly || compositionText!==null} onClick={()=>requestUndo()}>Undo</button>}{onRedo && <button disabled={readOnly || compositionText!==null} onClick={()=>requestUndo(true)}>Redo</button>}
      <small>{range?.end > range?.start ? `${range.end - range.start} bases highlighted` : "Drag across bases to select"}</small>
    </div>
  </section>);
}
