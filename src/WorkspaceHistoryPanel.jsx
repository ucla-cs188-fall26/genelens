import React,{useMemo,useState,useRef,useInsertionEffect,useLayoutEffect} from 'react';
import {canonicalHistoryEdit} from '../shared/canonical-history-edit.js';
import {Pause,Play,Square,X,ChevronRight} from 'lucide-react';
import WindowResize from './PersistedWindowResize.jsx';
import NamedVersionControls from './NamedVersionControls.jsx';

export default function WorkspaceHistoryPanel({open=true,scrollRef,layout,headRevision,historyIndex,playing,speed,readOnly,diffFrom,diff,historyTargetIsDraft,historyInitial,events,bookmarkName,bookmarks,onBookmarkNameChange,onSaveBookmark,onSelectBookmark,onReturnLive,onClose,onPlay,onStop,onRestore,onSelectEvent,onSpeedChange,onRevisionChange,onDiffFromChange}) {
  const [inspection,setInspection]=useState(null);
  const historyOwner=useMemo(()=>({}),[historyInitial]),committed=useRef(null),comparisonRef=useRef(null),headingRef=useRef(null),focused=useRef(null);
  useInsertionEffect(()=>{const value={owner:historyOwner,initial:historyInitial,open,token:inspection?.token};committed.current=value;return()=>{if(committed.current===value)committed.current=null;};});
  const current=()=>committed.current?.owner===historyOwner&&committed.current.initial===historyInitial&&committed.current.open;
  const visible=node=>{const panel=headingRef.current?.closest('.history-panel');if(!node?.isConnected||!panel?.contains(node)||node.closest?.('[hidden],[inert]')||!node.getClientRects?.().length)return false;const style=node.ownerDocument?.defaultView?.getComputedStyle(node);return !style||style.visibility!=='hidden'&&style.display!=='none';};
  useLayoutEffect(()=>{if(!inspection||inspection.owner!==historyOwner||inspection.initial!==historyInitial||!current()||focused.current===inspection.token||!visible(comparisonRef.current))return;focused.current=inspection.token;comparisonRef.current.focus({preventScroll:true});},[inspection?.token,historyOwner,open]);
  const inspect=(id,event)=>{if(current())setInspection({owner:historyOwner,initial:historyInitial,id,strand:'+',token:{},invoker:event?.currentTarget??null});};
  const closeInspection=()=>{if(!current()||!inspection||committed.current.token!==inspection.token)return;setInspection(null);const target=visible(inspection.invoker)?inspection.invoker:visible(headingRef.current)?headingRef.current:null;target?.focus({preventScroll:true});};
  const comparison=useMemo(()=>open&&inspection&&inspection.owner===historyOwner&&inspection.initial===historyInitial?canonicalHistoryEdit({initial:historyInitial,events,eventId:inspection.id,strand:inspection.strand}):null,[open,inspection,historyOwner,historyInitial,events]);
  const target=interval=>interval.start===interval.end?`Working boundary ${interval.start} (before position ${interval.start+1})`:`Working bases ${interval.start+1}–${interval.end}`;
  return (
                  <section className="history-panel" hidden={!open} ref={scrollRef} data-ordinary-surface="history">
                    <WindowResize label="version history" minWidth={320} anchoredBottom resetKey={layout}/>
                    <div className="panel-header">
                      <div>
                        <span className="eyebrow">EVERY CHANGE, CAPTURED</span>
                        <h2 ref={headingRef} tabIndex={-1}>Version history & replay</h2>
                      </div>
                      <button
                        onClick={onReturnLive}
                      >
                        Return to live
                      </button>
                      <button aria-label="Close history panel" onClick={onClose}><X size={14} /></button>
                    </div>
                    <div className="replay-controls">
                      <NamedVersionControls name={bookmarkName} readOnly={readOnly} bookmarks={bookmarks} onNameChange={onBookmarkNameChange} onSave={onSaveBookmark} onSelectRevision={onSelectBookmark}/>
                      <button
                        className="primary"
                        onClick={onPlay}
                      >
                        {playing ? <Pause size={15} /> : <Play size={15} />}{" "}
                        {playing ? "Pause" : "Play replay"}
                      </button>
                      <button
                        aria-label="Stop replay"
                        onClick={onStop}
                      >
                        <Square size={14} />
                      </button>
                      <select
                        aria-label="Replay speed"
                        value={speed}
                        onChange={onSpeedChange}
                      >
                        <option value="1">1× real time</option>
                        <option value="5">5×</option>
                        <option value="20">20×</option>
                        <option value="100">100×</option>
                      </select>
                      <span>
                        Revision {historyIndex ?? headRevision} of{" "}
                        {headRevision}
                      </span>
                    </div>
                    <input
                      className="timeline-slider"
                      aria-label="History revision"
                      type="range"
                      min="0"
                      max={headRevision}
                      value={historyIndex ?? headRevision}
                      onChange={onRevisionChange}
                    />
                    <div className="diff-toolbar">
                      <h3>Sequence changes</h3>
                      <label>
                        Compare against revision{" "}
                        <input
                          aria-label="Diff base revision"
                          type="number"
                          min="0"
                          max={headRevision}
                          value={diffFrom}
                          onChange={onDiffFromChange}
                        />
                      </label>
                      <button
                        disabled={historyIndex === null || readOnly}
                        onClick={onRestore}
                      >
                        Restore this version
                      </button>
                    </div>
                    <p role="status">{historyIndex!==null?`Comparing historical revision ${historyIndex}`:historyTargetIsDraft?'Comparing intended local draft (not yet acknowledged)':`Comparing acknowledged working sequence at revision ${headRevision}`} against revision {Number.isSafeInteger(diffFrom)&&diffFrom>=0?Math.min(diffFrom,headRevision):'unavailable'}. This preview does not change saved history.</p>
                    <div className="diff-view">
                      {!Array.isArray(diff) ? <span role="status">Sequence comparison unavailable. Choose valid revisions with available sequence history.</span> : diff.length ? (
                        diff.map((p, i) => (
                          <span
                            key={i}
                            className={
                              p.added
                                ? "diff-added"
                                : p.removed
                                  ? "diff-removed"
                                  : ""
                            }
                          >
                            {p.value}
                          </span>
                        ))
                      ) : (
                        <span>No sequence changes.</span>
                      )}
                    </div>
                    {comparison&&<section ref={comparisonRef} tabIndex={-1} aria-label="Recorded DNA edit comparison">
                      <h3>Exact recorded event</h3>
                      <button type="button" onClick={closeInspection}>Close recorded edit comparison</button>
                      {comparison.status==='ready'?<>
                        <p>Recorded event {comparison.operationId} · revision {comparison.revision??'unavailable'} · {comparison.counts.removed} removed / {comparison.counts.inserted} inserted. This is canonical history, not an unsaved local preview or a new save receipt.</p>
                        <p>Coordinate domain: working construct (project). Genome: {comparison.source.genome??'unavailable'} · Chromosome: {comparison.source.chrom??'unavailable'} · Source: {comparison.source.source??'unavailable'} · Source version: {comparison.source.sourceVersion??'unavailable'}.</p>
                        <label>Comparison display strand <select aria-label="Historical comparison display strand" value={inspection.strand} onChange={event=>setInspection(value=>value===inspection?{...value,strand:event.target.value}:value)}><option value="+">+ strand</option><option value="-">− strand</option></select></label>
                        <p>Originally recorded strand: {comparison.recordedStrand??'unavailable'}. {comparison.inverseEvidence==='verified-recorded-inverse'?'Recorded inverse matches the exact prefix.':'Inverse reconstructed from the exact history prefix; no recorded inverse was supplied.'}</p>
                        {['before','after'].map(side=><div key={side}><strong>{side==='before'?'Before':'After'} · {target(comparison[side].workingInterval)}</strong><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:180,overflow:'auto'}}>{comparison[side].left}[{comparison[side].changed||'∅'}]{comparison[side].right}</pre></div>)}
                        <small>Brackets mark the exact changed bases; ∅ is empty. Surrounding context is limited to 16 bases per side. Inspection changes no DNA, selection, camera or saved history.</small>
                      </>:<p role="status">{comparison.reason}</p>}
                    </section>}
                    <div className="history-events">
                      {events
                        .slice()
                        .reverse()
                        .map((e) => (<React.Fragment key={e.id}>
                          <button
                            className={
                              historyIndex === e.revision ? "active" : ""
                            }
                            key={e.id}
                            onClick={()=>onSelectEvent(e.revision)}
                          >
                            <span
                              className="event-dot"
                              style={{ background: e.color }}
                            />
                            <span>
                              <strong>{e.userName}</strong>{" "}
                              {{
                                load: "opened a sequence",
                                edit: "edited DNA",
                                annotation: "added an annotation",
                                removeAnnotation: "removed an annotation",
                                overlay: "changed a layer",
                                view: "changed the view",
                                analysis: "ran an analysis",
                                restore: "restored a version",
                                rename: "renamed the workspace",
                                track: "added a UCSC track",
                                selection: "selected a range",
                              }[e.type] || e.type}
                              <small>
                                {new Date(e.time).toLocaleString()} · revision{" "}
                                {e.revision}
                                {e.type === "edit" &&
                                  ` · ${e.payload.end - e.payload.start} bases replaced by ${e.payload.sequence.length}`}
                              </small>
                            </span>
                            <ChevronRight size={14} />
                          </button>
                          {e.type==='edit'&&<button type="button" aria-label={`Inspect recorded DNA edit ${e.id}`} disabled={!historyInitial} onClick={event=>inspect(e.id,event)}>Inspect exact edit · revision {e.revision??'unavailable'}</button>}
                          </React.Fragment>
                        ))}
                    </div>
                  </section>
  );
}
