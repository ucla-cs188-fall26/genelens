import React from 'react';
import {Scissors,X} from 'lucide-react';
import {reverseComplement} from '../shared/model.js';
import InlineSequenceEditor from './InlineSequenceEditor.jsx';
import SequenceTracks from './SequenceTracks.jsx';
import AnchoredSequenceLens from './AnchoredSequenceLens.jsx';

export function WorkspaceSequenceLens({state,range,workspaceId,userId,readSubmissionEvidence,submissionVersion,onOpenRecovery,acknowledgedEvents,acknowledgedRevision,historyIndex,readOnlyProject,syncPaused,canSyncDraft,color,bulkEditPreview,activeStrand,focusToken,onBulkPreviewChange,onEditorDraft,onEditorRange,onEdit,onAnnotate,onUndo,onRedo,onError,onReverseStrand,lensAnchors,lensAnchorScope,sceneElement,onClose}){
  return (<AnchoredSequenceLens store={lensAnchors} scope={lensAnchorScope} sceneRef={sceneElement}>
                      <header><strong>Sequence lens · {activeStrand} strand</strong><button onClick={onReverseStrand}>Reverse complement</button><button aria-label="Close sequence lens" disabled={!!bulkEditPreview} title={bulkEditPreview?'Apply or explicitly cancel the retained edit preview before closing.':undefined} onClick={onClose}>×</button></header>
                      <InlineSequenceEditor key={`${workspaceId}-lens-${activeStrand}`} state={state} range={range} readOnly={historyIndex !== null || readOnlyProject || state.browsingReference}
                        userId={userId} isLive={historyIndex===null} readSubmissionEvidence={readSubmissionEvidence} submissionVersion={submissionVersion} onOpenRecovery={onOpenRecovery}
                        syncPaused={syncPaused} canSync={canSyncDraft} annotationColor={color} bulkPreview={bulkEditPreview} onBulkPreviewChange={onBulkPreviewChange}
                        onDraft={onEditorDraft}
                        strand={activeStrand} focusToken={focusToken} recoveryKey={workspaceId} compact
                        acknowledgedEvents={acknowledgedEvents} acknowledgedRevision={acknowledgedRevision} onRange={onEditorRange} onEdit={onEdit} onAnnotate={onAnnotate} onUndo={onUndo} onRedo={onRedo} onError={onError}/>
                    </AnchoredSequenceLens>);
}

export function WorkspaceSequenceDock({state,range,workspaceId,userId,readSubmissionEvidence,submissionVersion,onOpenRecovery,interactionMode,acknowledgedEvents,acknowledgedRevision,historyIndex,readOnlyProject,syncPaused,canSyncDraft,color,bulkEditPreview,activeStrand,focusToken,onBulkPreviewChange,onEditorDraft,onEditorRange,onEdit,onAnnotate,onUndo,onRedo,onError,onReverseStrand,dockOpen,editorDockOpen,tracksVisible,graphicsLost,shownView,advancedEditing,stream,canOpenStream,navigationPending,sceneLevel,browsingOutsideProject,hasWorkingSequence,visibleReference,trackData,peers,onDockHeightChange,onToggleAdvanced,onCloseEditor,onHideTracks,onOpenStream,onFrameOpenedDNA,onSelectFeature,onHover,onRange,onZoom}){
  return (<div className="studio-bottom-dock" hidden={!dockOpen} style={{ height: `${shownView.dockHeight || 28}%`, maxHeight: "50%" }}>
                    <div className="dock-header"><span><Scissors size={13} /> {editorDockOpen?(browsingOutsideProject?"REFERENCE BROWSER":"SEQUENCE EDITOR"):"2D TRACKS"}</span>
                      <label>Height <input aria-label="Conventional browser height" type="range" min="20" max="50" value={shownView.dockHeight || 28} onChange={onDockHeightChange}/></label>
                      <button hidden={!editorDockOpen} onClick={onReverseStrand}>{activeStrand} strand</button>
                      <button hidden={!editorDockOpen} aria-pressed={advancedEditing} onClick={onToggleAdvanced}>Advanced range editor</button>
                      <button hidden={!editorDockOpen} aria-label="Close sequence dock" onClick={onCloseEditor}><X size={14} /></button>
                      <button hidden={!tracksVisible} disabled={graphicsLost} onClick={onHideTracks}>Hide 2D tracks</button>
                    </div>
                  {stream&&<div className="stream-note">Reference browsing · your working construct is preserved. <button disabled={!canOpenStream||navigationPending} onClick={onOpenStream}>Open this region for editing</button></div>}
                  <div className="sequence-editor-surface" hidden={!editorDockOpen}>
                  {sceneLevel === "sequence" && browsingOutsideProject && <section className="dock-reference-preview" aria-label="Visible reference preview">
                    <div role="status">Reference browsing only. Open this region as a new construct before editing its DNA. {hasWorkingSequence&&<button onClick={onFrameOpenedDNA}>Return to opened DNA</button>}</div>
                    {visibleReference?<><label htmlFor="visible-reference-dna">{state.genome} {state.chrom}:{(visibleReference.start+1).toLocaleString()}–{visibleReference.end.toLocaleString()} · {activeStrand} strand · Read-only{visibleReference.excerpt?' · 200 bp excerpt centered on view':''}</label>
                      <textarea id="visible-reference-dna" aria-label="Visible reference DNA" readOnly rows={2} value={activeStrand==='-'?reverseComplement(visibleReference.sequence):visibleReference.sequence}/></>:<small>Waiting for reference sequence at the current locus.</small>}
                  </section>}
                  {sceneLevel === "sequence" && !browsingOutsideProject && <InlineSequenceEditor key={`${workspaceId}-dock-${activeStrand}`}
                    userId={userId} isLive={historyIndex===null} readSubmissionEvidence={readSubmissionEvidence} submissionVersion={submissionVersion} onOpenRecovery={onOpenRecovery}
                    syncPaused={syncPaused} canSync={canSyncDraft}
                    annotationColor={color}
                    bulkPreview={bulkEditPreview} onBulkPreviewChange={onBulkPreviewChange} showBulkPreview={false}
                    onDraft={onEditorDraft}
                    state={state} range={range} readOnly={historyIndex !== null || readOnlyProject || state.selection?.kind === "interval-set"}
                    viewport={shownView}
                    strand={activeStrand} focusToken={focusToken} recoveryKey={workspaceId} onUndo={onUndo} onRedo={onRedo}
                    acknowledgedEvents={acknowledgedEvents} acknowledgedRevision={acknowledgedRevision} onRange={onEditorRange} onEdit={onEdit}
                    onAnnotate={onAnnotate} onError={onError} />}
                  </div>
                  {tracksVisible && <SequenceTracks
                    workspaceId={workspaceId} state={state} view={shownView} data={trackData} onSelect={onSelectFeature} userId={userId} historyIndex={historyIndex} readOnly={historyIndex!==null||readOnlyProject||state.browsingReference} interactionMode={interactionMode} strand={activeStrand}
                    onHover={onHover} onRange={onRange} onZoom={onZoom} selectedRange={range} peers={peers} />}
                  </div>);
}
