import React,{useMemo,useState,useRef,useInsertionEffect,useLayoutEffect} from 'react';
import {canonicalHistoryEdit} from '../shared/canonical-history-edit.js';
import {historyEventSummaries,recordedHistoryActor,recordedHistoryTime} from '../shared/history-action-presentation.js';
import {Pause,Play,Square,X,ChevronRight} from 'lucide-react';
import WindowResize from './PersistedWindowResize.jsx';
import NamedVersionControls from './NamedVersionControls.jsx';
import SliderPrecisionControl from './SliderPrecisionControl.jsx';
import {useOwnedNumericDraft} from './use-owned-numeric-draft.js';
import {useHistoryFilters} from './use-history-filters.js';
import {historyActionFilters} from '../shared/history-filter-presentation.js';
import {useSettingsDestination,SettingsControl} from './settings-destination-context.js';

// Describe the existing comparison only; do not replay or rebuild sequence here.
function sequenceDifferenceTotals(parts){
  if(!Array.isArray(parts))return null;
  let added=0,removed=0;
  for(const part of parts){if(!part||typeof part.value!=='string'||part.added&&part.removed)return null;if(part.added)added+=part.value.length;else if(part.removed)removed+=part.value.length;if(!Number.isSafeInteger(added)||!Number.isSafeInteger(removed))return null;}
  return {added,removed};
}

