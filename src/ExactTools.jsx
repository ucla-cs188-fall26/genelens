import React, { useEffect, useRef, useState, useMemo, useCallback, useInsertionEffect, useSyncExternalStore, useId } from "react";
import { parseIntervalSelection } from '../shared/selection-input.js';
import {readSelectionIntent} from '../shared/selection-intent.js';
const emptySelections=Object.freeze([]);
const unknownAvailability=Object.freeze({enabled:false,reason:'Exact tool availability could not be verified. Reopen these controls.',notice:''}),legacyAvailability=Object.freeze({enabled:true,reason:'',notice:''});
function displayAvailability(mutation,range){
  if(mutation===undefined&&range===undefined)return {mutation:legacyAvailability,range:legacyAvailability};
  const read=value=>{try{const data=key=>value&&Object.getOwnPropertyDescriptor(value,key)?.value,enabled=data('enabled'),reason=data('reason'),notice=data('notice');return typeof enabled==='boolean'&&(enabled||typeof reason==='string'&&reason.trim())?{enabled,reason:enabled?'':reason,notice:typeof notice==='string'?notice:''}:null;}catch{return null;}};
  const left=read(mutation),right=read(range);return left&&right?{mutation:left,range:right}:{mutation:unknownAvailability,range:unknownAvailability};
}

