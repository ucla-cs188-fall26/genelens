import {secondaryPointerActivation} from '../shared/platform-shortcuts.js';
import {keyboardTextOwnsEvent} from '../shared/keyboard-ownership.js';
import {selectionEdgeVector} from '../shared/selection-edge-pan.js';
import {useSelectionEdgePan} from './use-selection-edge-pan.js';
import {useGenomicGesturePreview} from './use-genomic-selection-gesture.js';
import React,{useId,useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {X,Download,Save,Plus,Scissors,Tag} from 'lucide-react';
import WindowResize from './PersistedWindowResize.jsx';
import {BASE_COLORS} from '../shared/model.js';
import EditFeedback from './EditFeedback.js';
import {useAdvancedEditReview} from './use-advanced-edit-review.js';
import AdvancedEditComparison from './AdvancedEditComparison.jsx';
import {coordinateDraftValue,coordinateDraftRange,coordinateInsertionLabel} from '../shared/advanced-coordinate-draft.js';

export default function AdvancedRangeEditor({graphicalSelection,selectionSourceScope,layout,shownPanel,sequence,start,range,replacementDNA,strand='+',annotationLabel,color,annotations,mutationDisabled,mutationUnavailableReason,onClose,onExport,onSelectRange,onApplyEdit,onPrepareEdit,onConfirmEdit,reviewScope,coordinateDraft,onCoordinateConventionChange,onAnnotate,onRemoveAnnotation,onStartChange,onEndChange,onReplacementChange,onAnnotationChange,onColorChange,editFeedback,onDismissEditFeedback}) {
  const review=useAdvancedEditReview({sequence,start,range,replacementDNA,strand,mutationDisabled,onApplyEdit,onPrepareEdit,onConfirmEdit,reviewScope});
  const composing=useRef(new Set()),pendingCoordinates=useRef(null),[coordinateNotice,setCoordinateNotice]=useState(null);
  const graphicalPreview=useGenomicGesturePreview(graphicalSelection),previewElement=useRef(null),previewDrag=useRef(null),previewClick=useRef(false),previewCommitted=useRef(null);
  const [previewPage,setPreviewPage]=useState(null);
  const previewOwner=useMemo(()=>({}),[selectionSourceScope?.owner,sequence,start,strand,shownPanel]);
  const previewStart=Math.max(0,Math.min(Math.max(0,sequence.length-160),previewPage?.owner===previewOwner?previewPage.start:Math.max(0,range.start-20)));
  const previewWindow=useRef(null);useInsertionEffect(()=>{previewWindow.current={owner:previewOwner,start:previewStart};});
  const previewEdge=useSelectionEdgePan({owner:previewOwner,isActive:ticket=>previewCurrent()&&previewDrag.current?.ticket===ticket&&graphicalSelection?.isCurrent(ticket)===true&&graphicalSelection.getSnapshot().moved===true,
    readStep:(contact,elapsed)=>{const box=contact.element?.getBoundingClientRect(),vector=selectionEdgeVector({rectangle:box,pointer:contact,elapsed,axes:'y'});if(!vector)return null;const before=previewWindow.current?.start,next=Math.max(0,Math.min(Math.max(0,sequence.length-160),before+Math.sign(vector.y)*20));return next!==before?{before,next}:null;},
    onStep:step=>setPreviewPage({owner:previewOwner,start:step.next}),stepSettled:step=>previewWindow.current?.start!==step.before,
    onReproject:contact=>movePreview({pointerId:contact.pointerId,clientX:contact.x,clientY:contact.y,currentTarget:contact.element})});
  const previewCurrent=()=>{const current=previewCommitted.current;return current?.owner===previewOwner&&!!current.graphicalSelection&&current.selectionSourceScope?.isCurrent(current.selectionSourceScope.owner)===true&&!current.coordinateDraft?.dirty&&!composing.current.size&&!current.review.review;};
  useInsertionEffect(()=>{const entry={owner:previewOwner,current:previewCurrent,graphicalSelection,selectionSourceScope,coordinateDraft,review};previewCommitted.current=entry;return()=>{if(previewCommitted.current===entry)previewCommitted.current=null;};});
  const cancelPreview=()=>{const drag=previewDrag.current;if(drag?.owner!==previewOwner)return;previewDrag.current=null;previewEdge.stop();if(drag){graphicalSelection?.cancel();if(drag.element.hasPointerCapture?.(drag.pointerId))drag.element.releasePointerCapture(drag.pointerId);}};
  useLayoutEffect(()=>()=>cancelPreview(),[previewOwner,graphicalSelection]);
  useLayoutEffect(()=>{if(typeof window==='undefined')return;const blur=()=>cancelPreview(),escape=event=>{if(event.key==='Escape'&&!event.defaultPrevented&&!event.isComposing&&!event.nativeEvent?.isComposing&&!keyboardTextOwnsEvent(event.target)&&previewDrag.current?.owner===previewOwner){cancelPreview();event.preventDefault();event.stopPropagation();}};window.addEventListener('blur',blur);window.addEventListener('keydown',escape);return()=>{window.removeEventListener('blur',blur);window.removeEventListener('keydown',escape);};},[previewOwner,graphicalSelection]);
  const previewPoint=event=>{const root=previewElement.current,node=root?.ownerDocument?.elementFromPoint?.(event.clientX,event.clientY)?.closest?.('[data-preview-index]');return node&&root.contains(node)?Number(node.dataset.previewIndex):null;};
  const startPreview=event=>{if(event.button!==0||event.ctrlKey||event.metaKey||!previewCurrent())return;const node=event.target.closest?.('[data-preview-index]');if(!node||!event.currentTarget.contains(node))return;const coordinate=Number(node.dataset.previewIndex),ticket=graphicalSelection.begin({coordinate,clientX:event.clientX,clientY:event.clientY,shiftKey:event.shiftKey,additive:event.altKey,surface:{owner:previewOwner,current:expected=>expected===previewOwner&&previewCurrent()}});if(!ticket)return;previewClick.current=false;previewDrag.current={owner:previewOwner,ticket,coordinate,pointerId:event.pointerId,element:event.currentTarget};event.currentTarget.setPointerCapture(event.pointerId);event.preventDefault();};
  const movePreview=event=>{const drag=previewDrag.current;if(!drag||drag.owner!==previewOwner||drag.pointerId!==event.pointerId)return;const coordinate=previewPoint(event);if(coordinate!==null){drag.coordinate=coordinate;graphicalSelection.move(drag.ticket,{coordinate,clientX:event.clientX,clientY:event.clientY});}previewEdge.update(event,drag.ticket);};
  const finishPreview=event=>{const drag=previewDrag.current;if(!drag||drag.pointerId!==event.pointerId)return;const coordinate=previewPoint(event)??drag.coordinate;const result=graphicalSelection.finish(drag.ticket,{coordinate,clientX:event.clientX,clientY:event.clientY});previewClick.current=result?.handled||result?.status!=='click';previewDrag.current=null;previewEdge.stop();if(drag.element.hasPointerCapture?.(drag.pointerId))drag.element.releasePointerCapture(drag.pointerId);};

  const coordinateErrorId=useId(),[coordinateErrors,setCoordinateErrors]=useState(null);
  const coordinateFeedbackOwner=useMemo(()=>({}),[coordinateDraft?.sourceOwner,coordinateDraft?.start,coordinateDraft?.end,range.start,range.end]);
  const eventOwner=useMemo(()=>({}),[reviewScope?.owner,mutationDisabled,shownPanel,replacementDNA,strand,range.start,range.end,review.ready]),committedEvent=useRef(null);
  useInsertionEffect(()=>{committedEvent.current=eventOwner;return()=>{if(committedEvent.current===eventOwner)committedEvent.current=null;};},[eventOwner]);
  const disposePending=()=>{const pending=pendingCoordinates.current;pending?.dispose?.();pendingCoordinates.current=null;};
  useLayoutEffect(()=>()=>disposePending(),[]);
  useLayoutEffect(()=>{composing.current.clear();},[coordinateDraft?.targetOwner,coordinateDraft?.sourceOwner]);
  const consume=()=>{
    const pending=pendingCoordinates.current;if(!pending||!coordinateDraft)return;
    if(pending.interrupted||mutationDisabled||!review.ready||coordinateDraft.reviewRequest!==pending.ticket){disposePending();return;}
    if(coordinateDraft.consumeReview(pending.ticket,mode=>review.request(mode,pending.invoker)))disposePending();
  };
  useLayoutEffect(()=>{consume();});
  const coordinatesCurrent=()=>{try{return !!coordinateDraft&&committedEvent.current===eventOwner&&coordinateDraft.reviewScope.isCurrent(coordinateDraft.reviewScope.owner)===true&&committedEvent.current===eventOwner;}catch{return false;}};
  const clearCoordinateFeedback=()=>{setCoordinateErrors(null);setCoordinateNotice(null);};
  const convention=coordinateDraft?.convention==='human'?'human':'internal',human=convention==='human';
  const parsedTarget=coordinateDraft?coordinateDraftRange({...coordinateDraft,length:sequence.length,convention}):null;
  const target=parsedTarget?.status==='ready'?parsedTarget.range:range;
  const insertion=coordinateDraft?coordinateDraftRange({...coordinateDraft,length:sequence.length,convention,mode:'insert'}):null;
  const validateCoordinates=(mode='range')=>{
    const errors={},check=(field,label)=>{const value=coordinateDraftValue(coordinateDraft[field],sequence.length,{convention,field,mode});if(value.status==='incomplete')errors[field]=`Enter a complete ${label} coordinate.`;else if(value.status==='invalid')errors[field]=`${label} must be a whole number from ${human?1:0} to ${sequence.length+(human&&field==='start'&&mode==='insert'?1:0)}.`;return value;};
    const first=check('start','start'),last=mode==='insert'?null:check('end','end');
    const parsed=coordinateDraftRange({start:coordinateDraft.start,end:coordinateDraft.end,length:sequence.length,mode,convention});
    if(parsed.status==='invalid'&&first.status==='ready'&&last?.status==='ready')errors.end='End must be at or after Start.';
    if(parsed.status!=='ready'){if(coordinatesCurrent())setCoordinateErrors({owner:coordinateFeedbackOwner,...errors});return false;}
    return true;
  };
  const commitCoordinates=()=>{
    const accepted=coordinateDraft.commit();
    if(accepted)clearCoordinateFeedback();
    else if(coordinatesCurrent()&&validateCoordinates()){setCoordinateErrors(null);setCoordinateNotice({owner:reviewScope?.owner,text:'Coordinates were not committed. Review the current target and try again.'});}
  };
  const request=(mode,invoker)=>{
    if(!coordinateDraft)return review.request(mode,invoker);
    if(committedEvent.current!==eventOwner||mutationDisabled||composing.current.size||!review.ready)return;
    disposePending();
    const pending={ticket:null,invoker,interrupted:false,dispose:null},doc=invoker?.ownerDocument;
    const interrupt=event=>{if(pending.interrupted||event.target===invoker)return;pending.interrupted=true;coordinateDraft.retireReview();};
    if(doc?.addEventListener){doc.addEventListener('focusin',interrupt,true);pending.dispose=()=>doc.removeEventListener('focusin',interrupt,true);}
    pendingCoordinates.current=pending;
    pending.ticket=coordinateDraft.requestReview(mode);
    if(!pending.ticket){disposePending();if(coordinatesCurrent()&&validateCoordinates(mode))setCoordinateNotice({owner:reviewScope?.owner,text:'Coordinates were not committed. Review the current target and try again.'});return;}
    clearCoordinateFeedback();
    // The parent publishes the ticket with its committed target scope. The
    // current event still holds the preceding render's props, even for no-op ranges.
  };
  const coordinateProps=field=>coordinateDraft?{
    type:'text',inputMode:'numeric',value:coordinateDraft[field],
    'aria-invalid':coordinateErrors?.owner===coordinateFeedbackOwner&&!!coordinateErrors[field]||undefined,
    'aria-describedby':coordinateErrors?.owner===coordinateFeedbackOwner&&coordinateErrors[field]?coordinateErrorId+'-'+field:undefined,
    onChange:event=>{if(event.currentTarget&&event.target!==event.currentTarget)return;if(review.fieldsReady&&coordinateDraft.change(field,event.target.value))clearCoordinateFeedback();},
    onCompositionStart:()=>{if(review.fieldsReady&&coordinateDraft.retireReview()){composing.current.add(field);disposePending();}},
    onCompositionEnd:()=>{if(review.fieldsReady&&coordinateDraft.retireReview())composing.current.delete(field);},
    onBlur:event=>{if(event.currentTarget&&event.target!==event.currentTarget)return;if(review.fieldsReady&&!composing.current.size&&!event.nativeEvent?.isComposing)commitCoordinates();},
    onKeyDown:event=>{if(!review.fieldsReady||event.target!==event.currentTarget||event.nativeEvent?.isComposing||event.isComposing||composing.current.size||event.altKey||event.ctrlKey||event.metaKey)return;if(event.key==='Enter'){event.preventDefault();commitCoordinates();}else if(event.key==='Escape'){event.preventDefault();if(coordinateDraft.revert(field))clearCoordinateFeedback();}},
  }:{};
  return (
                  <section ref={review.editorRootRef} className="editor-panel">
                    <WindowResize label="sequence editor" minWidth={320} anchoredBottom resetKey={layout}/>
                    <div className="panel-header">
                      <div>
                        <span className="eyebrow">
                          {shownPanel === "edit"
                            ? "EDIT THE GENOME"
                            : "YOUR WORKING SEQUENCE"}
                        </span>
                        <h2>
                          {shownPanel === "edit"
                            ? "Sequence editor"
                            : "Sequence & annotations"}
                        </h2>
                      </div>
                      <button aria-label="Close advanced editor" onClick={()=>review.close(onClose)}><X size={14} /></button>
                      <button
                        aria-label="Export displayed sequence FASTA"
                        title="Export the recorded sequence displayed in this editor, not an unsaved draft."
                        disabled={!sequence.length}
                        onClick={onExport}
                      >
                        <Download size={14} />
                        FASTA
                      </button>
                    </div>
                    <EditFeedback descriptor={editFeedback} onDismiss={onDismissEditFeedback}/>
                    <p className="sequence-preview-hint">Drag readable bases to preview a range; release selects without annotating. Shift-click extends the stable anchor. Alt/Option-drag adds a separate interval.</p>
                    <p className="sequence-preview-hint">Preview bases {sequence.length?previewStart+1:0}–{Math.min(sequence.length,previewStart+160)} of {sequence.length}. Drag at the top or bottom edge to continue.</p>
                    <button disabled={previewStart===0} onClick={()=>setPreviewPage({owner:previewOwner,start:Math.max(0,previewStart-160)})}>Previous bases</button>
                    <button disabled={previewStart+160>=sequence.length} onClick={()=>setPreviewPage({owner:previewOwner,start:previewStart+160})}>Next bases</button>
                    <div className="sequence-preview" ref={previewElement} onPointerDown={startPreview} onPointerMove={movePreview} onPointerUp={finishPreview} onPointerCancel={cancelPreview} onLostPointerCapture={cancelPreview}>
                      {sequence
                        .slice(
                          previewStart,
                          Math.min(sequence.length, previewStart + 160),
                        )
                        .split("")
                        .map((b, i) => {
                          const index = previewStart + i;
                          return (
                            <button
                              data-preview-index={index}
                              title={"Position " + (start + index + 1)}
                              key={index}
                              style={{ color: BASE_COLORS[b] }}
                              className={
                                (graphicalPreview.active?graphicalPreview.intervals.some(interval=>index>=interval.start&&index<interval.end):index >= range.start && index < range.end)
                                  ? "selected"
                                  : ""
                              }
                              onClick={event=>{if(secondaryPointerActivation(event))return;if(previewClick.current){previewClick.current=false;event.preventDefault();return;}if(!graphicalSelection||previewCurrent())onSelectRange({start:index,end:index+1});}}
                            >
                              {b}
                            </button>
                          );
                        })}
                      {!sequence && (
                        <p>
                          Open a UCSC region or create your own sequence to
                          start editing.
                        </p>
                      )}
                    </div>
                    <div className="editor-grid">
                      <div>
                        {coordinateDraft&&<section aria-label="Coordinate convention">
                          {onCoordinateConventionChange&&<label>Coordinate display
                            <select aria-label="Coordinate display" value={convention} disabled={!review.fieldsReady||coordinateDraft.dirty} onChange={event=>{if(!coordinatesCurrent()||coordinateDraft.dirty||composing.current.size||!['human','internal'].includes(event.target.value))return;disposePending();onCoordinateConventionChange(event.target.value);coordinateDraft.retireReview();}}>
                              <option value="human">First / last base (one-based inclusive)</option>
                              <option value="internal">Expert: local offsets (zero-based, end exclusive)</option>
                            </select>
                          </label>}
                          {coordinateDraft.dirty&&onCoordinateConventionChange&&<p>Commit or restore coordinate drafts before changing the display convention.</p>}
                          <p>{target.start===target.end?coordinateInsertionLabel(target.start,sequence.length):`Working bases ${target.start+1} to ${target.end} · ${target.end-target.start} bases · ${strand} strand.`}</p>
                          <details><summary>Machine coordinates</summary><p>Working sequence offsets [{target.start}, {target.end}); zero-based, end exclusive. Source/export coordinate schemas are unchanged.</p></details>
                        </section>}
                        <div className="range-fields">
                          <label>
                            {human?'First base (working, one-based)':'Start (local, 0-based)'}
                            <input
                              aria-label="Edit start"
                              type="number"
                              min="0"
                              max={sequence.length}
                              readOnly={!review.fieldsReady}
                              value={range.start}
                              onChange={event=>review.change('start',event,onStartChange)}
                              {...coordinateProps('start')}
                            />
                          </label>
                          <label>
                            {human?'Last base (inclusive)':'End (exclusive)'}
                            <input
                              aria-label="Edit end"
                              type="number"
                              min="0"
                              max={sequence.length}
                              readOnly={!review.fieldsReady}
                              value={range.end}
                              onChange={event=>review.change('end',event,onEndChange)}
                              {...coordinateProps('end')}
                            />
                          </label>
                        </div>
                        {coordinateDraft&&<div role={coordinateErrors?.owner===coordinateFeedbackOwner&&(coordinateErrors.start||coordinateErrors.end)?'status':undefined} tabIndex={coordinateErrors?.owner===coordinateFeedbackOwner&&(coordinateErrors.start||coordinateErrors.end)?0:undefined} style={{height:'2.8em',overflowY:'auto'}}>
                          {coordinateErrors?.owner===coordinateFeedbackOwner&&<><span id={coordinateErrorId+'-start'}>{coordinateErrors.start}</span>{coordinateErrors.start&&coordinateErrors.end&&' '}<span id={coordinateErrorId+'-end'}>{coordinateErrors.end}</span></>}
                        </div>}
                        <label className="field-label">
                          Replacement / inserted sequence
                        </label>
                        <textarea
                          aria-label="Replacement DNA"
                          className="dna-input"
                          readOnly={!review.fieldsReady}
                          placeholder="ACGT… (empty replacement deletes selection)"
                          value={replacementDNA}
                          onChange={event=>review.change('replacement',event,onReplacementChange)}
                        />
                        <div className="inline-actions">
                          <button
                            className="primary"
                            onClick={event=>request("replace",event?.currentTarget)}
                            disabled={mutationDisabled||!review.ready}
                          >
                            <Save size={14} />
                            Replace
                          </button>
                          <button
                            onClick={event=>request("insert",event?.currentTarget)}
                            disabled={mutationDisabled||!review.ready}
                          >
                            <Plus size={14} />
                            Insert
                          </button>
                          <button
                            onClick={event=>request("delete",event?.currentTarget)}
                            disabled={mutationDisabled||!review.ready}
                          >
                            <Scissors size={14} />
                            Delete
                          </button>
                        </div>
                        {coordinateDraft&&<p aria-label="Insertion target">{insertion?.status==='ready'?coordinateInsertionLabel(insertion.range.start,sequence.length):'Enter a valid insertion position.'}{human&&' Insert uses the position before First base; use sequence length + 1 to insert after the last base.'}</p>}
                        {review.unavailable&&<p>{mutationUnavailableReason||review.unavailable}</p>}
                        {coordinateNotice&&coordinateNotice.owner===reviewScope?.owner&&<p role="status">{coordinateNotice.text}</p>}
                        {review.review?<AdvancedEditComparison comparisonRef={review.comparisonRef} headingRef={review.headingRef} review={review.review} onConfirm={review.confirm} onCancel={review.cancel} readPreview={review.readPreview} message={review.message}/>:review.message&&<p role="status">{review.message}</p>}
                        <small>
                          Edits apply to the open sequence and are saved with
                          your identity and timestamp.
                        </small>
                      </div>
                      <div className="annotation-form">
                        <label className="field-label">
                          Annotate selected range
                        </label>
                        <input
                          aria-label="Annotation label"
                          placeholder="e.g. Promoter candidate"
                          value={annotationLabel}
                          onChange={onAnnotationChange}
                        />
                        <div className="inline-actions">
                          <input
                            aria-label="Annotation color"
                            type="color"
                            value={color}
                            onChange={onColorChange}
                          />
                          <button
                            onClick={onAnnotate}
                            disabled={!annotationLabel || mutationDisabled}
                          >
                            <Tag size={14} />
                            Add annotation
                          </button>
                        </div>
                        <div className="annotation-list">
                          {annotations.map((a) => (
                            <div key={a.id}>
                              <span
                                className="layer-color"
                                style={{ background: a.color }}
                              />
                              <button
                                onClick={()=>onSelectRange({start:a.start,end:a.end})}
                              >
                                {a.label}{" "}
                                <small>
                                  {a.start}–{a.end}
                                </small>
                              </button>
                              <button
                                title="Remove annotation"
                                disabled={mutationDisabled}
                                onClick={()=>onRemoveAnnotation(a.id)}
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ))}
                          {!annotations.length && (
                            <p>
                              Your annotations appear in both the 2D and 3D
                              views.
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </section>
  );
}
