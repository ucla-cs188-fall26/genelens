import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { detectImportFormat } from '../shared/import-detection.js';
import { createImportContext,customImportBaseline,importReferenceBaseline } from '../shared/import-source-context.js';
import { parseImportInWorker } from "./parse-import-worker.js";
import { parseIntervalSelection } from "../shared/selection-input.js";
import AnnotationIntervalFields from './AnnotationIntervalFields.jsx';
import {noteDraftRecord,readNoteDraft} from '../shared/annotation-note-draft.js';
import {ARCHIVE_LIMITS} from '../shared/archive-format.js';
import {importSourcePresentation} from '../shared/import-source-presentation.js';
const annotationCoordinates = annotation => annotation.anchor?.domain === 'reference'
  ? `${annotation.anchor.assembly} ${annotation.anchor.contig}:${annotation.start + 1}–${annotation.end} · Reference`
  : annotation.anchor?.kind === 'boundary' ? `Project boundary ${annotation.start}` : `Project ${annotation.start + 1}–${annotation.end}`;

export function AnchoredNoteEditor({ annotation, onSave, onClose, onError,workspaceId='legacy',userId='legacy',readOnly=false,compact=false }) {
  const [text,setText]=useState(annotation.label||''),[status,setStatus]=useState('Saved'),[storageError,setStorageError]=useState(''),[legacyDraft,setLegacyDraft]=useState(null),[scopedUnknown,setScopedUnknown]=useState(null),[conflict,setConflict]=useState(false),[saving,setSaving]=useState(false),[saveEpoch,setSaveEpoch]=useState(0);
  const draftKey=`biolens:annotation-draft:${encodeURIComponent(userId)}:${encodeURIComponent(workspaceId)}:${annotation.id}`;
  const legacyKey=`biolens:annotation-draft:${annotation.id}`,latest=useRef(null),inflight=useRef(null),mounted=useRef(true),acknowledged=useRef(annotation.label||''),loaded=useRef(null),failed=useRef(false),draft=useRef(null),needsReview=useRef(false),accepted=useRef(null),liveObserved=useRef(null);
  useLayoutEffect(()=>{latest.current={text,key:draftKey,id:annotation.id,onSave,onError,readOnly,label:annotation.label||'',identity:{workspaceId,userId,annotationId:annotation.id}};if(!readOnly)liveObserved.current={key:draftKey,label:annotation.label||''};},[text,draftKey,annotation.id,annotation.label,onSave,onError,readOnly,workspaceId,userId]);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const storageFailure=error=>{if(mounted.current)setStorageError(`Local persistence unavailable: ${error.message}. Keep this editor open or copy its text before reload.`);};
  const markReview=value=>{needsReview.current=value;if(mounted.current)setConflict(value);};
  const baseline=current=>accepted.current?.key===current.key&&[accepted.current.previous,accepted.current.text].includes(current.label)?accepted.current.text:current.label;
  const persist=record=>{
    draft.current=record;
    try{
      const key=latest.current.key,raw=localStorage.getItem(key);
      if(readNoteDraft(raw,latest.current.identity).status==='unknown'){
        const backupKey=`${key}:unreviewed-source`,backup=localStorage.getItem(backupKey);
        if(backup!==null&&backup!==raw)throw new Error('Another unreviewed draft already occupies the recovery slot; original records were retained');
        if(backup===null)localStorage.setItem(backupKey,raw);
      }
      localStorage.setItem(latest.current.key,JSON.stringify(record));setStorageError('');
    }catch(error){storageFailure(error);}
  };
  useEffect(()=>{
    if(loaded.current!==draftKey){
      loaded.current=draftKey;acknowledged.current=readOnly?null:annotation.label||'';failed.current=false;accepted.current=null;draft.current=null;markReview(false);setStorageError('');setScopedUnknown(null);
      try{
        const saved=localStorage.getItem(draftKey);
        // Old ID-only records cannot prove which workspace or user authored
        // them. Keep them recoverable for explicit review; never attach them.
        setLegacyDraft(localStorage.getItem(legacyKey));
        const parsed=readNoteDraft(saved,latest.current.identity);
        setScopedUnknown(parsed.status==='unknown'?parsed.text:localStorage.getItem(`${draftKey}:unreviewed-source`));
        if(parsed.status==='known'){
          draft.current=parsed.record;setText(parsed.record.text);markReview(!readOnly&&parsed.record.text!==annotation.label&&parsed.record.baselineLabel!==annotation.label);setStatus(readOnly?'Local draft retained during read-only inspection':parsed.record.text!==annotation.label?'Local only':'Saved');
          if(!readOnly&&parsed.record.text===(annotation.label||'')){draft.current=null;if(localStorage.getItem(draftKey)===saved)localStorage.removeItem(draftKey);}
        }
        else{setText(annotation.label||'');setStatus('Saved');}
      }catch(error){storageFailure(error);setText(annotation.label||'');setLegacyDraft(null);}
    }else if(!readOnly){
      const previous=acknowledged.current;acknowledged.current=annotation.label||'';
      setSaveEpoch(epoch=>epoch+1);
      const record=draft.current,pending=inflight.current;
      if(record&&record.text===annotation.label&&latest.current.text===annotation.label&&!pending){
        try{const raw=localStorage.getItem(draftKey),stored=readNoteDraft(raw,latest.current.identity);if(raw===null||stored.status==='known'&&stored.record.text===record.text&&stored.record.baselineLabel===record.baselineLabel){draft.current=null;markReview(false);setStatus('Saved');if(raw!==null&&localStorage.getItem(draftKey)===raw)localStorage.removeItem(draftKey);}}catch(error){storageFailure(error);}
      }
      else if(record&&record.text!==annotation.label){const ownPending=pending?.key===draftKey&&pending.text===annotation.label&&pending.baseline===record.baselineLabel;markReview(!ownPending&&record.baselineLabel!==baseline(latest.current));}
      else if(!record&&latest.current.text===previous){setText(annotation.label||'');setStatus('Saved');}
    }
  },[draftKey,annotation.label,readOnly]);
  async function save(mode='automatic'){
    const current=latest.current;if(!current||current.readOnly||!mounted.current||failed.current&&mode==='automatic')return;
    if(inflight.current){const pending=inflight.current;if(pending.key!==current.key||pending.text===current.text)return pending.promise;await pending.promise;if(pending.succeeded&&mounted.current&&latest.current.key===current.key&&latest.current.text!==acknowledged.current)return save();return;}
    if(mode==='review'){accepted.current=null;persist(noteDraftRecord(current.identity,current.text,current.label));markReview(false);}
    const record=draft.current||noteDraftRecord(current.identity,current.text,baseline(current));
    if(record.baselineLabel!==baseline(current)&&current.text!==baseline(current)){markReview(true);return;}
    if(needsReview.current)return;
    if(current.text===baseline(current))return;
    failed.current=false;const submitted={...current,baseline:record.baselineLabel};setStatus('Syncing');setSaving(true);
    const pending={key:submitted.key,text:submitted.text,baseline:submitted.baseline,promise:null,succeeded:false};inflight.current=pending;
    pending.promise=(async()=>{
      try{
        await submitted.onSave({id:submitted.id,label:submitted.text});
        pending.succeeded=true;
        const observed=liveObserved.current?.key===submitted.key?liveObserved.current.label:submitted.baseline,compatible=[submitted.baseline,submitted.text].includes(observed);
        // Advance a newer draft only through our accepted operation, never
        // through an unrelated collaborator label or an unknown legacy record.
        try{const stored=readNoteDraft(localStorage.getItem(submitted.key),submitted.identity);if(stored.status==='known'&&stored.record.baselineLabel===submitted.baseline&&compatible){if(stored.record.text===submitted.text)localStorage.removeItem(submitted.key);else localStorage.setItem(submitted.key,JSON.stringify(noteDraftRecord(submitted.identity,stored.record.text,submitted.text)));}}catch(error){storageFailure(error);}
        if(mounted.current&&latest.current.key===submitted.key){
          if(compatible){accepted.current={key:submitted.key,previous:submitted.baseline,text:submitted.text};acknowledged.current=submitted.text;if(draft.current?.baselineLabel===submitted.baseline)draft.current=latest.current.text===submitted.text?null:noteDraftRecord(submitted.identity,latest.current.text,submitted.text);markReview(false);setStatus(latest.current.text===submitted.text?'Saved':'Local only');}
          else{accepted.current=null;markReview(true);setStatus('Local only');}
          setSaveEpoch(epoch=>epoch+1);
        }
      }catch(error){if(mounted.current&&latest.current.key===submitted.key){failed.current=true;setStatus('Sync failed');submitted.onError?.(error.message);}}
      finally{if(inflight.current===pending)inflight.current=null;if(mounted.current&&latest.current.key===submitted.key)setSaving(false);}
    })();
    return pending.promise;
  }
  const change=value=>{failed.current=false;latest.current={...latest.current,text:value};setText(value);setStatus('Local only');persist(noteDraftRecord(latest.current.identity,value,draft.current?.baselineLabel??baseline(latest.current)));};
  const discard=()=>{const current=latest.current;if(current.readOnly||inflight.current)return;failed.current=false;accepted.current=null;acknowledged.current=current.label;latest.current={...current,text:current.label};setText(current.label);persist(noteDraftRecord(current.identity,current.label,current.label));markReview(false);setStatus('Saved');};
  useEffect(()=>{if(readOnly||text===acknowledged.current||status==='Sync failed'||conflict)return;const timer=setTimeout(()=>{void save();},750);return()=>clearTimeout(timer);},[text,draftKey,readOnly,saveEpoch,status,conflict]);
  return <section className="anchored-note-editor">{!compact&&<header><strong>{annotationCoordinates(annotation)}</strong><button aria-label="Close annotation editor" onClick={()=>{void save();onClose();}}>×</button></header>}
    {compact?<input aria-label={`Rename annotation ${annotation.id}`} maxLength={200} value={text} disabled={readOnly} onChange={event=>change(event.target.value)} onBlur={()=>{void save();}}/>:<textarea aria-label="Edit anchored annotation text" autoFocus rows={3} maxLength={2000} value={text} disabled={readOnly} onChange={event=>change(event.target.value)} onBlur={()=>{void save();}}/>}<small role="status">{readOnly&&draft.current?'Local draft retained during read-only inspection':conflict?'Annotation changed remotely; review your draft and the current saved text before applying.':storageError||status}</small>{storageError&&conflict&&<small role="status">{storageError}</small>}{status==='Sync failed'&&!readOnly&&<button onClick={()=>{void save('retry');}}>Retry annotation save</button>}
    {conflict&&<div><label>{readOnly?'Read-only annotation text':'Current saved annotation text'} <textarea aria-label={readOnly?'Read-only annotation text':'Current saved annotation text'} readOnly value={annotation.label||''}/></label><button disabled={readOnly||saving} onClick={()=>{void save('review');}}>Apply reviewed annotation draft</button><button disabled={readOnly||saving} onClick={discard}>Discard local annotation draft</button></div>}
    {(legacyDraft!==null||scopedUnknown!==null)&&<details><summary>Review legacy annotation draft (owner or baseline unknown)</summary><p>This older draft has no verified authoring baseline and has not been attached. Review it before copying and saving it to this note.</p><textarea aria-label="Legacy annotation draft preview" readOnly value={scopedUnknown??legacyDraft}/><button disabled={readOnly||saving||(scopedUnknown??legacyDraft).length>2000} onClick={()=>{const value=scopedUnknown??legacyDraft;change(value);void save('review');}}>Recover and save legacy draft to this note</button>{(scopedUnknown??legacyDraft).length>2000&&<small>Legacy text exceeds this note's 2,000-character limit. Its original stored copy is retained.</small>}</details>}
  </section>;
}

export function ExactTools({ state, range, strand, mode, preview, previewBoundary, onPreviewBoundary, onSelectIntervals, onRange, onPin, onAnnotation, onClose, onError, color = "#66dfb1", onColor, noteText, onNoteTextChange, onDiscardNote, draftStatus }) {
  const [start, setStart] = useState(range.start + 1), [end, setEnd] = useState(range.end), [boundary, setBoundary] = useState(range.start);
  const formRef = useRef(null), boundaryInput = useRef(null), numericEditedAt = useRef(-Infinity);
  const [localText, setLocalText] = useState("");
  const text=noteText??localText, setText=onNoteTextChange??setLocalText;
  const [intervalText, setIntervalText] = useState("");
  useEffect(() => { setStart(range.start + 1); setEnd(range.end); }, [range.start, range.end]);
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
    const offset = boundaryInput.current?.valueAsNumber ?? boundary;
    if(Number.isInteger(offset) && offset >= 0 && offset <= state.sequence.length) Promise.resolve(onPin({ offset, strand, label: text, color, openEditor: false })).catch(onError);
  };
  return <section ref={formRef} className="exact-tools" aria-label="Exact genomic tools" onKeyDown={event => {
    // Only the focusable section owns these shortcuts. Descendant buttons and
    // fields retain their native activation/editing keys (including Close).
    if (mode !== "pin" || event.target !== event.currentTarget) return;
    const delta = ({ ArrowLeft: -1, ArrowRight: 1, PageUp: -10, PageDown: 10 })[event.key];
    if (delta) { event.preventDefault(); changeBoundary(Math.max(0, Math.min(state.sequence.length, boundary + delta * (strand === "-" ? -1 : 1)))); }
    if (event.key === "Enter") { event.preventDefault(); place(); }
  }} tabIndex={0}>
    <header><strong>{mode === "pin" ? "Pin at boundary" : mode === "text" ? "Text at selection" : "Exact interval"}</strong><button aria-label="Close exact tools" onClick={onClose}>×</button></header>
    <small>{state.genome} · {state.chrom} · {strand} strand · project coordinates</small>
    {mode === "pin" ? <>
      <label>Boundary <input ref={boundaryInput} aria-label="Pin boundary" type="number" min="0" max={state.sequence.length} value={boundary} onChange={e => changeBoundary(e.target.value === "" ? "" : Number(e.target.value))}/></label>
      <output>{!validBoundary ? "Choose an exact boundary within the working sequence." : boundary === 0 ? "Before the first base" : boundary === state.sequence.length ? `After the final base ${boundary}` : `Between ${boundary} and ${boundary + 1}`}</output>
      <small>Arrow keys move one boundary; Page Up/Down move ten. Enter places the pin.</small>
    </> : <div className="coordinate-fields">
      <label>First base <input aria-label="Selection first base" type="number" min="1" max={state.sequence.length} value={start} onChange={e => setStart(Number(e.target.value))}/></label>
      <label>Last base <input aria-label="Selection last base" type="number" min="1" max={state.sequence.length} value={end} onChange={e => setEnd(Number(e.target.value))}/></label>
      <button disabled={!validRange} onClick={() => onRange({ start: start - 1, end })}>Select exact interval</button>
      <output>{validRange ? `${end - start + 1} bases · internal [${start - 1}, ${end})` : "Choose an interval within the working sequence."}</output>
    </div>}
    {mode !== "pin" && onSelectIntervals && <fieldset className="interval-set-fields"><legend>Disjoint interval selection</legend>
      <label>Inclusive base ranges <input aria-label="Disjoint selection intervals" value={intervalText} placeholder="1-3, 6-8" onChange={event => setIntervalText(event.target.value)}/></label>
      <small>Project bases, one-based and inclusive. Commas keep separate intervals; no bases between ranges are selected.</small>
      <output>{intervals ? `${intervals.length} interval(s) · ${intervals.reduce((total, interval) => total + interval.end - interval.start, 0)} bases · ${intervals.map(interval => `[${interval.start}, ${interval.end})`).join(", ")}` : intervalText ? intervalError : "Enter ranges to preview their exact coverage."}</output>
      <button disabled={!intervals} onClick={() => Promise.resolve(onSelectIntervals(intervals)).catch(onError)}>Select disjoint intervals</button>
    </fieldset>}
    <label>Note <textarea aria-label="Genomic annotation text" value={text} maxLength={200} onChange={e => setText(e.target.value)} placeholder="Optional title or note"/></label>
    {onDiscardNote&&<><small>Prepared note stays with this workspace, locus and tool after closing or placement. It is not a saved annotation until you place it. Use Discard prepared note to clear it.</small><small role="status">{draftStatus?.message}</small><button disabled={!text} onClick={onDiscardNote}>Discard prepared note</button></>}
    <label>Color <input aria-label="Genomic annotation color" type="color" value={color} onChange={e => onColor?.(e.target.value)}/></label>
    {mode === "pin" ? <button disabled={!validBoundary} onClick={place}>Place pin</button> : <button disabled={!validRange} onClick={() => Promise.resolve(onAnnotation({ start: start - 1, end, label: text || (mode === "text" ? "Note" : "Highlight"), kind: mode === "text" ? "text" : "highlight", color, strand })).catch(onError)}>{mode === "text" ? "Add anchored text" : "Save highlight"}</button>}
  </section>;
}

export function AnnotationManager({ state, range, onAction, onFocus, onError,chromosomes=[],readOnly=false,onEditNote,workspaceId='legacy',userId='legacy' }) {
  const [query, setQuery] = useState(""), [includeDeleted, setIncludeDeleted] = useState(false);
  const items = [...state.annotations, ...(includeDeleted ? state.deletedAnnotations || [] : [])].filter(a => `${a.label} ${a.author} ${a.status} ${a.mappingStatus} ${annotationCoordinates(a)} ${(a.tags || []).join(" ")}`.toLowerCase().includes(query.toLowerCase()));
  const call = (type, payload) => readOnly?Promise.resolve(false):Promise.resolve(onAction(type, payload)).catch(onError);
  return <section className="annotation-manager" aria-label="Project annotations">
    <input aria-label="Search annotations" placeholder="Text, author, tag, status…" value={query} onChange={e => setQuery(e.target.value)}/>
    <label><input type="checkbox" checked={includeDeleted} onChange={e => setIncludeDeleted(e.target.checked)}/> Include deleted targets and notes</label>
    {items.length === 0 && <p>No matching annotations.</p>}
    {items.map(a => <article key={a.id}><button title="Inspect annotation; Ctrl-click to frame" onClick={event => onFocus(a,{zoom:event.ctrlKey})}>{a.label || a.kind || "Annotation"}</button><small>{annotationCoordinates(a)} · {a.status || "open"} · {a.mappingStatus || "anchored"} · {a.author}</small>
      <AnchoredNoteEditor key={JSON.stringify([userId,workspaceId,a.id])} compact annotation={a} workspaceId={workspaceId} userId={userId} readOnly={readOnly||(state.deletedAnnotations||[]).some(item=>item.id===a.id)} onSave={payload=>onAction('updateAnnotation',payload)} onError={onError}/>
      {onEditNote&&!(state.deletedAnnotations||[]).some(item=>item.id===a.id)&&<button disabled={readOnly} onClick={()=>{if(!readOnly)onEditNote(a.id);}}>Edit annotation text</button>}
      {['highlight','text'].includes(a.kind)&&a.end>a.start&&a.anchor?.kind!=='boundary'&&!(state.deletedAnnotations||[]).some(item=>item.id===a.id)&&<AnnotationIntervalFields annotation={a} state={state} chromosomes={chromosomes} readOnly={readOnly} onSave={payload=>onAction('updateAnnotation',payload)} onError={onError}/>}
      <div>{(state.deletedAnnotations || []).some(item => item.id === a.id) ? <button disabled={readOnly} onClick={() => call("restoreAnnotation", { id: a.id, ...(a.mappingStatus === "deleted-target" ? { anchor: { kind: range.start === range.end ? "boundary" : "interval", start: range.start, end: range.end, boundary: range.start, strand: state.view.strand || "+" } } : {}) })}>{a.mappingStatus === "deleted-target" ? "Restore at current selection" : "Restore"}</button> : <>
        <button disabled={readOnly} onClick={() => call("updateAnnotation", { id: a.id, status: a.status === "resolved" ? "open" : "resolved" })}>{a.status === "resolved" ? "Reopen" : "Resolve"}</button>
        <button disabled={readOnly} onClick={() => call("updateAnnotation", { id: a.id, hidden: !a.hidden })}>{a.hidden ? "Show" : "Hide"}</button>
        <button disabled={readOnly} onClick={() => call("removeAnnotation", { id: a.id })}>Delete</button>
        {a.anchor?.domain !== 'reference' && <button disabled={readOnly} onClick={() => call("updateAnnotation", { id: a.id, anchor: { kind: range.start === range.end ? "boundary" : "interval", start: range.start, end: range.end, boundary: range.start, strand: state.view.strand || "+" } })}>Reanchor to current selection</button>}
        <input aria-label={`Color annotation ${a.id}`} disabled={readOnly} type="color" value={a.color || "#66dfb1"} onChange={e => call("updateAnnotation", { id: a.id, color: e.target.value })}/>
      </>}</div>
    </article>)}
  </section>;
}

export function ImportPreview({ state, referenceState, chromosomes, workspaceId, revision, onImport, onError }) {
  const [assemblyMode,setAssemblyMode]=useState('displayed');
  const [reviewPage,setReviewPage]=useState(0);
  const assembly=assemblyMode==='displayed'?state.genome:null;
  const [format, setFormat] = useState("auto"), [text, setText] = useState(""), [prepared, setPrepared] = useState(null), [name, setName] = useState("Imported data"), [saving, setSaving] = useState(false), [parseError,setParseError]=useState('');
  const controller = useRef(null), scheduled=useRef(null), epoch=useRef(0),fileEpoch=useRef(0),fileInput=useRef(null), [parsing, setParsing] = useState(false);
  const detection=useMemo(()=>detectImportFormat(text),[text]),resolvedFormat=format==='auto'?detection.format:format;
  const customBaseline=customImportBaseline(state);
  const contigsKey=JSON.stringify(state.genome==='custom'?customBaseline?.contigs||{}:Object.fromEntries(chromosomes.map(c=>[c.name,c.size])));
  const minimumsKey=JSON.stringify(customBaseline?.minimums||null);
  const reference=useMemo(()=>importReferenceBaseline(referenceState,assembly),[referenceState?.genome,referenceState?.chrom,referenceState?.start,referenceState?.reference,assembly]);
  const referenceKey=useMemo(()=>JSON.stringify(reference),[reference]);
  // An opaque memoized identity preserves every former invalidation input
  // without copying/escaping the complete multi-megabyte source on each render.
  const inputKey=useMemo(()=>({}),[workspaceId,revision,text,resolvedFormat,name,assembly,state.chrom,contigsKey,minimumsKey,resolvedFormat==='vcf'?referenceKey:null]);
  const presentation=useMemo(()=>importSourcePresentation(text),[text]);
  const preview=prepared?.key===inputKey?prepared.result:null;
  useEffect(()=>setReviewPage(0),[inputKey]);
  useEffect(() => () => {epoch.current++;fileEpoch.current++;controller.current?.abort();}, []);
  useEffect(()=>{controller.current?.abort();epoch.current++;setPrepared(null);setParseError('');setParsing(false);if(!resolvedFormat||!text.trim())return;scheduled.current=setTimeout(()=>inspect(),300);return()=>{clearTimeout(scheduled.current);controller.current?.abort();epoch.current++;};},[inputKey]);
  async function inspect() {
    if(!resolvedFormat)return;clearTimeout(scheduled.current);controller.current?.abort();const generation=++epoch.current;controller.current = new AbortController();setPrepared(null);setParseError('');setParsing(true);
    try { if(assembly==='custom'&&!customBaseline&&!['fasta','project'].includes(resolvedFormat))throw new Error('Original custom baseline unavailable. Choose unresolved assembly explicitly.');const minimums=assembly==='custom'?JSON.parse(minimumsKey):undefined;const result=await parseImportInWorker(text, { format:resolvedFormat, assembly, allowUnresolved:!assembly, name, contigs:assembly?JSON.parse(contigsKey):undefined,minimums,reference:resolvedFormat==='vcf'?reference:null }, { signal: controller.current.signal });const context=await createImportContext({workspaceId,revision,assembly,contigs:JSON.parse(contigsKey),minimums,format:resolvedFormat,name,text,reference});if(generation===epoch.current)setPrepared({key:inputKey,result,context}); }
    catch (error) { if(generation===epoch.current&&error.name!=="AbortError")setParseError(error.message); }
    finally { if(generation===epoch.current)setParsing(false); }
  }
async function readFile(file){if(!file)return;const generation=++fileEpoch.current;clearTimeout(scheduled.current);epoch.current++;controller.current?.abort();setPrepared(null);setParsing(false);try{if(file.size>ARCHIVE_LIMITS.bytes){onError('Project archive limit is 32 MB; other imports are limited to 10 MB.');return;}if(file.size>10_000_000&&format!=='project'){const prefix=await file.slice(0,4096).text();if(generation!==fileEpoch.current)return;if(format!=='auto'||!/^\s*\{/.test(prefix)||!prefix.includes('biolens-project')){onError('Import limit is 10 MB; choose Project for a supported coherent archive.');return;}}const content=await file.text();if(generation===fileEpoch.current){if(content===text)inspect();else setText(content);}}catch(error){if(generation===fileEpoch.current)onError(error.message);}}
  function replaceText(value){fileEpoch.current++;setText(value);}
  function clearSource(){if(fileInput.current)fileInput.current.value='';replaceText('');}
  function downloadOriginal(){
    const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download='biolens-original-import.txt';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="import-preview" aria-label="Import staging area" onDragOver={event=>{event.preventDefault();}} onDrop={event=>{event.preventDefault();if(saving)return;const files=event.dataTransfer.files;if(files.length>1){onError('Drop one file at a time; records within a file remain separate.');return;}if(files.length)readFile(files[0]);else replaceText(event.dataTransfer.getData('text/plain'));}}><label>Format <select aria-label="Import format" disabled={saving} value={format} onChange={e => setFormat(e.target.value)}><option value="auto">Detect from content</option>{["fasta", "bed", "gff3", "gtf", "vcf", "project"].map(f => <option key={f} value={f}>{f.toUpperCase()}</option>)}</select></label>
    <p role="status">{format==='auto'?`${detection.status}${resolvedFormat?` · ${resolvedFormat.toUpperCase()}`:''}: ${detection.reason}`:`Explicit ${format.toUpperCase()} parser; automatic detection will not replace your choice.`} Drop or paste to stage; only Import previewed data creates records.</p>
    <label>Interval assembly <select aria-label="Import assembly" disabled={saving} value={assemblyMode} onChange={e=>setAssemblyMode(e.target.value)}><option value="displayed">Displayed assembly: {state.genome}</option><option value="unresolved">Unknown assembly — retain unmapped</option></select></label>
    {!assembly&&<p>All accepted records are retained, but cannot be displayed or interpreted at genomic locations until their assembly is resolved.</p>}
    {assembly==='custom'&&<p>{customBaseline?`Custom intervals use original baseline [${customBaseline.start}, ${customBaseline.end}), not edited DNA coordinates.`:'Original custom baseline unavailable; select unknown assembly to retain unmapped records.'}</p>}
    <input aria-label="Import name" disabled={saving} value={name} onChange={e => setName(e.target.value)}/>
    <input ref={fileInput} aria-label="Choose import file" disabled={saving} type="file" accept=".fa,.fasta,.bed,.gff,.gff3,.gtf,.vcf,.json" onChange={e=>readFile(e.target.files?.[0])}/>
    <textarea aria-label="Import content" disabled={saving} readOnly={presentation.bounded} rows={8} wrap={presentation.bounded?'off':'soft'} value={presentation.displayText} onChange={e=>{if(!presentation.bounded)replaceText(e.target.value);}} placeholder="Paste sequence, intervals, gene features or a BioLens project"/>
    {presentation.bounded&&<p role="status">Read-only prefix: showing {presentation.displayText.length.toLocaleString()} of {presentation.characters.toLocaleString()} characters ({presentation.bytes.toLocaleString()} UTF-8 bytes). The complete original source is retained for validation and import; this prefix is not an editable replacement. Choose another file or clear the source to replace it. <button disabled={saving} onClick={downloadOriginal}>Download complete original import source</button><button disabled={saving} onClick={clearSource}>Clear import source</button></p>}
    <button disabled={parsing||!resolvedFormat||!text.trim()||saving} onClick={inspect}>{parsing ? "Parsing import…" : "Preview import"}</button>{parsing && <button onClick={() => {epoch.current++;controller.current.abort();setParsing(false);}}>Cancel parsing</button>}
    {parseError&&<p role="alert">{parseError} Original input is unchanged; correct it before importing.</p>}
    {preview && <div role="status"><p>{preview.sequences ? `${preview.sequences.length} sequence(s), ${preview.sequences.reduce((n,s) => n + s.sequence.length, 0)} bases; each becomes a custom workspace.` : preview.records ? `${preview.recordCount??preview.records.length} intervals${preview.vcfDataset?` (${preview.records.length} previewed; complete original VCF retained)`:''} · ${preview.assembly||'Assembly unresolved — unmapped'} · ${preview.sourceConvention} converted to [start,end).` : "Project bundle: sequence, annotations, saved views and document history."}</p>{preview.warnings.map(w => <p key={w}>{w}</p>)}
      {preview.format==='vcf'&&<p>Variant evidence only: importing does not change working DNA. Samples: {preview.samples?.join(', ')||'none declared'}. Genotypes and haplotype phase remain separate from transcript reading-frame phase; unresolved alleles require review.</p>}
{preview.format==='vcf'&&<section aria-label="VCF reference review"><p>{reference?`REF checks use original ${reference.genome} ${reference.chrom} [${reference.start}, ${reference.start+reference.sequence.length}) only, not edited DNA. Other contigs or uncovered records are unevaluated.`:'No matching immutable reference baseline available; REF checks are unevaluated.'}</p><ul>{preview.variants.slice(reviewPage*50,(reviewPage+1)*50).map((variant,index)=><li key={index}>{variant.chrom}:{variant.start+1} REF {variant.reference} · {variant.genotype.sample||'no sample'} · {variant.referenceCheck.status}: {variant.referenceCheck.reason}</li>)}</ul>{preview.variants.length>50&&<p>Page {reviewPage+1} of {Math.ceil(preview.variants.length/50)} · {preview.variants.length} previewed sample-variant checks of {preview.variantCount??preview.variants.length}. {preview.vcfDataset?'Complete checks are reproducible from the retained original VCF and immutable reference baseline.':'All checks remain in imported records.'} <button disabled={reviewPage===0} onClick={()=>setReviewPage(p=>p-1)}>Previous REF checks</button><button disabled={(reviewPage+1)*50>=preview.variants.length} onClick={()=>setReviewPage(p=>p+1)}>Next REF checks</button></p>}</section>}
      <button disabled={saving} onClick={async () => { setSaving(true); try { await onImport({ format:resolvedFormat, text, name, preview, context:prepared.context }); } catch(error) { onError(error.message); } finally { setSaving(false); } }}>Import previewed data</button></div>}
  </section>;
}

export function FeatureList({ data, view, onSelect }) {
  const [filter, setFilter] = useState(""), [page, setPage] = useState(0);
  const records = (data?.tracks || []).flatMap(t => (t.features || []).map(f => ({ ...f, kind: t.kind, track: t.id, provenance: f.provenance || t.provenance }))).filter(f => f.end > view.center - view.span / 2 && f.start < view.center + view.span / 2 && `${f.name} ${f.track}`.toLowerCase().includes(filter.toLowerCase()));
  return <section className="feature-list" aria-label="Accessible genomic features"><input aria-label="Find evidence record" placeholder="Filter active evidence" value={filter} onChange={e => { setFilter(e.target.value); setPage(0); }}/><p>{records.length} records in view. Page {page + 1}.</p>
    <ul>{records.slice(page * 50, page * 50 + 50).map((f,i) => <li key={f.id || `${page}-${i}`}><button onClick={() => onSelect(f)}>{f.name || f.kind} · {f.start + 1}–{f.end}{f.value != null ? ` · ${f.value}` : ""}</button></li>)}</ul>
    <button disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous records</button><button disabled={(page + 1) * 50 >= records.length} onClick={() => setPage(p => p + 1)}>Next records</button>
  </section>;
}
