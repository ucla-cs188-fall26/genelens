import React, { useEffect, useMemo, useRef, useState } from "react";
import { detectImportFormat } from '../shared/import-detection.js';
import { createImportContext,customImportBaseline,importReferenceBaseline } from '../shared/import-source-context.js';
import { parseImportInWorker } from "./parse-import-worker.js";
import { parseIntervalSelection } from "../shared/selection-input.js";
import AnnotationIntervalFields from './AnnotationIntervalFields.jsx';
const annotationCoordinates = annotation => annotation.anchor?.domain === 'reference'
  ? `${annotation.anchor.assembly} ${annotation.anchor.contig}:${annotation.start + 1}–${annotation.end} · Reference`
  : annotation.anchor?.kind === 'boundary' ? `Project boundary ${annotation.start}` : `Project ${annotation.start + 1}–${annotation.end}`;

export function AnchoredNoteEditor({ annotation, onSave, onClose, onError }) {
  const [text, setText] = useState(annotation.label || ""), [status, setStatus] = useState("Saved");
  const draftKey = `biolens:annotation-draft:${annotation.id}`;
  useEffect(() => { const saved = localStorage.getItem(draftKey); if (saved !== null && saved !== annotation.label) { setText(saved); setStatus("Local only"); } }, [draftKey]);
  async function save() {
    if (text === annotation.label) return;
    setStatus("Syncing");
    try { await onSave({ id: annotation.id, label: text }); localStorage.removeItem(draftKey); setStatus("Saved"); }
    catch (error) { setStatus("Sync failed"); onError(error.message); }
  }
  useEffect(() => { if (text === annotation.label) return; const timer = setTimeout(save, 750); return () => clearTimeout(timer); }, [text]);
  return <section className="anchored-note-editor"><header><strong>{annotationCoordinates(annotation)}</strong><button aria-label="Close annotation editor" onClick={() => { save(); onClose(); }}>×</button></header>
    <textarea aria-label="Edit anchored annotation text" autoFocus rows={3} maxLength={2000} value={text} onChange={e => { setText(e.target.value); setStatus("Local only"); localStorage.setItem(draftKey, e.target.value); }} onBlur={save}/><small role="status">{status}</small>{status === "Sync failed" && <button onClick={save}>Retry annotation save</button>}
  </section>;
}

export function ExactTools({ state, range, strand, mode, preview, previewBoundary, onPreviewBoundary, onSelectIntervals, onRange, onPin, onAnnotation, onClose, onError, color = "#66dfb1", onColor }) {
  const [start, setStart] = useState(range.start + 1), [end, setEnd] = useState(range.end), [boundary, setBoundary] = useState(range.start);
  const formRef = useRef(null), boundaryInput = useRef(null), numericEditedAt = useRef(-Infinity);
  const [text, setText] = useState("");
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
    if (mode !== "pin" || event.target.matches("input,textarea,select")) return;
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
    <label>Color <input aria-label="Genomic annotation color" type="color" value={color} onChange={e => onColor?.(e.target.value)}/></label>
    {mode === "pin" ? <button disabled={!validBoundary} onClick={place}>Place pin</button> : <button disabled={!validRange} onClick={() => Promise.resolve(onAnnotation({ start: start - 1, end, label: text || (mode === "text" ? "Note" : "Highlight"), kind: mode === "text" ? "text" : "highlight", color, strand })).catch(onError)}>{mode === "text" ? "Add anchored text" : "Save highlight"}</button>}
  </section>;
}

