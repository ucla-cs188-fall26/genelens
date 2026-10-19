import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useId } from "react";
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
import {attachNativeEditorSelection,ownedSelectionReceipt,sameNativeSelectionContext} from '../shared/native-editor-selection.js';

/** Bounded native text editing; queued edits remain optimistic while saving. */
export default function InlineSequenceEditor({ state, range, onRange, onEdit, onAnnotate, onUndo, onRedo, onDraft, bulkPreview, onBulkPreviewChange, showBulkPreview=true, acknowledgedEvents=[],acknowledgedRevision=0,readOnly = false, onError, strand = "+", focusToken = 0, recoveryKey = "", compact = false, viewport = null, annotationColor = "#66dfb1", syncPaused = false, canSync = () => true }) {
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
  const [label, setLabel] = useState("");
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
  const nativeSelectionReceipt=useRef(null),committedNativeSelection=useRef(null);
  const identity = `${state.genome}:${state.chrom}:${state.start}:${strand}`;
  const lifetimeIdentity=editorLifetimeIdentity(recoveryKey,identity);
  const lastIdentity = useRef(lifetimeIdentity),currentLifetime=useRef(lifetimeIdentity);currentLifetime.current=lifetimeIdentity;
  authoritative.current = displayedAuthoritative;
  const storageKey = recoveryKey ? `biolens:draft:${recoveryKey}:${identity}` : "";
  const draftStorage=useMemo(()=>createEditorDraftStorage({storage:()=>globalThis.localStorage,key:storageKey,strand,source:{genome:state.genome,chrom:state.chrom,start:state.start}}),[storageKey,strand]);
  const [,refreshRecovery]=useState(0),recoveryStatus=draftStorage.status();
  function retain(draft) {const receipt=draftStorage.retain(draft);refreshRecovery(value=>value+1);return receipt;}
  function clearRetained(version){const cleared=draftStorage.clear(version);refreshRecovery(value=>value+1);return cleared;}
  const visible = sequence.slice(windowStart, windowStart + 200);
  const visibleBounds = editorWindowBounds({ windowStart, visibleLength: visible.length, length: sequence.length, start: state.start, strand });
  const report = error => onError?.(error?.message || String(error));
  function canEditRetained(){
    if(!failed||maySend()||readOnly||retrying.current||!failed.journal)return false;
    const proof=recoverAcknowledgedDraft({journal:failed.journal,events:acknowledgedEvents,authoritative:canonicalAuthoritative,currentSource:state});
    return proof.status==='ready'&&proof.intendedSequence===shown(shadow.current);
  }
  const failureBlocksEditing=!!failed&&!canEditRetained();
  const targetContext=()=>({identity,owner:recoveryKey,sequence:shadow.current,revision:state.sequenceRevision?.id,sourceVersion:declaredSourceVersion(state)});
  const nativeSelectionContext=()=>({lifetime:lifetimeIdentity,windowStart,strand,sequence:shadow.current,revision:state.sequenceRevision?.id,sourceVersion:declaredSourceVersion(state),visible,annotationStart:range?.start,annotationEnd:range?.end});
  useLayoutEffect(()=>{
    const node=input.current,previous=committedNativeSelection.current,context=nativeSelectionContext();
    // An old queued native event cannot reinterpret offsets in a new source.
    // A subsequent differing native selection is eligible without another gesture.
    if(previous&&node&&!sameNativeSelectionContext(previous.context,context))nativeSelectionReceipt.current=ownedSelectionReceipt(node,context);
    committedNativeSelection.current={node,context,select,isCurrent:()=>currentLifetime.current===context.lifetime&&lastIdentity.current===context.lifetime&&shadow.current===context.sequence};
  });
  useLayoutEffect(()=>{
    const node=input.current;if(!node)return;
    return attachNativeEditorSelection(node,()=>committedNativeSelection.current,nativeSelectionReceipt);
  },[lifetimeIdentity]);
  useEffect(() => () => { epoch.current++; }, []);

  useEffect(() => {
    if (lastIdentity.current===lifetimeIdentity && !readOnly && failed && failed.sequence === displayedAuthoritative) {const proof=failed.journal?recoverAcknowledgedDraft({journal:failed.journal,events:acknowledgedEvents,authoritative:state.sequence||'',currentSource:state}):null;if(proof?.status==='ready'&&!proof.remaining.length){setFailed(null);deferred.current=false;recoveryJournal.current=null;clearRetained();}}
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
        if(proof?.status==='ready'&&!proof.remaining.length){deferred.current=false;setFailed(null);clearRetained();return;}
        recoveryJournal.current=saved.journal||null;
        deferred.current=true;
        shadow.current = saved.sequence; setSequence(saved.sequence); setFailed({ ...saved, message: "Recovered a local draft. Review and retry syncing." });
        onDraft?.({owner:recoveryKey,genome:state.genome,chrom:state.chrom,start:state.start,parentSequence:shown(saved.parentSequence||''),sequence:shown(saved.sequence),sequenceRevision:null,status:'recovered'});
      }
  }, [draftStorage,readOnly]);

  useLayoutEffect(() => {
    if(composition.current)return;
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
    caret.current = null;
    setWindowStart(editorWindowStart({ center: viewport.center, start: state.start, length: sequence.length, strand }));
  }, [viewport?.center, state.start, identity, sequence.length, isFocused, saving, failed, bulk]);

  useEffect(() => {
    if (!focusToken || readOnly || bulk) return;
    const next = toCanonical(range?.start || 0, range?.end ?? range?.start ?? 0, sequence.length);
    const nextWindow=Math.max(0,next.start-40),clipped=clippedEditorTarget(next,nextWindow,Math.min(200,sequence.length-nextWindow));
    logicalTarget.current=clipped?{...clipped,...targetContext()}:null;
    setWindowStart(nextWindow); caret.current = next;
    input.current?.focus({ preventScroll: true });
  }, [focusToken]);

  useLayoutEffect(() => {
    if (composition.current||!input.current || !caret.current) return;
    const { start, end } = caret.current;
    const clipped=clippedEditorTarget({start,end},windowStart,visible.length);
    logicalTarget.current=clipped?{...clipped,...targetContext()}:null;
    input.current.setSelectionRange(Math.max(0, start - windowStart), Math.max(0, end - windowStart));
    nativeSelectionReceipt.current=ownedSelectionReceipt(input.current,nativeSelectionContext());
    caret.current = null;
  });

  function select() {
    if(compositionBlocked())return;
    if (!input.current || !focused.current) return;
    if(logicalTarget.current)return; // Programmatic clipped selection is not a new logical target.
    // A native user selection wins over any pending external caret update.
    caret.current = null;
    onRange?.(toCanonical(windowStart + input.current.selectionStart, windowStart + input.current.selectionEnd, shadow.current.length));
    return true;
  }

  function edit(event) {
    if(bulk)return;
    if(compositionConflictRef.current)return;
    if(composition.current||event.nativeEvent?.isComposing){setCompositionText(event.target.value);return;}
    if(compositionEcho.current===event.target.value){compositionEcho.current=null;return;}
    compositionEcho.current=null;
    const intent=nativeEditorIntent(visible,event.target.value,before.current);
    before.current = null;
    const {start,end,sequence:inserted}=intent;
    const logical=logicalTarget.current;
    if(!intent.valid){retainCorrection(intent.raw,logical?.start??windowStart+start,logical?.end??windowStart+end,{start:event.target.selectionStart-start,end:event.target.selectionEnd-start});return;}
    if(logical&&!editorTargetMatches(logical,targetContext())){report('Selected DNA changed. The full target is retained; select it again before editing.');return;}
    const payload = { start: logical?.start??windowStart + start, end: logical?.end??windowStart + end, sequence: inserted };
    if (payload.start === payload.end && !inserted) return;
    const position = logical?payload.start+inserted.length:windowStart + event.target.selectionStart;
    commit(payload, position,false,false,!!logical);
  }

  function retainCorrection(raw,start,end,reviewCaret){
    if(readOnly||failed&&!canEditRetained()||bulk||draftStorage.status().blocked||compositionBlocked())return;
    transaction.current=null;
    setBulk(correctionEditorPreview({context:logicalTarget.current||targetContext(),start,end,raw,strand,caret:reviewCaret}));
  }

  function commit(payload, position, confirmed = false, atomic=false, fullTarget=false, onApplied=null) {
    if (readOnly || failed&&!canEditRetained() || draftStorage.status().blocked || compositionBlocked()) return;
    if (!confirmed && (fullTarget||Math.max(payload.end - payload.start, payload.sequence.length) > 1000)) { setBulk({schema:'biolens-native-edit-preview/1', payload, position,context:targetContext(),canonicalRange:toCanonical(payload.start,payload.end,shadow.current.length),strand }); return; }
    const expectedSequence = shadow.current;
    const nextFull = shadow.current.slice(0, payload.start) + payload.sequence + shadow.current.slice(payload.end);
    if (nextFull.length > 100000) {
      report(new Error("Sequence limit is 100,000 bases."));
      return;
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
      return;
    }
    recordDiagnosticTrigger(globalThis.window,'editor-prepare-begin');
    // Recovered journals retain exact DNA, but may not retain a verified mapping.
    // Never invent that mapping when extending a recovered local-only draft.
    const draft=canonical.expected!==canonicalAuthoritative&&!analysisDraft.current?.sequenceRevision
      ?{sequence:canonical.next,sequenceRevision:null}
      :prepareAnalysisDraft(state,analysisDraft.current,canonicalPayload,`draft:${crypto.randomUUID()}`);
    recordDiagnosticTrigger(globalThis.window,'editor-prepare-end');
    analysisDraft.current=draft;
    recordDiagnosticTrigger(globalThis.window,'editor-draft-publication');
    onDraft?.({...draft,operationId,owner:recoveryKey,genome:state.genome,chrom:state.chrom,start:state.start,parentSequence:canonicalAuthoritative,status:'pending'});
    if(!maySend()||deferred.current){
      deferred.current=true;
      setFailed({...retention.draft,message:'Local draft retained. Resume sync, then retry to save these edits.'});
      onApplied?.();
      return;
    }
    pending.current++;
    recordDiagnosticTrigger(globalThis.window,'editor-saving');
    setSaving(pending.current);
    const generation = epoch.current;
    const currentOperation=()=>editorOperationCurrent(lifetimeIdentity,generation,currentLifetime.current,epoch.current);
    queue.current = queue.current.catch(() => {}).then(async () => {
      if (!currentOperation()) return;
      if(!maySend()||deferred.current){
        deferred.current=true;pending.current--;setSaving(pending.current);
        setFailed({...draftStorage.status().draft,message:'Local draft retained. Resume sync, then retry to save these edits.'});
        onApplied?.();return;
      }
      try {
        recordDiagnosticTrigger(globalThis.window,'editor-submit-queue');
        await onEdit(canonicalPayload, { expectedSequence: canonical.expected,operationId });
        if (currentOperation()) {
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
        report(error);
      }
    });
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
      try{retrying.current=true;setSaving(1);for(const operation of recovery.remaining){if(!currentOperation()||!maySend())return;await onEdit(operation.payload,{expectedSequence:operation.expectedSequence,operationId:operation.id,retry:true});}if(!currentOperation())return;setFailed(null);deferred.current=false;recoveryJournal.current=null;capturedStorage.clear(retention.version);refreshRecovery(value=>value+1);}catch(error){if(currentOperation())report(error);}finally{if(currentOperation()){retrying.current=false;setSaving(0);}}return;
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
    if (!range || range.end <= range.start || saving || readOnly || compositionBlocked()) return;
    const generation=epoch.current,context=nativeSelectionContext();
    const owns=()=>editorOperationCurrent(lifetimeIdentity,generation,currentLifetime.current,epoch.current)&&labelIntent.current===labelRenderIntent&&!syncPermission.current.readOnly&&sameNativeSelectionContext(context,committedNativeSelection.current?.context)&&context.annotationStart===committedNativeSelection.current?.context.annotationStart&&context.annotationEnd===committedNativeSelection.current?.context.annotationEnd;
    try {
      await onAnnotate({ start: range.start, end: range.end, label: label.trim() || "Highlight", color: annotationColor, strand });
      if(owns()){labelIntent.current++;setLabel("");}
    } catch (error) { if(owns())report(error); }
  }
  function changeAnnotationLabel(event){labelIntent.current++;setLabel(event.target.value);}

  return endPhaseRender(phaseRender,<section className={`inline-sequence-editor${compact ? " is-lens" : ""}`} aria-label="Direct DNA editing">
    <div className="inline-editor-heading">
      <label htmlFor={id}>Edit working DNA · {strand} strand · 5′ → 3′</label>
      <small>{(visibleBounds.start + (visible.length ? 1 : 0)).toLocaleString()}–{visibleBounds.end.toLocaleString()} · {saving ? "Saving edits…" : readOnly ? "Read-only playback" : "Working DNA"}</small>
    </div>
    <div className="sequence-focus-status">{range?.start === range?.end ? `Insert at boundary ${range?.start || 0}` : `Replace bases ${(range?.start || 0) + 1}–${range?.end || 0} (${(range?.end || 0) - (range?.start || 0)} bp)`}{state.genome !== "custom" && <span> · Working copy of {state.genome} {state.chrom}; reference retained</span>}</div>
    <textarea id={id} ref={input} value={compositionText??visible} readOnly={readOnly || failureBlocksEditing || compositionConflict || !!bulk || recoveryStatus.blocked}
      rows={2} spellCheck={false} autoCapitalize="characters" autoCorrect="off" aria-label="Edit DNA bases directly"
      placeholder="Type A, C, G, T or N to create DNA"
      onFocus={() => { focused.current = true; setIsFocused(true); }} onBlur={() => { focused.current = false; setIsFocused(false); transaction.current = null; }}
      onCompositionStart={event=>{composition.current={sequence:shadow.current,identity,windowStart,start:event.target.selectionStart,end:event.target.selectionEnd};caret.current=null;before.current=null;setCompositionText(event.target.value);}}
      onCompositionEnd={event=>{const active=composition.current;if(!active)return;composition.current=null;
        if(active.sequence!==shadow.current||active.identity!==identity||active.windowStart!==windowStart){compositionConflictRef.current=true;setCompositionText(event.target.value);setCompositionConflict(true);report('DNA changed during composition. Composition text is retained for copying; no edit was submitted.');return;}
        const text=event.target.value;setCompositionText(null);before.current={value:visible,start:active.start,end:active.end,type:'insertCompositionText'};edit(event);compositionEcho.current=text;
      }}
      onPaste={event => {
        event.preventDefault(); if (readOnly || failed&&!canEditRetained() || bulk || compositionBlocked()) return;
        const raw = event.clipboardData.getData("text"), text = raw.replace(/\s/g, "").toUpperCase();
        transaction.current = null;
        const logical=logicalTarget.current;
        const start = logical?.start??windowStart + event.target.selectionStart, end = logical?.end??windowStart + event.target.selectionEnd;
        if (/[^ACGTRYSWKMBDHVN]/i.test(raw.replace(/\s/g,''))) {retainCorrection(raw,start,end);return;}
        setNormalization(raw !== text ? `Paste normalized: ${raw.length - raw.replace(/\s/g, "").length} whitespace characters removed; uppercase DNA.` : "");
        if(logical&&!editorTargetMatches(logical,targetContext())){report('Selected DNA changed. The full target is retained; select it again before editing.');return;}
        commit({ start, end, sequence: text }, start + text.length,false,true,!!logical);
      }}
      onBeforeInput={event => { if(composition.current)return;before.current = { value: visible, start: event.target.selectionStart, end: event.target.selectionEnd, type: event.nativeEvent.inputType || before.current?.type }; }}
      onKeyDown={event => {
        if(compositionBlocked()||event.nativeEvent.isComposing||event.keyCode===229){event.stopPropagation();return;}
        if(event.key==='Escape'){logicalTarget.current=null;if(!readOnly&&!pending.current)setBulk(null);transaction.current=null;}
        if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='a'){logicalTarget.current=null;nativeSelectionReceipt.current=null;transaction.current=null;}
        if(bulk&&['Backspace','Delete'].includes(event.key)){event.preventDefault();return;}
        if ((event.ctrlKey || event.metaKey) && ["z", "y"].includes(event.key.toLowerCase()) && onUndo) { event.preventDefault(); transaction.current = null; if (!saving && !failed) (event.key.toLowerCase() === "y" || event.shiftKey ? onRedo : onUndo)?.(); return; }
        if (event.key.startsWith("Arrow")||['Home','End','PageUp','PageDown'].includes(event.key)) {transaction.current = null;logicalTarget.current=null;nativeSelectionReceipt.current=null;}
        // React's synthetic beforeInput does not expose inputType consistently
        // across browsers. Preserve the actual insertion/deletion coordinate,
        // especially in repeated-base runs where string diffs are ambiguous.
        if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1 && !/^[ACGTRYSWKMBDHVN]$/i.test(event.key)) {
          event.preventDefault();
          const logical=logicalTarget.current;retainCorrection(event.key,logical?.start??windowStart+event.target.selectionStart,logical?.end??windowStart+event.target.selectionEnd);
          return;
        }
        if (!readOnly && event.target.selectionStart === event.target.selectionEnd) {
          const cursor = windowStart + event.target.selectionStart;
          if (event.key === "Backspace" && event.target.selectionStart === 0 && cursor > 0) {
            event.preventDefault();
            setWindowStart(Math.max(0, windowStart - 60));
            commit({ start: cursor - 1, end: cursor, sequence: "" }, cursor - 1);
            return;
          }
          if (event.key === "Delete" && event.target.selectionStart === visible.length && cursor < shadow.current.length) {
            event.preventDefault();
            commit({ start: cursor, end: cursor + 1, sequence: "" }, cursor);
            return;
          }
        }
        if (!event.ctrlKey && !event.metaKey && (event.key.length === 1 || ["Backspace", "Delete"].includes(event.key))) {
          before.current = { value: visible, start: event.target.selectionStart, end: event.target.selectionEnd,
            type: event.key === "Backspace" ? "deleteContentBackward" : event.key === "Delete" ? "deleteContentForward" : "insertText" };
        }
      }}
      onChange={edit} onSelect={select} onPointerDown={() => {transaction.current=null;logicalTarget.current=null;nativeSelectionReceipt.current=null;}} onMouseDown={() => { transaction.current = null;logicalTarget.current=null;nativeSelectionReceipt.current=null; }} onMouseUp={select} onKeyUp={select} />
    {reverse && <small>Canonical (+) preview: {reverseComplement(visible)}</small>}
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
      <input aria-label="Name highlighted DNA annotation" placeholder="Name highlighted sequence" value={label}
        maxLength={200} disabled={readOnly} onChange={changeAnnotationLabel}
        onKeyDown={event => { if (event.key === "Enter"&&!event.nativeEvent.isComposing&&event.keyCode!==229) { event.preventDefault(); annotate(); } }} />
      <button type="button" disabled={readOnly || compositionText!==null || saving > 0 || !range || range.end <= range.start} onClick={annotate}>Annotate highlight</button>
      {onUndo && <button disabled={readOnly || compositionText!==null || saving > 0 || !!failed} onClick={()=>{if(!compositionBlocked())onUndo();}}>Undo</button>}{onRedo && <button disabled={readOnly || compositionText!==null || saving > 0 || !!failed} onClick={()=>{if(!compositionBlocked())onRedo();}}>Redo</button>}
      <small>{range?.end > range?.start ? `${range.end - range.start} bases highlighted` : "Drag across bases to select"}</small>
    </div>
  </section>);
}
