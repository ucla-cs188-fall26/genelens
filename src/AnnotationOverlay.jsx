import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

/** Screen-space ink, deliberately distinct from base-coordinate annotations. */
export default function AnnotationOverlay({ annotations = [], active = false, anchor, onCreate, onRemove, onError, color = "#f6bd60",workspaceId,userId,historyIndex=null,sourceRevision,sourceVersion }) {
  const surface = useRef(null), gesture = useRef(null), mounted = useRef(false), composing = useRef(false),owner=useRef(null),pending=useRef(null),inputGeneration=useRef(0);
  const [stroke, setStroke] = useState(null), [draftNote, setNote] = useState(null), [saving, setSaving] = useState(false),[,refreshPending]=useState(0);
  const draftOwner=JSON.stringify([workspaceId,userId]),note=draftNote?.owner===draftOwner?draftNote:null,latestNote=useRef(null);latestNote.current=draftNote;
  const context=[workspaceId,userId,historyIndex,active,sourceRevision,sourceVersion,anchor?.genome,anchor?.chrom];
  if(!owner.current||context.some((value,index)=>!Object.is(value,owner.current.context[index])))owner.current={context};
  const token=owner.current,owns=()=>mounted.current&&owner.current===token;
  const retire=()=>{const old=gesture.current;gesture.current=null;if(old?.target?.hasPointerCapture(old.pointerId))old.target.releasePointerCapture(old.pointerId);};
  const cancel=event=>{if(!owns()||gesture.current?.owner!==token||event?.pointerId!==undefined&&gesture.current.pointerId!==event.pointerId)return;retire();setStroke(null);};
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false;retire(); }; }, []);
  useLayoutEffect(()=>{setSaving(false);if(gesture.current?.owner!==token){retire();setStroke(null);}},[token]);
  useEffect(() => { if (!active) { retire();composing.current=false;setStroke(null); } }, [active]);
  useEffect(()=>{const blur=()=>{if(mounted.current){retire();setStroke(null);}};window.addEventListener('blur',blur);return()=>window.removeEventListener('blur',blur);},[]);
  const visible = annotations.filter(annotation => sameAnchor(annotation.anchor, anchor));
  function point(event) {
    const bounds = surface.current.getBoundingClientRect();
    return [Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)), Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))];
  }
  async function save(payload) {
    if(!owns()||!active||pending.current?.owner===token||note&&pending.current?.note===note)return;
    const request={owner:token,input:inputGeneration.current,note};pending.current=request;
    setSaving(true);
    try { await onCreate?.(payload);if(mounted.current&&request.note&&latestNote.current===request.note)setNote(null);if (owns()&&inputGeneration.current===request.input) { setStroke(null); } }
    catch (error) { if (owns()&&inputGeneration.current===request.input) { setStroke(null); onError?.(error?.message || String(error)); } }
    finally {if(pending.current===request){pending.current=null;if(mounted.current)refreshPending(value=>value+1);}if (owns()) setSaving(false); }
  }
  function down(event) {
    if (!owns()||!active || pending.current?.owner===token || note || event.button !== 0 || event.detail > 1) return;
    event.preventDefault(); event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const next = { points: [point(event)], anchor: { ...anchor }, color, label: "" };
    gesture.current = { pointerId: event.pointerId, payload: next,owner:token,target:event.currentTarget };
    inputGeneration.current++;
    setStroke(next);
  }
  function move(event) {
    if (!owns()||!gesture.current || gesture.current.owner!==token||gesture.current.pointerId !== event.pointerId) return;
    event.preventDefault(); event.stopPropagation();
    const payload = gesture.current.payload, next = point(event), last = payload.points.at(-1);
    if (Math.hypot(next[0] - last[0], next[1] - last[1]) < 0.001) return;
    // Keep the entire stroke while reducing density at the bounded storage limit.
    if (payload.points.length >= 1024) payload.points = payload.points.filter((_, index) => index % 2 === 0);
    payload.points.push(next);
    setStroke({ ...payload, points: [...payload.points] });
  }
  function up(event) {
    if (!owns()||!gesture.current || gesture.current.owner!==token||gesture.current.pointerId !== event.pointerId) return;
    event.preventDefault(); event.stopPropagation();
    const payload = gesture.current.payload;
    gesture.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (payload.points.length >= 2) save(payload); else setStroke(null);
  }
  function text(event) {
    if (!owns()||!active || pending.current?.owner===token) return;
    event.preventDefault(); event.stopPropagation(); gesture.current = null; setStroke(null);
    inputGeneration.current++;setNote({ position: point(event), label: "", anchor: { ...anchor }, color,owner:draftOwner });
  }
  function submitNote() {
    if (!owns()||!active||!note?.label.trim() || pending.current?.owner===token ||pending.current?.note===note|| composing.current) return;
    save({ anchor: note.anchor, color: note.color, label: note.label.trim(), points: [note.position, [...note.position]] });
  }
  const ink = [...visible, ...(stroke ? [stroke] : [])];
  return <div className={`annotation-overlay${active ? " is-active" : ""}`} style={{ position: "absolute", inset: 0, pointerEvents: active ? "auto" : "none", zIndex: 3 }}>
    <svg ref={surface} aria-label="Freeform viewport annotation canvas" data-testid="freeform-annotation-canvas"
      viewBox="0 0 1000 1000" preserveAspectRatio="none"
      style={{ width: "100%", height: "100%", display: "block", touchAction: "none", cursor: active ? "crosshair" : "default" }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onLostPointerCapture={cancel} onDoubleClick={text}>
      {ink.map((annotation, index) => <g key={annotation.id || `draft-${index}`}>
        <polyline points={annotation.points.map(([x, y]) => `${x * 1000},${y * 1000}`).join(" ")} fill="none" stroke={annotation.color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      </g>)}
    </svg>
    {ink.filter(annotation => annotation.label).map((annotation, index) => <div key={annotation.id || index} className="freeform-note"
      style={{ position: "absolute", left: `${annotation.points[0][0] * 100}%`, top: `${annotation.points[0][1] * 100}%`, color: annotation.color, background: "#20232be8", padding: "4px 7px", borderRadius: 3, maxWidth: "min(280px, 50%)", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
      {annotation.label}{active && annotation.id && onRemove && <button type="button" aria-label={`Remove freeform note ${annotation.label}`} style={{ marginLeft: 8 }} onPointerDown={event => event.stopPropagation()} onClick={()=>{if(!owns()||!active)return;Promise.resolve().then(()=>{if(owns())return onRemove(annotation.id);}).catch(error=>{if(owns())onError?.(error.message);});}}>×</button>}
    </div>)}
    {active&&note && <div className="freeform-note-editor" style={{ position: "absolute", left: `${Math.min(note.position[0], 0.7) * 100}%`, top: `${Math.min(note.position[1], 0.85) * 100}%`, background: "#23262e", padding: 8, border: `1px solid ${note.color}`, width: "min(280px, 70%)" }} onPointerDown={event => event.stopPropagation()}>
      <textarea aria-label="Freeform annotation text" autoFocus maxLength={200} rows={3} value={note.label} disabled={saving||pending.current?.note===note} placeholder="Write a viewport note…" style={{ width: "100%", resize: "none" }} onChange={event => {if(!owns()||!active||pending.current?.owner===token||pending.current?.note===note)return;inputGeneration.current++;setNote({ ...note, label: event.target.value });}}
        onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}} onBlur={()=>{composing.current=false;}}
        onKeyDown={event => { if(composing.current||event.nativeEvent.isComposing||event.nativeEvent.keyCode===229){event.stopPropagation();return;}if (event.key === "Escape") setNote(null); if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); submitNote(); } }} />
      <button type="button" disabled={saving ||pending.current?.note===note|| !note.label.trim()} onClick={submitNote}>Save note</button> <button type="button" disabled={saving} onClick={() => {if(owns()){inputGeneration.current++;setNote(null);}}}>Cancel</button>
    </div>}
  </div>;
}

function sameAnchor(a, b) {
  return !!a && !!b && a.genome === b.genome && a.chrom === b.chrom && a.sceneLevel === b.sceneLevel &&
    Math.abs(a.center - b.center) <= 0.01 && Math.abs(a.span - b.span) <= 0.01;
}