export function AnnotationManager({ state, range, onAction, onFocus, onError,chromosomes=[],readOnly=false }) {
  const [query, setQuery] = useState(""), [includeDeleted, setIncludeDeleted] = useState(false);
  const items = [...state.annotations, ...(includeDeleted ? state.deletedAnnotations || [] : [])].filter(a => `${a.label} ${a.author} ${a.status} ${a.mappingStatus} ${annotationCoordinates(a)} ${(a.tags || []).join(" ")}`.toLowerCase().includes(query.toLowerCase()));
  const call = (type, payload) => Promise.resolve(onAction(type, payload)).catch(onError);
  return <section className="annotation-manager" aria-label="Project annotations">
    <input aria-label="Search annotations" placeholder="Text, author, tag, status…" value={query} onChange={e => setQuery(e.target.value)}/>
    <label><input type="checkbox" checked={includeDeleted} onChange={e => setIncludeDeleted(e.target.checked)}/> Include deleted targets and notes</label>
    {items.length === 0 && <p>No matching annotations.</p>}
    {items.map(a => <article key={a.id}><button title="Inspect annotation; Ctrl-click to frame" onClick={event => onFocus(a,{zoom:event.ctrlKey})}>{a.label || a.kind || "Annotation"}</button><small>{annotationCoordinates(a)} · {a.status || "open"} · {a.mappingStatus || "anchored"} · {a.author}</small>
      <input aria-label={`Rename annotation ${a.id}`} defaultValue={a.label} maxLength={200} onBlur={e => { if (e.target.value !== a.label) call("updateAnnotation", { id: a.id, label: e.target.value }); }}/>
      {['highlight','text'].includes(a.kind)&&a.end>a.start&&a.anchor?.kind!=='boundary'&&!(state.deletedAnnotations||[]).some(item=>item.id===a.id)&&<AnnotationIntervalFields annotation={a} state={state} chromosomes={chromosomes} readOnly={readOnly} onSave={payload=>onAction('updateAnnotation',payload)} onError={onError}/>}
      <div>{(state.deletedAnnotations || []).some(item => item.id === a.id) ? <button onClick={() => call("restoreAnnotation", { id: a.id, ...(a.mappingStatus === "deleted-target" ? { anchor: { kind: range.start === range.end ? "boundary" : "interval", start: range.start, end: range.end, boundary: range.start, strand: state.view.strand || "+" } } : {}) })}>{a.mappingStatus === "deleted-target" ? "Restore at current selection" : "Restore"}</button> : <>
        <button onClick={() => call("updateAnnotation", { id: a.id, status: a.status === "resolved" ? "open" : "resolved" })}>{a.status === "resolved" ? "Reopen" : "Resolve"}</button>
        <button onClick={() => call("updateAnnotation", { id: a.id, hidden: !a.hidden })}>{a.hidden ? "Show" : "Hide"}</button>
        <button onClick={() => call("removeAnnotation", { id: a.id })}>Delete</button>
        {a.anchor?.domain !== 'reference' && <button onClick={() => call("updateAnnotation", { id: a.id, anchor: { kind: range.start === range.end ? "boundary" : "interval", start: range.start, end: range.end, boundary: range.start, strand: state.view.strand || "+" } })}>Reanchor to current selection</button>}
        <input aria-label={`Color annotation ${a.id}`} type="color" value={a.color || "#66dfb1"} onChange={e => call("updateAnnotation", { id: a.id, color: e.target.value })}/>
      </>}</div>
    </article>)}
  </section>;
}

