import {useNavigationLayerProducer} from './use-navigation-layer-producer.js';
import React, { useEffect, useLayoutEffect, useRef, useState,useMemo } from "react";
import {useSketchPreparation} from './use-sketch-preparation.js';
import {sketchPayloadDigest} from '../shared/sketch-preparation-draft.js';
import {createNeverIssuedFailure} from '../shared/never-issued-operation.js';
import * as recoveryJournal from './recovery-journal.js';
import {viewportNoteBottomInset} from './viewport-note-layout.js';

/** Screen-space ink, deliberately distinct from base-coordinate annotations. */
export default function AnnotationOverlay({ annotations = [], active = false, showPreparation=active,anchor, onCreate, onRemove, onError, color = "#f6bd60",workspaceId,userId,historyIndex=null,sourceRevision,sourceVersion,readSubmissionEvidence,submissionVersion,onOpenRecovery,onNavigationLayers }) {
  const surface = useRef(null), gesture = useRef(null), mounted = useRef(false), composing = useRef(false),owner=useRef(null),pending=useRef(null),inputGeneration=useRef(0);
  const [stroke, setStroke] = useState(null),[saving, setSaving] = useState(false),[message,setMessage]=useState(''),[focusNoteId,setFocusNoteId]=useState(null),[,refreshPending]=useState(0);
  const context=[workspaceId,userId,historyIndex,active,sourceRevision,sourceVersion,anchor?.genome,anchor?.chrom];
  if(!owner.current||context.some((value,index)=>!Object.is(value,owner.current.context[index])))owner.current={context};
  const token=owner.current,owns=()=>mounted.current&&owner.current===token;
  const {recovery,parsed,storageStatus,verified,evidenceError}=useSketchPreparation({workspaceId,userId,kind:'viewport-note',isCurrent:owns,ownershipToken:token,readSubmissionEvidence,submissionVersion});
  const prepared=parsed.record?.draft,note=prepared?.variant==='stroke'?null:prepared,preparedStroke=prepared?.variant==='stroke'?prepared:null,submissions=parsed.record?.submissions??[],capability={readOnly:!active,isLive:historyIndex===null};
  const sameNote=(left,right)=>left&&right&&left.draftId===right.draftId&&left.generation===right.generation;
  const currentDraftMatches=draft=>sameNote(recovery?.read().record?.draft,draft);
  const noteSubmitted=!!note&&submissions.some(item=>item.draftId===note.draftId&&item.generation===note.generation);
  const strokeSubmitted=!!preparedStroke&&submissions.some(item=>item.draftId===preparedStroke.draftId&&item.generation===preparedStroke.generation);
  const strokeDraft=payload=>({draftId:crypto.randomUUID(),generation:0,variant:'stroke',points:payload.points.map(point=>[...point]),anchor:{...payload.anchor},color:payload.color});
  const retire=()=>{const old=gesture.current;gesture.current=null;if(old?.grant)old.recovery.retainCapturedDraft(old.grant,old.payload.points);if(old?.target?.hasPointerCapture(old.pointerId))old.target.releasePointerCapture(old.pointerId);};
  const retainCurrent=()=>{const held=gesture.current;if(!owns()||held?.owner!==token)return;const result=held.recovery.retainCapturedDraft(held.grant,held.payload.points);if(result?.status==='retained')setMessage('Stroke preparation retained; not submitted.');};
  const cancel=event=>{if(!owns()||gesture.current?.owner!==token||event?.pointerId!==undefined&&gesture.current.pointerId!==event.pointerId)return;retainCurrent();retire();setStroke(null);};
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false;retire(); }; }, []);
  useLayoutEffect(()=>{setSaving(false);setFocusNoteId(null);if(gesture.current?.owner!==token){retire();setStroke(null);}},[token]);
  useEffect(() => { if (!active) { retire();composing.current=false;setStroke(null); } }, [active]);
  const currentCancel=useRef(null);currentCancel.current=cancel;
  const measureLayout=useRef(null);
  useLayoutEffect(()=>{
    if(!showPreparation)return;
    const svg=surface.current,container=svg?.parentElement;
    if(!container?.style?.setProperty)return;
    const rail=svg.closest?.('.studio-app')?.querySelector('.studio-toolrail');
    let retired=false;
    const measure=()=>{
      if(retired)return;
      const style=rail&&window.getComputedStyle?.(rail);
      const visible=rail&&!rail.hidden&&style?.display!=='none'&&style?.visibility!=='hidden'&&rail.getClientRects?.().length;
      const inset=viewportNoteBottomInset(svg.getBoundingClientRect(),visible?rail.getBoundingClientRect():null);
      container.style.setProperty('--viewport-note-bottom-inset',`${inset}px`);
    };
    measureLayout.current=measure;
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(measure):null;
    observer?.observe(svg);if(rail)observer?.observe(rail);
    window.addEventListener('resize',measure);
    return()=>{retired=true;if(measureLayout.current===measure)measureLayout.current=null;observer?.disconnect();window.removeEventListener('resize',measure);};
  },[showPreparation]);
  useLayoutEffect(()=>{if(showPreparation)measureLayout.current?.();});
  useEffect(()=>{const blur=()=>currentCancel.current?.();window.addEventListener('blur',blur);return()=>window.removeEventListener('blur',blur);},[]);
  const visible = annotations.filter(annotation => sameAnchor(annotation.anchor, anchor));
  function point(event) {
    const bounds = surface.current.getBoundingClientRect();
    return [Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)), Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))];
  }
  async function save(payload,draftOverride=note) {
    const alreadySubmitted=draftOverride&&submissions.some(item=>item.draftId===draftOverride.draftId&&item.generation===draftOverride.generation);
    if(!owns()||!active||!verified||parsed.status==='unknown'||pending.current?.owner===token||sameNote(pending.current?.note,draftOverride)||alreadySubmitted)return;
    const request={owner:token,input:inputGeneration.current,note:draftOverride};pending.current=request;
    let issuedId;
    try {
      const next=draftOverride??strokeDraft(payload);
      if(draftOverride){const current=recovery.read().record?.draft;if(!sameNote(current,draftOverride))throw Error('The preparation changed. Review the current draft before saving.');}
      else {const stored=recovery.setDraft(next,capability);if(!['updated','unchanged'].includes(stored.status))throw Error(stored.message||'Preparation could not be retained.');}setStroke(null);
      const operationId=crypto.randomUUID(),claim=recovery.claimSubmission({operationId,draftId:next.draftId,generation:next.generation,payloadDigest:sketchPayloadDigest(payload)},capability);
      if(!claim.canIssue)throw Error(claim.message||'Use the original request recovery controls.');
      issuedId=operationId;if(!owns())throw createNeverIssuedFailure('The viewport context changed before issue.',{ticket:claim.issueTicket,identity:{operationId,userId,workspaceId,type:'freeformAnnotation'},readJournalEntries:()=>recoveryJournal.list({workspaceId,userId})});setSaving(true);
      const event=await onCreate?.(payload,{operationId,issueTicket:claim.issueTicket});const acknowledged=recovery.observeAck({workspaceId,event});if(owns()&&inputGeneration.current===request.input){setStroke(null);setMessage(acknowledged?'Viewport annotation saved':'Viewport save unconfirmed; use original request recovery controls.');}
    }
    catch (error) {if(issuedId)recovery.observeFailure(issuedId,error);if (owns()&&inputGeneration.current===request.input) {if(issuedId)setStroke(null);setMessage(error?.message||String(error));onError?.(error?.message || String(error)); } }
    finally {if(pending.current===request){pending.current=null;if(mounted.current)refreshPending(value=>value+1);}if (owns()) setSaving(false); }
  }
  function down(event) {
    if (!owns()||!active || !verified||parsed.status==='unknown'||pending.current?.owner===token || note ||preparedStroke&&!strokeSubmitted|| event.button !== 0 || event.detail > 1) return;
    event.preventDefault(); event.stopPropagation();
    const next = { points: [point(event)], anchor: { ...anchor }, color, label: "" };
    const seeded=recovery.seedCapturedDraft(strokeDraft(next),capability);if(!seeded.grant){setMessage(seeded.message||'Stroke preparation could not be retained.');return;}
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { pointerId: event.pointerId, payload: next,owner:token,target:event.currentTarget,grant:seeded.grant,recovery,startClient:[event.clientX,event.clientY],dragging:false };
    inputGeneration.current++;
    setStroke(next);
  }
  function move(event) {
    if (!owns()||!gesture.current || gesture.current.owner!==token||gesture.current.pointerId !== event.pointerId) return;
    event.preventDefault(); event.stopPropagation();
    // Browser-valid clicks/double-clicks may move a few CSS pixels. Do not turn
    // that jitter into an automatic durable stroke; interrupted seeds remain
    // recoverable through the independent cancellation/retirement path.
    const held=gesture.current;
    if(!held.dragging){if(Math.hypot(event.clientX-held.startClient[0],event.clientY-held.startClient[1])<4)return;held.dragging=true;}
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
    const held=gesture.current,payload=held.payload;
    const retained=payload.points.length>=2?held.recovery.retainCapturedDraft(held.grant,payload.points):held.recovery.discardCapturedDraft(held.grant);
    gesture.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if(payload.points.length>=2&&retained.status==='retained')save(payload,held.recovery.read().record?.draft);else {setStroke(null);if(payload.points.length>=2)setMessage('The preparation changed; this gesture was not submitted.');}
  }
  function text(event) {
    if (!owns()||!active ||!verified||parsed.status==='unknown'|| pending.current?.owner===token) return;
    if(note&&!noteSubmitted||preparedStroke&&!strokeSubmitted){setMessage('Review or discard the retained viewport preparation before placing another.');return;}
    event.preventDefault(); event.stopPropagation(); gesture.current = null; setStroke(null);
    inputGeneration.current++;const draftId=crypto.randomUUID();recovery.setDraft({draftId,generation:0,variant:'note',position:point(event),text:'',anchor:{...anchor},color},capability);setFocusNoteId(draftId);setMessage('');
  }
  function submitNote() {
    if (!owns()||!active||!note?.text.trim() || pending.current?.owner===token ||sameNote(pending.current?.note,note)||noteSubmitted|| composing.current) return;
    save({ anchor: note.anchor, color: note.color, label: note.text.trim(), points: [note.position, [...note.position]] });
  }
  const preparationStatus=<>
      {message&&<small role="status">{message}</small>}<small role="status">{evidenceError||storageStatus.message}</small>
      {preparedStroke&&<div><p>Prepared stroke: {preparedStroke.points.length} points · {preparedStroke.anchor.genome} {preparedStroke.anchor.chrom} · {preparedStroke.anchor.sceneLevel} view · center {preparedStroke.anchor.center}, span {preparedStroke.anchor.span} bp. View-bound ink, not a genomic interval. {strokeSubmitted?'Original save is unconfirmed or retained.':'Not submitted.'}</p>
        {!sameAnchor(preparedStroke.anchor,anchor)&&<p>Original viewport retained; this stroke is not relocated to the current view.</p>}
        <button type="button" disabled={!active||saving||strokeSubmitted||preparedStroke.points.length<2} onClick={()=>save({anchor:preparedStroke.anchor,color:preparedStroke.color,label:'',points:preparedStroke.points},preparedStroke)}>Save original stroke</button>
        <button type="button" disabled={!active||saving} onClick={()=>{if(owns()&&currentDraftMatches(preparedStroke))recovery.discardDraft(capability);}}>Discard prepared stroke</button>
        <details><summary>Copy prepared stroke data</summary><textarea aria-label="Prepared viewport stroke data" readOnly value={JSON.stringify({points:preparedStroke.points,anchor:preparedStroke.anchor,color:preparedStroke.color})}/></details>
      </div>}
      {parsed.status==='unknown'&&<><p>Unrecognized viewport preparation retained. Copy it before deliberate discard. Submitted requests may still complete.</p><textarea aria-label="Unrecognized viewport preparation" readOnly value={JSON.stringify(parsed.raw)}/><button type="button" disabled={!active} onClick={()=>{if(owns())recovery.discardUnknown(parsed.raw,capability);}}>Discard unrecognized viewport preparation</button></>}
      {submissions.length>0&&<div role="status">Viewport save unconfirmed or retained locally. Use Resume syncing or review original requests; do not submit the same preparation again.{submissions.map(item=><small key={item.operationId}>{item.operationId} · {item.status}{item.error?' · '+item.error:''}</small>)}<button type="button" onClick={onOpenRecovery}>Review original sketch requests</button></div>}
  </>;
  const ink = [...visible, ...(stroke ? [stroke] : []),...(preparedStroke&&sameAnchor(preparedStroke.anchor,anchor)&&!stroke?[preparedStroke]:[])];
  const navigationOwner=useMemo(()=>({}),[workspaceId,userId,historyIndex,sourceRevision,sourceVersion,annotations,anchor?.genome,anchor?.chrom,anchor?.sceneLevel,anchor?.center,anchor?.span]);
  const committedGeometry=useRef(null);
  useLayoutEffect(()=>{
    const svg=surface.current,entry={owner:navigationOwner,svg,known:Array.isArray(annotations),ready:false};
    // Count the actual committed SVG groups, including any separate local draft.
    // This is presentation readiness, never a biological evidence assertion.
    entry.ready=!!svg&&svg.isConnected===true&&svg.getAttribute?.('data-testid')==='freeform-annotation-canvas'&&svg.childElementCount===ink.length&&!!svg.parentElement&&[...svg.parentElement.children].filter(node=>node.classList?.contains('freeform-note')).length===ink.filter(row=>row.label).length;
    committedGeometry.current=entry;return()=>{if(committedGeometry.current===entry)committedGeometry.current=null;};
  },[navigationOwner,ink]);
  const navigationLayers=useNavigationLayerProducer({owner:navigationOwner,isCurrent:()=>owns()&&committedGeometry.current?.owner===navigationOwner&&committedGeometry.current.svg===surface.current&&surface.current?.isConnected===true,read:()=>{const entry=committedGeometry.current,fonts=entry.svg.ownerDocument?.fonts,ready=entry.ready&&fonts?.status!=='loading';return {known:entry.known,complete:entry.known&&ready,empty:annotations.length===0,layers:annotations.length?[{id:'viewport-ink',status:ready?'ready':'pending'}]:[]};}});
  useLayoutEffect(()=>{
    let release=onNavigationLayers?.(navigationLayers);const fonts=surface.current?.ownerDocument?.fonts;
    const loaded=()=>{if(!owns()||navigationLayers.isCurrent()!==true)return;if(typeof release==='function')release();release=onNavigationLayers?.(navigationLayers);};
    fonts?.addEventListener?.('loadingdone',loaded);
    return()=>{fonts?.removeEventListener?.('loadingdone',loaded);if(typeof release==='function')release();};
  },[navigationLayers,onNavigationLayers]);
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
    {showPreparation&&note && <div className="freeform-note-editor" style={{ position: "absolute",pointerEvents:'auto',boxSizing:'border-box', left: `clamp(8px, ${note.position[0]*100}%, max(8px, calc(100% - 288px)))`, top: `clamp(8px, ${note.position[1]*100}%, max(8px, calc(100% - 268px - var(--viewport-note-bottom-inset, 0px))))`, background: "#23262e", padding: 8, border: `1px solid ${note.color}`, width: "min(280px, calc(100% - 16px))",maxHeight:'min(260px, calc(100% - 16px - var(--viewport-note-bottom-inset, 0px)))',overflow:'auto' }} onPointerDown={event => event.stopPropagation()}>
      <small>Drawing settings return after this note is saved or discarded. Switching modes retains this preparation.</small>
      <small>Prepared for {note.anchor.genome} {note.anchor.chrom} · {note.anchor.sceneLevel} view · center {note.anchor.center}, span {note.anchor.span} bp. View-bound note, not a genomic interval.</small>
      {!sameAnchor(note.anchor,anchor)&&<p>Original viewport retained; saving does not move this note to the current view.</p>}
      <textarea aria-label="Freeform annotation text" autoFocus={focusNoteId===note.draftId} maxLength={200} rows={3} value={note.text} readOnly={!active} disabled={saving||sameNote(pending.current?.note,note)} placeholder="Write a viewport note…" style={{ width: "100%", boxSizing:"border-box", resize: "none" }} onChange={event => {if(!owns()||!active||!currentDraftMatches(note)||pending.current?.owner===token||sameNote(pending.current?.note,note))return;inputGeneration.current++;recovery.setDraft({ ...note, text:event.target.value,generation:note.generation+1 },capability);}}
        onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}} onBlur={()=>{composing.current=false;}}
        onKeyDown={event => { if(composing.current||event.nativeEvent.isComposing||event.nativeEvent.keyCode===229){event.stopPropagation();return;}if (event.key === "Escape"&&owns()&&active&&currentDraftMatches(note)&&!noteSubmitted)recovery.discardDraft(capability); if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); submitNote(); } }} />
      <button type="button" disabled={!active||saving ||sameNote(pending.current?.note,note)||noteSubmitted|| !note.text.trim()} onClick={submitNote}>{sameAnchor(note.anchor,anchor)?'Save note':'Save for original viewport'}</button> <button type="button" disabled={!active||saving} onClick={() => {if(owns()&&currentDraftMatches(note)){inputGeneration.current++;recovery.discardDraft(capability);}}}>Discard prepared note</button>
      {preparationStatus}
    </div>}
    {showPreparation&&!note&&<div style={{position:'absolute',pointerEvents:'auto',boxSizing:'border-box',bottom:'calc(8px + var(--viewport-note-bottom-inset, 0px))',left:8,maxWidth:'min(320px, calc(100% - 16px))',maxHeight:'min(25vh, calc(100% - 16px - var(--viewport-note-bottom-inset, 0px)))',overflow:'auto',background:'#23262ef2',padding:6}} onPointerDown={event=>event.stopPropagation()}>
      {preparationStatus}
    </div>}
  </div>;
}

function sameAnchor(a, b) {
  return !!a && !!b && a.genome === b.genome && a.chrom === b.chrom && a.sceneLevel === b.sceneLevel &&
    Math.abs(a.center - b.center) <= 0.01 && Math.abs(a.span - b.span) <= 0.01;
}