export function ExactTools({ state, range, strand, mode, highlightPlacement='drag', onHighlightPlacementChange, preview, previewBoundary, onPreviewBoundary, onSelectIntervals, onRange, onPreviewRange, onPin, onAnnotation, onClose, onError, color = "#66dfb1", onColor, noteText, onNoteTextChange, onDiscardNote, draftStatus,selectionIntent,selectionScope,selectionToken,onReconcileSelection,mutationAvailability,rangeAvailability }) {
  const [start, setStart] = useState(range.start + 1), [end, setEnd] = useState(range.end), [boundary, setBoundary] = useState(range.start);
  const formRef = useRef(null), boundaryInput = useRef(null), numericEditedAt = useRef(-Infinity);
  const [localText, setLocalText] = useState("");
  const text=noteText??localText, setText=onNoteTextChange??setLocalText;
  const [intervalText, setIntervalText] = useState("");
  const [precisionOpen,setPrecisionOpen]=useState(false);
  const availability=displayAvailability(mutationAvailability,rangeAvailability),availabilityId=useId(),sharedReason=!availability.mutation.enabled&&!availability.range.enabled&&availability.mutation.reason===availability.range.reason,mutationReasonId=availabilityId+(sharedReason?'-common':'-mutation'),rangeReasonId=availabilityId+(sharedReason?'-common':'-range'),noticeId=availabilityId+'-notice';
  const scope=selectionScope??selectionIntent,subscribe=useCallback(listener=>selectionIntent?.subscribeSelections?.(scope,listener)??(()=>{}),[selectionIntent,scope]),readSnapshot=useCallback(()=>selectionIntent?.getSelectionSnapshot?.(scope)??emptySelections,[selectionIntent,scope]),outstanding=useSyncExternalStore(subscribe,readSnapshot,readSnapshot);
  const rangeSource=useMemo(()=>({}),[scope,state.genome,state.chrom,state.start,state.sequence,state.sequenceRevision?.id,mode]),rangeDraft=useRef(null),rangeSync=useRef(rangeSource);
  const coordinateBaseline=useRef({owner:rangeSource,start:range.start+1,end:range.end});
  const disjoint=state.selection?.kind==='interval-set',pending=outstanding.some(record=>record.phase==='pending'),unconfirmed=outstanding.some(record=>record.phase==='unconfirmed');
  const separate=disjoint&&Array.isArray(state.selection.intervals)?state.selection.intervals:null;
  const knownSeparate=separate?.length>0&&separate.length<=100&&separate.every((row,index)=>Number.isSafeInteger(row.start)&&Number.isSafeInteger(row.end)&&row.start>=0&&row.end>row.start&&row.end<=state.sequence.length&&(!index||row.start>=separate[index-1].end));
  const covered=knownSeparate?separate.reduce((sum,row)=>sum+row.end-row.start,0):null,envelope=knownSeparate?{start:separate[0].start,end:separate[separate.length-1].end}:null;
  const localIntent=useRef({}),committed=useRef(null),lifetime=useMemo(()=>({}),[scope,state.genome,state.chrom,state.start,state.sequence,state.sequenceRevision?.id,mode,highlightPlacement,disjoint,availability.mutation.enabled,availability.mutation.reason,availability.range.enabled,availability.range.reason]),target=useMemo(()=>({}),[start,end,boundary,text,color,intervalText]),stamp=localIntent.current;
  useInsertionEffect(()=>{const entry={lifetime,target,stamp};committed.current=entry;return()=>{if(committed.current===entry)committed.current=null;};});
  const current=()=>committed.current?.lifetime===lifetime&&committed.current.target===target&&committed.current.stamp===stamp&&localIntent.current===stamp;
  const edit=(value,callback,convert=input=>input)=>event=>{
    if(!current()||typeof callback!=='function')return;
    const next=convert(event.target.value);
    if(Object.is(next,value))return;
    localIntent.current={};callback(next);
  };
  const liveOutstanding=()=>(selectionIntent?.getSelectionSnapshot?.(scope)?.length??0)>0;
  const clickPlacement=mode==='highlight'&&highlightPlacement==='clicks';
  function changePlacement(value,precision=false){if(!current()||!onHighlightPlacementChange)return;if(value!==highlightPlacement){localIntent.current={};onHighlightPlacementChange(value);}if(precision)setPrecisionOpen(true);}
  const saveBlocked=mode!=='pin'&&(disjoint||outstanding.length>0);
  function save(){if(clickPlacement||mode==='select'||!current()||!validRange||!availability.mutation.enabled||saveBlocked||liveOutstanding())return;return Promise.resolve(onAnnotation({start:start-1,end,label:text||(mode==='text'?'Note':'Highlight'),kind:mode==='text'?'text':'highlight',color,strand})).catch(onError);}
  function selectExact(value){if(!current()||!availability.range.enabled||pending)return;return Promise.resolve(onRange(value)).catch(onError);}
  const receiptCurrent=token=>!!token&&readSelectionIntent(token)&&selectionIntent?.isCurrent(token)===true;
  function editCoordinate(first,event){
    if(!current())return;
    const raw=event.target.value,next=raw.trim()!==''&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim())?Number(raw):raw,previous=first?start:end;
    if(Object.is(next,previous))return;
    localIntent.current={};
    const nextStart=first?next:start,nextEnd=first?end:next,old=rangeDraft.current;
    const draft={source:rangeSource,receipt:old?.source===rangeSource&&receiptCurrent(old.receipt)?old.receipt:null,formToken:selectionToken,parentStart:range.start,parentEnd:range.end};rangeDraft.current=draft;
    if(first)setStart(next);else setEnd(next);
    if(Number.isInteger(nextStart)&&Number.isInteger(nextEnd)&&nextStart>=1&&nextEnd>=nextStart&&nextEnd<=state.sequence.length){
      coordinateBaseline.current={owner:rangeSource,start:nextStart,end:nextEnd};
      draft.receipt=null;
      if(onPreviewRange&&availability.range.enabled){
        try{const token=onPreviewRange({start:nextStart-1,end:nextEnd});if(rangeDraft.current===draft&&receiptCurrent(token))draft.receipt=token;}catch(error){onError(error);}
      }
    }
  }
  function coordinateKey(first,event){
    if(!current()||event.defaultPrevented||event.target!==event.currentTarget||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||event.isComposing||event.keyCode===229||event.nativeEvent?.isComposing||event.nativeEvent?.keyCode===229)return;
    if(event.key==='Enter'){event.preventDefault();return;}
    if(event.key==='Escape'&&coordinateBaseline.current.owner===rangeSource){event.preventDefault();editCoordinate(first,{target:{value:String(first?coordinateBaseline.current.start:coordinateBaseline.current.end)}});}
  }
  useEffect(() => {
    const sameSource=rangeSync.current===rangeSource;rangeSync.current=rangeSource;
    const draft=rangeDraft.current;
    if(sameSource&&draft?.source===rangeSource&&(receiptCurrent(draft.receipt)||draft.parentStart===range.start&&draft.parentEnd===range.end&&receiptCurrent(draft.formToken)))return;
    rangeDraft.current=null;coordinateBaseline.current={owner:rangeSource,start:range.start+1,end:range.end};setStart(range.start + 1);setEnd(range.end);
  }, [range.start, range.end,rangeSource,selectionToken]);
  // A previous pin's late acknowledgement must not overwrite the next entry.
  function changeBoundary(value) {
    numericEditedAt.current = performance.now();
    setBoundary(value);
    onPreviewBoundary?.(Number.isInteger(value) && value >= 0 && value <= state.sequence.length ? value : null);
  }
  useEffect(() => { if(mode === 'pin') changeBoundary(range.start); }, [mode]);
  // The parent value is an outgoing scene preview, not a second source of form
  // state. Echoing it back can restore an older boundary after the next keystroke.
  // Likewise, pointer previews must not rewrite a number while its form is active.
  useEffect(() => {
    if (Number.isInteger(preview?.offset) && preview.source !== 'numeric' && preview.observedAt > numericEditedAt.current && !formRef.current?.contains(document.activeElement)) setBoundary(preview.offset);
  }, [preview?.offset, preview?.observedAt]);
  const validRange = Number.isInteger(start) && Number.isInteger(end) && start >= 1 && end >= start && end <= state.sequence.length;
  const validBoundary = Number.isInteger(boundary) && boundary >= 0 && boundary <= state.sequence.length;
  let intervals = null, intervalError = "";
  try { intervals = parseIntervalSelection(intervalText, state.sequence.length); } catch (error) { intervalError = error.message; }
  const place = () => {
    if(!current()||!availability.mutation.enabled)return;
    const offset = boundaryInput.current?.valueAsNumber ?? boundary;
    if(Number.isInteger(offset) && offset >= 0 && offset <= state.sequence.length) Promise.resolve(onPin({ offset, strand, label: text, color, openEditor: false })).catch(onError);
  };
  return <section ref={formRef} className="exact-tools" aria-label="Exact genomic tools" onKeyDown={event => {
    // Only the focusable section owns these shortcuts. Descendant buttons and
    // fields retain their native activation/editing keys (including Close).
    if (mode !== "pin" || event.target !== event.currentTarget || event.defaultPrevented ||
      event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
      event.isComposing || event.keyCode === 229 || event.nativeEvent?.isComposing || event.nativeEvent?.keyCode === 229) return;
    const delta = ({ ArrowLeft: -1, ArrowRight: 1, PageUp: -10, PageDown: 10 })[event.key];
    if (delta) { event.preventDefault(); changeBoundary(Math.max(0, Math.min(state.sequence.length, boundary + delta * (strand === "-" ? -1 : 1)))); }
    if (event.key === "Enter") { event.preventDefault(); place(); }
  }} tabIndex={0}>
    <header><strong>{mode === "pin" ? "Pin at boundary" : mode === "text" ? "Text at selection" : mode==='select'?'Select bases':'Highlight selection'}</strong><button aria-label="Close exact tools" onClick={onClose}>×</button></header>
    <small>{state.genome} · {state.chrom} · {strand} strand · project coordinates</small>
    {!availability.mutation.enabled&&<p id={mutationReasonId} tabIndex={0}>{availability.mutation.reason}</p>}
    {!availability.range.enabled&&!sharedReason&&<p id={rangeReasonId} tabIndex={0}>{availability.range.reason}</p>}
    {availability.range.notice&&<small id={noticeId}>{availability.range.notice}</small>}
    {mode==='highlight'&&onHighlightPlacementChange&&<fieldset className="highlight-placement-choice" aria-label="Highlight placement"><legend>Choose endpoints</legend><button type="button" aria-pressed={highlightPlacement==='drag'} onClick={()=>changePlacement('drag')}>Drag to highlight</button><button type="button" aria-pressed={highlightPlacement==='clicks'} onClick={()=>changePlacement('clicks')}>Click start / click end</button></fieldset>}
    <p>{mode==='pin'?'Click a boundary on the DNA, or enter its number below.':mode==='select'?'Drag over the DNA to select bases. Use Precision selection for exact coordinates.':mode==='highlight'&&highlightPlacement==='clicks'?'Click a start base, click an end base, then review and Save highlight. You can pan or zoom between clicks.':'Drag over the DNA to choose the bases for this annotation.'}</p>
    {clickPlacement&&<button type="button" onClick={()=>changePlacement('drag',true)}>Enter exact coordinates</button>}
    {!clickPlacement&&<>
    {mode!=='pin'&&<output aria-label="Selection coverage">{disjoint?(knownSeparate?`Current selection: ${separate.map(interval=>`${interval.start+1}-${interval.end}`).join(', ')}; ${covered} bases in ${separate.length} separate intervals.`:'Current separate interval bounds are unavailable.'):(validRange?`Prepared range: bases ${start}-${end}; ${end-start+1} ${end===start?'base':'bases'}.`:'Enter a valid first and last base to prepare an interval.')}</output>}
    {disjoint&&rangeDraft.current?.source===rangeSource&&validRange&&<small>Prepared range: bases {start}-{end}; {end-start+1} bases. Your current separate intervals remain selected until you confirm a contiguous interval.</small>}
    {mode === "pin" ? <>
      <label>Boundary <input ref={boundaryInput} aria-label="Pin boundary" type="number" min="0" max={state.sequence.length} value={boundary} onChange={e => changeBoundary(e.target.value === "" ? "" : Number(e.target.value))}/></label>
      <output>{!validBoundary ? "Choose an exact boundary within the working sequence." : boundary === 0 ? "Before the first base" : boundary === state.sequence.length ? `After the final base ${boundary}` : `Between ${boundary} and ${boundary + 1}`}</output>
      <small>Arrow keys move one boundary; Page Up/Down move ten. Enter places the pin.</small>
    </> : <details className="exact-precision" open={precisionOpen} onToggle={event=>setPrecisionOpen(event.currentTarget.open)}>
      <summary>Precision selection</summary>
      <div className="coordinate-fields">
      <label>First base <input aria-label="Selection first base" type="number" min="1" max={state.sequence.length} value={start} onChange={event=>editCoordinate(true,event)} onKeyDown={event=>coordinateKey(true,event)}/></label>
      <label>Last base <input aria-label="Selection last base" type="number" min="1" max={state.sequence.length} value={end} onChange={event=>editCoordinate(false,event)} onKeyDown={event=>coordinateKey(false,event)}/></label>
      <button disabled={!validRange||pending||!availability.range.enabled} aria-describedby={!availability.range.enabled?rangeReasonId:availability.range.notice?noticeId:undefined} onClick={() => selectExact({ start: start - 1, end })}>Select exact interval</button>
      <output>{validRange ? `Bases ${start}-${end}; ${end-start+1} ${end===start?'base':'bases'}.` : "Choose an interval within the working sequence."}</output>
      </div>
    {onSelectIntervals && <fieldset className="interval-set-fields"><legend>Disjoint interval selection</legend>
      <label>Inclusive base ranges <input aria-label="Disjoint selection intervals" value={intervalText} placeholder="1-3, 6-8" onChange={edit(intervalText,setIntervalText)}/></label>
      <small>Project bases, one-based and inclusive. Commas keep separate intervals; no bases between ranges are selected.</small>
      <output>{intervals ? `${intervals.length} separate intervals; ${intervals.reduce((total, interval) => total + interval.end - interval.start, 0)} bases; ${intervals.map(interval => `${interval.start+1}-${interval.end}`).join(", ")}` : intervalText ? intervalError : "Enter ranges to preview their exact coverage."}</output>
      <button disabled={!intervals||pending||!availability.mutation.enabled} aria-describedby={!availability.mutation.enabled?mutationReasonId:undefined} onClick={() => {if(current()&&!pending&&availability.mutation.enabled)return Promise.resolve(onSelectIntervals(intervals)).catch(onError);}}>Select disjoint intervals</button>
    </fieldset>}
    </details>}
    {mode!=='pin'&&<>
      {pending&&<p role="status">Selection is awaiting confirmation. Highlight and text saving are unavailable until the target is confirmed.</p>}
      {unconfirmed&&<p role="status">The selection outcome is unconfirmed. No annotation will be saved from the previous range. Choose and confirm one contiguous interval to continue.</p>}
      {disjoint&&<p>{knownSeparate?`Current selection: ${separate.length} separate intervals, ${covered} bases. Highlight and anchored text need one contiguous interval.`:'The current selection contains separate intervals with unavailable bounds. Choose one confirmed contiguous interval before saving.'}</p>}
      {envelope&&<button disabled={pending||!availability.range.enabled} aria-describedby={!availability.range.enabled?rangeReasonId:availability.range.notice?noticeId:undefined} onClick={()=>selectExact(envelope)}>Use enclosing span ({envelope.end-envelope.start} bases, includes {envelope.end-envelope.start-covered} unselected bases)</button>}
      {unconfirmed&&onReconcileSelection&&<button disabled={!availability.range.enabled} aria-describedby={!availability.range.enabled?rangeReasonId:undefined} onClick={()=>{if(current()&&availability.range.enabled)onReconcileSelection();}}>Check recorded selection</button>}
    </>}
    {mode!=='select'&&<><label>Note <textarea aria-label="Genomic annotation text" value={text} maxLength={200} onChange={edit(text,setText)} placeholder="Optional title or note"/></label>
    {onDiscardNote&&<><small>Prepared note stays with this workspace, locus and tool after closing or placement. It is not a saved annotation until you place it. Use Discard prepared note to clear it.</small><small role="status">{draftStatus?.message}</small><button disabled={!text} onClick={onDiscardNote}>Discard prepared note</button></>}
    <label>Color <input aria-label="Genomic annotation color" type="color" value={color} onChange={edit(color,onColor)}/></label>
    {mode === "pin" ? <button disabled={!validBoundary||!availability.mutation.enabled} aria-describedby={!availability.mutation.enabled?mutationReasonId:undefined} onClick={place}>Place pin</button> : <button disabled={!validRange||saveBlocked||!availability.mutation.enabled} aria-describedby={!availability.mutation.enabled?mutationReasonId:undefined} onClick={save}>{mode === "text" ? "Add anchored text" : "Save highlight"}</button>}
    </>}
    </>}
  </section>;
}