export default function WorkspaceHistoryPanel({open=true,scrollRef,layout,headRevision,historyIndex,playing,speed,readOnly,diffFrom,diff,historyTargetIsDraft,historyInitial,events,bookmarkName,bookmarks,onBookmarkNameChange,onSaveBookmark,onSelectBookmark,onReturnLive,onClose,onPlay,onStop,onRestore,onSelectEvent,onSpeedChange,onRevisionChange,navigationOwner,isNavigationCurrent,onDiffFromChange,filterOwner,filterOpening,isCurrentFilterOwner}) {
  const [inspection,setInspection]=useState(null);
  const diffTotals=useMemo(()=>open?sequenceDifferenceTotals(diff):null,[open,diff]);
  const historyOwner=useMemo(()=>({}),[historyInitial]),committed=useRef(null),comparisonRef=useRef(null),headingRef=useRef(null),focused=useRef(null);
  useInsertionEffect(()=>{const value={owner:historyOwner,initial:historyInitial,open,token:inspection?.token};committed.current=value;return()=>{if(committed.current===value)committed.current=null;};});
  const current=()=>committed.current?.owner===historyOwner&&committed.current.initial===historyInitial&&committed.current.open;
  const diffCurrent=()=>current()&&(!isNavigationCurrent||isNavigationCurrent());
  const revisionFocus=useRef(null);
  const captureRevisionFocus=event=>{
    const input=event.currentTarget;
    if(event.isTrusted&&current()&&input?.ownerDocument?.activeElement===input)revisionFocus.current={owner:historyOwner,input};
  };
  useLayoutEffect(()=>{
    const request=revisionFocus.current;revisionFocus.current=null;
    if(!request||request.owner!==historyOwner||open)return;
    const document=request.input.ownerDocument,active=document?.activeElement;
    if(active!==request.input&&active!==document?.body)return;
    const target=headingRef.current?.closest('.app')?.querySelector('.replay-controls input[aria-label="History revision"]');
    if(!target?.isConnected||target.disabled||target.closest('[hidden],[inert]')||!target.getClientRects().length)return;
    const style=document.defaultView?.getComputedStyle(target);
    if(style?.visibility==='hidden'||style?.display==='none')return;
    target.focus({preventScroll:true});
  });

  const diffDraft=useOwnedNumericDraft({value:diffFrom,owner:navigationOwner??historyOwner,context:historyOwner,min:0,max:headRevision,integer:true,label:'Diff base revision',operation:'History comparison',commitValidOnChange:true,onCommit:value=>{if(diffCurrent())onDiffFromChange?.({target:{value:String(value)}});}});
  const visible=node=>{const panel=headingRef.current?.closest('.history-panel');if(!node?.isConnected||!panel?.contains(node)||node.closest?.('[hidden],[inert]')||!node.getClientRects?.().length)return false;const style=node.ownerDocument?.defaultView?.getComputedStyle(node);return !style||style.visibility!=='hidden'&&style.display!=='none';};
  useLayoutEffect(()=>{if(!inspection||inspection.owner!==historyOwner||inspection.initial!==historyInitial||!current()||focused.current===inspection.token||!visible(comparisonRef.current))return;focused.current=inspection.token;comparisonRef.current.focus({preventScroll:true});},[inspection?.token,historyOwner,open]);
  const inspect=(id,event)=>{if(current())setInspection({owner:historyOwner,initial:historyInitial,id,strand:'+',token:{},invoker:event?.currentTarget??null});};
  const closeInspection=()=>{if(!current()||!inspection||committed.current.token!==inspection.token)return;setInspection(null);const target=visible(inspection.invoker)?inspection.invoker:visible(headingRef.current)?headingRef.current:null;target?.focus({preventScroll:true});};
  const comparison=useMemo(()=>open&&inspection&&inspection.owner===historyOwner&&inspection.initial===historyInitial?canonicalHistoryEdit({initial:historyInitial,events,eventId:inspection.id,strand:inspection.strand}):null,[open,inspection,historyOwner,historyInitial,events]);
  const summaries=useMemo(()=>open?historyEventSummaries({initial:historyInitial,events}):null,[open,historyInitial,events]);
  const filters=useHistoryFilters({owner:filterOwner,opening:filterOpening,readCurrent:isCurrentFilterOwner,legacyOwner:historyOwner,open,events}),destination=useSettingsDestination('settings.history',{ready:filters.ready});
  const selectedActor=filters.presentation.actors.find(actor=>actor.key===filters.choice.actor),missingActor=filters.choice.actor.startsWith('actor:')&&!selectedActor;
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
                      onInputCapture={captureRevisionFocus}
                      aria-label="History revision"
                      type="range"
                      min="0"
                      max={headRevision}
                      value={historyIndex ?? headRevision}
                      onChange={onRevisionChange}
                    />
                    <SliderPrecisionControl value={historyIndex ?? headRevision} min={0} max={headRevision} label="History revision precision" units="revision" owner={navigationOwner??historyOwner} isCurrent={()=>current()&&(!isNavigationCurrent||isNavigationCurrent())} onChange={onRevisionChange}/><div className="diff-toolbar">
                      <h3>Sequence changes</h3>
                      <label>
                        Compare against revision{" "}
                        <input
                          aria-label="Diff base revision"
                          type="text"
                          inputMode="numeric"
                          min="0"
                          max={headRevision}
                          value={diffDraft.raw}
                          aria-invalid={!diffDraft.valid||undefined}
                          aria-describedby="history-diff-numeric-help"
                          onChange={event=>{if(diffCurrent())diffDraft.onChange(event);}}
                          onKeyDown={event=>{if(diffCurrent())diffDraft.onKeyDown(event);}}
                        />
                      </label>
                      <small id="history-diff-numeric-help" aria-live="polite">{diffDraft.error||diffDraft.guidance||`0 to ${headRevision} revisions. Valid changes apply immediately; Escape restores incomplete text.`}</small>
                      <button
                        disabled={historyIndex === null || readOnly}
                        onClick={onRestore}
                      >
                        Restore this version
                      </button>
                    </div>
                    <p role="status">{historyIndex!==null?`Comparing historical revision ${historyIndex}`:historyTargetIsDraft?'Comparing intended local draft (not yet acknowledged)':`Comparing acknowledged working sequence at revision ${headRevision}`} against revision {Number.isSafeInteger(diffFrom)&&diffFrom>=0?Math.min(diffFrom,headRevision):'unavailable'}. This preview does not change saved history.</p>
                    {diffTotals&&<p role="status" aria-label="Sequence comparison totals">{diffTotals.added} {diffTotals.added===1?'base':'bases'} added; {diffTotals.removed} {diffTotals.removed===1?'base':'bases'} removed. {diffTotals.added===0&&diffTotals.removed===0&&<span>No sequence changes.</span>}</p>}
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
                      ) : null}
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
                    {open&&<section aria-label="Recorded change filters" className="history-filter-controls" ref={destination.headingRef} tabIndex={-1}>
                      <label>Action group <SettingsControl id="settings.history.action-filter" ready={filters.ready} unavailableReason={filters.reason||'History filters are unavailable.'}><select ref={destination.fieldRef} aria-label="Filter recorded actions" value={filters.choice.family} disabled={!!filters.reason} onChange={filters.changeFamily} style={{minWidth:0,maxWidth:'100%',minHeight:44}}>{historyActionFilters.map(row=><option key={row.id} value={row.id}>{row.label}</option>)}</select></SettingsControl></label>
                      <label>Recorded actor <SettingsControl id="settings.history.actor-filter" ready={filters.ready} unavailableReason={filters.reason||'History filters are unavailable.'}><select aria-label="Filter recorded actors" value={filters.choice.actor} disabled={!!filters.reason} onChange={filters.changeActor} style={{minWidth:0,maxWidth:'100%',minHeight:44}}><option value="all">All recorded actors</option><option value="unavailable">Actor identity unavailable</option>{filters.presentation.actors.map(actor=><option key={actor.key} value={actor.key}>{actor.label}</option>)}{missingActor&&<option value={filters.choice.actor}>Selected actor is not present in this recorded prefix</option>}</select></SettingsControl></label>
                      <SettingsControl id="settings.history.clear-filters" ready={filters.ready} unavailableReason={filters.reason||'History filters are unavailable.'}><button type="button" disabled={!!filters.reason} onClick={filters.clear}>Clear recorded filters</button></SettingsControl>
                      <p role="status" aria-label="Recorded history filter results">Showing {filters.visible.length} of {filters.presentation.rows.length} recorded events.{filters.visible.length===0?' No recorded events match these filters. Clear filters to see all recorded rows.':''}{filters.visible.some(row=>row.incomplete)?' Some action categories are unavailable; those events remain included in each action group.':''}</p>
                      {filters.choice.actor.startsWith('actor:')&&<details><summary>Recorded actor identity</summary><p>{selectedActor?.name||'Actor name unavailable'}</p><pre tabIndex={0} style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:160,overflow:'auto'}}>{filters.choice.actor.slice(6)}</pre></details>}
                      {Number.isSafeInteger(historyIndex)&&historyIndex>0&&!filters.visible.some(row=>row.event?.revision===historyIndex)&&<p>Selected historical revision {historyIndex} is outside these filters. Selection has not changed.</p>}
                    </section>}
                    <div className="history-events">
                      {filters.visible.map(({event:e,index}) => (<React.Fragment key={index}>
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
                              <strong>{recordedHistoryActor(e)}</strong>{" "}
                              {summaries?.[index]?.label??'Recorded workspace change'}
                              <small>
                                {recordedHistoryTime(e)} · revision{" "}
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
