import React, { useEffect, useRef, useState } from "react";

/** Screen-space ink, deliberately distinct from base-coordinate annotations. */
export default function AnnotationOverlay({ annotations = [], active = false, anchor, onCreate, onRemove, onError, color = "#f6bd60" }) {
  const surface = useRef(null), gesture = useRef(null), mounted = useRef(true), composing = useRef(false);
  const [stroke, setStroke] = useState(null), [note, setNote] = useState(null), [saving, setSaving] = useState(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { if (!active) { gesture.current = null; composing.current=false;setStroke(null); setNote(null); } }, [active]);
  useEffect(()=>{const cancel=()=>{gesture.current=null;setStroke(null);};window.addEventListener('blur',cancel);return()=>window.removeEventListener('blur',cancel);},[]);
  const visible = annotations.filter(annotation => sameAnchor(annotation.anchor, anchor));
  function point(event) {
    const bounds = surface.current.getBoundingClientRect();
    return [Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)), Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))];
  }
  async function save(payload) {
    setSaving(true);
    try { await onCreate?.(payload); if (mounted.current) { setStroke(null); setNote(null); } }
    catch (error) { if (mounted.current) { setStroke(null); onError?.(error?.message || String(error)); } }
    finally { if (mounted.current) setSaving(false); }
  }
  function down(event) {
    if (!active || saving || note || event.button !== 0 || event.detail > 1) return;
    event.preventDefault(); event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const next = { points: [point(event)], anchor: { ...anchor }, color, label: "" };
    gesture.current = { pointerId: event.pointerId, payload: next };
    setStroke(next);
  }
  function move(event) {
    if (!gesture.current || gesture.current.pointerId !== event.pointerId) return;
    event.preventDefault(); event.stopPropagation();
    const payload = gesture.current.payload, next = point(event), last = payload.points.at(-1);
    if (Math.hypot(next[0] - last[0], next[1] - last[1]) < 0.001) return;
    // Keep the entire stroke while reducing density at the bounded storage limit.
    if (payload.points.length >= 1024) payload.points = payload.points.filter((_, index) => index % 2 === 0);
    payload.points.push(next);
    setStroke({ ...payload, points: [...payload.points] });
  }
  function up(event) {
    if (!gesture.current || gesture.current.pointerId !== event.pointerId) return;
    event.preventDefault(); event.stopPropagation();
    const payload = gesture.current.payload;
    gesture.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (payload.points.length >= 2) save(payload); else setStroke(null);
  }
  function text(event) {
    if (!active || saving) return;
    event.preventDefault(); event.stopPropagation(); gesture.current = null; setStroke(null);
    setNote({ position: point(event), label: "", anchor: { ...anchor }, color });
  }
  function submitNote() {
    if (!note?.label.trim() || saving || composing.current) return;
    save({ anchor: note.anchor, color: note.color, label: note.label.trim(), points: [note.position, [...note.position]] });
  }
  const ink = [...visible, ...(stroke ? [stroke] : [])];
  return <div className={`annotation-overlay${active ? " is-active" : ""}`} style={{ position: "absolute", inset: 0, pointerEvents: active ? "auto" : "none", zIndex: 3 }}>
    <svg ref={surface} aria-label="Freeform viewport annotation canvas" data-testid="freeform-annotation-canvas"
      viewBox="0 0 1000 1000" preserveAspectRatio="none"
      style={{ width: "100%", height: "100%", display: "block", touchAction: "none", cursor: active ? "crosshair" : "default" }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { gesture.current = null; setStroke(null); }} onLostPointerCapture={()=>{gesture.current=null;setStroke(null);}} onDoubleClick={text}>
      {ink.map((annotation, index) => <g key={annotation.id || `draft-${index}`}>
        <polyline points={annotation.points.map(([x, y]) => `${x * 1000},${y * 1000}`).join(" ")} fill="none" stroke={annotation.color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      </g>)}
    </svg>
    {ink.filter(annotation => annotation.label).map((annotation, index) => <div key={annotation.id || index} className="freeform-note"
      style={{ position: "absolute", left: `${annotation.points[0][0] * 100}%`, top: `${annotation.points[0][1] * 100}%`, color: annotation.color, background: "#20232be8", padding: "4px 7px", borderRadius: 3, maxWidth: "min(280px, 50%)", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
      {annotation.label}{active && annotation.id && onRemove && <button type="button" aria-label={`Remove freeform note ${annotation.label}`} style={{ marginLeft: 8 }} onPointerDown={event => event.stopPropagation()} onClick={() => Promise.resolve(onRemove(annotation.id)).catch(error => onError?.(error.message))}>×</button>}
    </div>)}
    {note && <div className="freeform-note-editor" style={{ position: "absolute", left: `${Math.min(note.position[0], 0.7) * 100}%`, top: `${Math.min(note.position[1], 0.85) * 100}%`, background: "#23262e", padding: 8, border: `1px solid ${note.color}`, width: "min(280px, 70%)" }} onPointerDown={event => event.stopPropagation()}>
      <textarea aria-label="Freeform annotation text" autoFocus maxLength={200} rows={3} value={note.label} disabled={saving} placeholder="Write a viewport note…" style={{ width: "100%", resize: "none" }} onChange={event => setNote({ ...note, label: event.target.value })}
        onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}} onBlur={()=>{composing.current=false;}}
        onKeyDown={event => { if(composing.current||event.nativeEvent.isComposing||event.nativeEvent.keyCode===229){event.stopPropagation();return;}if (event.key === "Escape") setNote(null); if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); submitNote(); } }} />
      <button type="button" disabled={saving || !note.label.trim()} onClick={submitNote}>Save note</button> <button type="button" disabled={saving} onClick={() => setNote(null)}>Cancel</button>
    </div>}
  </div>;
}

function sameAnchor(a, b) {
  return !!a && !!b && a.genome === b.genome && a.chrom === b.chrom && a.sceneLevel === b.sceneLevel &&
    Math.abs(a.center - b.center) <= 0.01 && Math.abs(a.span - b.span) <= 0.01;
}