export function ImportPreview({ state, referenceState, chromosomes, workspaceId, revision, onImport, onError }) {
  const [assemblyMode,setAssemblyMode]=useState('displayed');
  const [reviewPage,setReviewPage]=useState(0);
  const assembly=assemblyMode==='displayed'?state.genome:null;
  const [format, setFormat] = useState("auto"), [text, setText] = useState(""), [prepared, setPrepared] = useState(null), [name, setName] = useState("Imported data"), [saving, setSaving] = useState(false), [parseError,setParseError]=useState('');
  const controller = useRef(null), scheduled=useRef(null), epoch=useRef(0),fileEpoch=useRef(0), [parsing, setParsing] = useState(false);
  const detection=useMemo(()=>detectImportFormat(text),[text]),resolvedFormat=format==='auto'?detection.format:format;
  const customBaseline=customImportBaseline(state);
  const contigsKey=JSON.stringify(state.genome==='custom'?customBaseline?.contigs||{}:Object.fromEntries(chromosomes.map(c=>[c.name,c.size])));
  const minimumsKey=JSON.stringify(customBaseline?.minimums||null);
  const reference=useMemo(()=>importReferenceBaseline(referenceState,assembly),[referenceState?.genome,referenceState?.chrom,referenceState?.start,referenceState?.reference,assembly]);
  const referenceKey=useMemo(()=>JSON.stringify(reference),[reference]);
  const inputKey=JSON.stringify([workspaceId,revision,text,resolvedFormat,name,assembly,state.chrom,contigsKey,minimumsKey,resolvedFormat==='vcf'?referenceKey:null]);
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
  async function readFile(file){if(!file)return;const generation=++fileEpoch.current;clearTimeout(scheduled.current);epoch.current++;controller.current?.abort();setPrepared(null);setParsing(false);if(file.size>10_000_000){onError('Import limit is 10 MB.');return;}try{const content=await file.text();if(generation===fileEpoch.current){if(content===text)inspect();else setText(content);}}catch(error){if(generation===fileEpoch.current)onError(error.message);}}
  function replaceText(value){fileEpoch.current++;setText(value);}
  return <section className="import-preview" aria-label="Import staging area" onDragOver={event=>{event.preventDefault();}} onDrop={event=>{event.preventDefault();if(saving)return;const files=event.dataTransfer.files;if(files.length>1){onError('Drop one file at a time; records within a file remain separate.');return;}if(files.length)readFile(files[0]);else replaceText(event.dataTransfer.getData('text/plain'));}}><label>Format <select aria-label="Import format" disabled={saving} value={format} onChange={e => setFormat(e.target.value)}><option value="auto">Detect from content</option>{["fasta", "bed", "gff3", "gtf", "vcf", "project"].map(f => <option key={f} value={f}>{f.toUpperCase()}</option>)}</select></label>
    <p role="status">{format==='auto'?`${detection.status}${resolvedFormat?` · ${resolvedFormat.toUpperCase()}`:''}: ${detection.reason}`:`Explicit ${format.toUpperCase()} parser; automatic detection will not replace your choice.`} Drop or paste to stage; only Import previewed data creates records.</p>
    <label>Interval assembly <select aria-label="Import assembly" disabled={saving} value={assemblyMode} onChange={e=>setAssemblyMode(e.target.value)}><option value="displayed">Displayed assembly: {state.genome}</option><option value="unresolved">Unknown assembly — retain unmapped</option></select></label>
    {!assembly&&<p>All accepted records are retained, but cannot be displayed or interpreted at genomic locations until their assembly is resolved.</p>}
    {assembly==='custom'&&<p>{customBaseline?`Custom intervals use original baseline [${customBaseline.start}, ${customBaseline.end}), not edited DNA coordinates.`:'Original custom baseline unavailable; select unknown assembly to retain unmapped records.'}</p>}
    <input aria-label="Import name" disabled={saving} value={name} onChange={e => setName(e.target.value)}/>
    <input aria-label="Choose import file" disabled={saving} type="file" accept=".fa,.fasta,.bed,.gff,.gff3,.gtf,.vcf,.json" onChange={e=>readFile(e.target.files?.[0])}/>
    <textarea aria-label="Import content" disabled={saving} rows={8} value={text} onChange={e=>replaceText(e.target.value)} placeholder="Paste sequence, intervals, gene features or a BioLens project"/>
    <button disabled={parsing||!resolvedFormat||!text.trim()||saving} onClick={inspect}>{parsing ? "Parsing import…" : "Preview import"}</button>{parsing && <button onClick={() => {epoch.current++;controller.current.abort();setParsing(false);}}>Cancel parsing</button>}
    {parseError&&<p role="alert">{parseError} Original input is unchanged; correct it before importing.</p>}
    {preview && <div role="status"><p>{preview.sequences ? `${preview.sequences.length} sequence(s), ${preview.sequences.reduce((n,s) => n + s.sequence.length, 0)} bases; each becomes a custom workspace.` : preview.records ? `${preview.records.length} intervals · ${preview.assembly||'Assembly unresolved — unmapped'} · ${preview.sourceConvention} converted to [start,end).` : "Project bundle: sequence, annotations, saved views and document history."}</p>{preview.warnings.map(w => <p key={w}>{w}</p>)}
      {preview.format==='vcf'&&<p>Variant evidence only: importing does not change working DNA. Samples: {preview.samples?.join(', ')||'none declared'}. Genotypes and haplotype phase remain separate from transcript reading-frame phase; unresolved alleles require review.</p>}
      {preview.format==='vcf'&&<section aria-label="VCF reference review"><p>{reference?`REF checks use original ${reference.genome} ${reference.chrom} [${reference.start}, ${reference.start+reference.sequence.length}) only, not edited DNA. Other contigs or uncovered records are unevaluated.`:'No matching immutable reference baseline available; REF checks are unevaluated.'}</p><ul>{preview.variants.slice(reviewPage*50,(reviewPage+1)*50).map((variant,index)=><li key={index}>{variant.chrom}:{variant.start+1} REF {variant.reference} · {variant.genotype.sample||'no sample'} · {variant.referenceCheck.status}: {variant.referenceCheck.reason}</li>)}</ul>{preview.variants.length>50&&<p>Page {reviewPage+1} of {Math.ceil(preview.variants.length/50)} · {preview.variants.length} sample-variant checks. All checks remain in imported records. <button disabled={reviewPage===0} onClick={()=>setReviewPage(p=>p-1)}>Previous REF checks</button><button disabled={(reviewPage+1)*50>=preview.variants.length} onClick={()=>setReviewPage(p=>p+1)}>Next REF checks</button></p>}</section>}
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
