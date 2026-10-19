import React, { useState } from "react";
import AnnotationIntervalFields from './AnnotationIntervalFields.jsx';
import { AnchoredNoteEditor } from './AnchoredNoteEditor.jsx';
import { annotationCoordinates } from './annotation-coordinates.js';

export function AnnotationManager({ state, range, onAction, onFocus, onError,chromosomes=[],readOnly=false,isLive=true,onEditNote,workspaceId='legacy',userId='legacy' }) {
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
      {['highlight','text'].includes(a.kind)&&a.end>a.start&&a.anchor?.kind!=='boundary'&&!(state.deletedAnnotations||[]).some(item=>item.id===a.id)&&<AnnotationIntervalFields key={JSON.stringify([userId,workspaceId,a.id])} workspaceId={workspaceId} userId={userId} isLive={isLive} annotation={a} state={state} chromosomes={chromosomes} readOnly={readOnly} onSave={payload=>onAction('updateAnnotation',payload)} onError={onError}/>}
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
