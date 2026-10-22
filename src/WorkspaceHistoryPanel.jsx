import React from 'react';
import {Pause,Play,Square,X,ChevronRight} from 'lucide-react';
import WindowResize from './PersistedWindowResize.jsx';
import NamedVersionControls from './NamedVersionControls.jsx';

export default function WorkspaceHistoryPanel({open=true,scrollRef,layout,headRevision,historyIndex,playing,speed,readOnly,diffFrom,diff,historyTargetIsDraft,events,bookmarkName,bookmarks,onBookmarkNameChange,onSaveBookmark,onSelectBookmark,onReturnLive,onClose,onPlay,onStop,onRestore,onSelectEvent,onSpeedChange,onRevisionChange,onDiffFromChange}) {
  return (
                  <section className="history-panel" hidden={!open} ref={scrollRef} data-ordinary-surface="history">
                    <WindowResize label="version history" minWidth={320} anchoredBottom resetKey={layout}/>
                    <div className="panel-header">
                      <div>
                        <span className="eyebrow">EVERY CHANGE, CAPTURED</span>
                        <h2>Version history & replay</h2>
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
                    <div className="history-events">
                      {events
                        .slice()
                        .reverse()
                        .map((e) => (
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
                        ))}
                    </div>
                  </section>
  );
}
