import React from 'react';
import ReferenceStreamPreview from './ReferenceStreamPreview.jsx';
import SliderPrecisionControl from './SliderPrecisionControl.jsx';
import {Scissors,X} from 'lucide-react';
import {reverseComplement} from '../shared/model.js';
import InlineSequenceEditor from './InlineSequenceEditor.jsx';
import SequenceTracks from './SequenceTracks.jsx';
import AnchoredSequenceLens from './AnchoredSequenceLens.jsx';

export function WorkspaceSequenceLens({state,range,workspaceId,userId,readSubmissionEvidence,submissionVersion,onOpenRecovery,acknowledgedEvents,acknowledgedRevision,historyIndex,readOnlyProject,syncPaused,canSyncDraft,color,bulkEditPreview,activeStrand,focusToken,sceneTypingRequest,annotationFocusRequest,annotationInputRef,onBulkPreviewChange,onEditorDraft,onEditorRange,onEdit,onAnnotate,onUndo,onRedo,registerUndoTargetProvider,undoStatus,onError,onReverseStrand,lensAnchors,lensAnchorScope,sceneElement,onClose,editFeedback,onEditFeedback,onDismissEditFeedback,readEditEvidence}){
  return (<AnchoredSequenceLens store={lensAnchors} scope={lensAnchorScope} sceneRef={sceneElement}>
                      <header><strong>Sequence lens · {activeStrand} strand</strong><button onClick={onReverseStrand}>Reverse complement</button><button aria-label="Close sequence lens" disabled={!!bulkEditPreview} title={bulkEditPreview?'Apply or explicitly cancel the retained edit preview before closing.':undefined} onClick={onClose}>×</button></header>
                      <InlineSequenceEditor key={`${workspaceId}-lens-${activeStrand}`} state={state} range={range} readOnly={historyIndex !== null || readOnlyProject || state.browsingReference}
                        userId={userId} isLive={historyIndex===null} readSubmissionEvidence={readSubmissionEvidence} submissionVersion={submissionVersion} onOpenRecovery={onOpenRecovery}
                        syncPaused={syncPaused} canSync={canSyncDraft} annotationColor={color} bulkPreview={bulkEditPreview} onBulkPreviewChange={onBulkPreviewChange}
                        onDraft={onEditorDraft} registerUndoTargetProvider={registerUndoTargetProvider} undoStatus={undoStatus}
                        editFeedback={editFeedback} onEditFeedback={onEditFeedback} onDismissEditFeedback={onDismissEditFeedback} readEditEvidence={readEditEvidence}
                        strand={activeStrand} focusToken={focusToken} sceneTypingRequest={sceneTypingRequest} annotationFocusRequest={annotationFocusRequest} annotationInputRef={annotationInputRef} recoveryKey={workspaceId} compact
                        acknowledgedEvents={acknowledgedEvents} acknowledgedRevision={acknowledgedRevision} onRange={onEditorRange} onEdit={onEdit} onAnnotate={onAnnotate} onUndo={onUndo} onRedo={onRedo} onError={onError}/>
                    </AnchoredSequenceLens>);
}

export function WorkspaceSequenceDock({state,range,editorStrand,editorState=state,editorRange=range,editorViewport,editorReadOnly,editorReadOnlyDescription,workspaceId,userId,readSubmissionEvidence,submissionVersion,onOpenRecovery,interactionMode,acknowledgedEvents,acknowledgedRevision,historyIndex,readOnlyProject,syncPaused,canSyncDraft,color,bulkEditPreview,activeStrand,focusToken,sceneTypingRequest,annotationFocusRequest,annotationInputRef,onBulkPreviewChange,onEditorDraft,onEditorRange,onEdit,onAnnotate,onUndo,onRedo,registerUndoTargetProvider,undoStatus,onError,onReverseStrand,dockOpen,editorDockOpen,tracksVisible,graphicsLost,shownView,advancedEditing,stream,canOpenStream,navigationPending,sceneLevel,browsingOutsideProject,hasWorkingSequence,visibleReference,referencePreviewControl,referenceStreamPresent,trackData,peers,onDockHeightChange,navigationOwner,isNavigationCurrent,onToggleAdvanced,onCloseEditor,onHideTracks,onOpenStream,onFrameOpenedDNA,onSelectFeature,onHover,onRange,graphicalSelection,onZoom,onNavigateView,editFeedback,onEditFeedback,onDismissEditFeedback,readEditEvidence,intendedEdit}){
  return (<div className="studio-bottom-dock" hidden={!dockOpen} style={{ height: `${shownView.dockHeight || 28}%`, maxHeight: "50%" }}>
                    <div className="dock-header"><span><Scissors size={13} /> {editorDockOpen?(browsingOutsideProject?"REFERENCE BROWSER":"SEQUENCE EDITOR"):"2D TRACKS"}</span>
                      <label>Height <input aria-label="Conventional browser height" type="range" min="20" max="50" value={shownView.dockHeight || 28} onChange={onDockHeightChange}/><output aria-label="Current conventional browser height">{shownView.dockHeight || 28}%</output></label><SliderPrecisionControl value={shownView.dockHeight || 28} min={20} max={50} label="Conventional browser height percent" units="percent" owner={navigationOwner} isCurrent={isNavigationCurrent} onChange={onDockHeightChange}/>
                      <button hidden={!editorDockOpen} disabled={!!(browsingOutsideProject||state.browsingReference)} onClick={onReverseStrand}>{editorStrand??activeStrand} strand</button>
                      <button hidden={!editorDockOpen} aria-pressed={advancedEditing} onClick={onToggleAdvanced}>Advanced range editor</button>
                      <button hidden={!editorDockOpen} aria-label="Close sequence dock" onClick={onCloseEditor}><X size={14} /></button>
                      <button hidden={!tracksVisible} disabled={graphicsLost} onClick={onHideTracks}>Hide 2D tracks</button>
                    </div>
                  {(referenceStreamPresent??!!stream)&&<div className="stream-note">Reference browsing · your working construct is preserved. <button disabled={!canOpenStream||navigationPending} onClick={onOpenStream}>Open this region for editing</button></div>}
                  <div className="sequence-editor-surface" hidden={!editorDockOpen}>
                    <div className="dock-working-source" role="status">
                      <strong>{historyIndex!==null?'Historical working construct':'Working construct editor'} · {editorState.genome} {editorState.chrom} · {editorStrand??activeStrand} display strand · {editorState.sequence.length?`${(editorState.start+1).toLocaleString()}–${(editorState.start+editorState.sequence.length).toLocaleString()}`:`empty DNA at origin ${editorState.start.toLocaleString()}`}</strong>
                      {sceneLevel!=='sequence'&&<small>Broad scene · bounded text window of the opened working construct, not chromosome-wide or genome-wide DNA.</small>}
                      {(browsingOutsideProject||state.browsingReference)&&<small>Browsing {state.genome} {state.chrom}; the editor retains its original working DNA and preparation. Return to opened DNA before editing. {hasWorkingSequence&&<button onClick={onFrameOpenedDNA}>Return to opened DNA</button>}</small>}
                      {state.browsingReference&&!editorRange&&<small>The previous working target is unavailable. Return to opened DNA and choose a valid target; no reference offsets are used for editing.</small>}
                    </div>
                  {(browsingOutsideProject||state.browsingReference) && <section className="dock-reference-preview" aria-label="Visible reference preview">
                    <div role="status">Reference browsing only. Open this region as a new construct before editing its DNA.</div>
                    {referencePreviewControl!==undefined?<ReferenceStreamPreview control={referencePreviewControl} unavailable={sceneLevel==='sequence'?'Reference sequence is loading or unavailable at this locus.':'Zoom to sequence detail for a bounded read-only reference excerpt; broad view does not fetch chromosome-wide DNA.'}/>:visibleReference?<><label htmlFor="visible-reference-dna">{state.genome} {state.chrom}:{(visibleReference.start+1).toLocaleString()}–{visibleReference.end.toLocaleString()} · {activeStrand} strand · Read-only{visibleReference.excerpt?' · 200 bp excerpt centered on view':''}</label>
                      <textarea id="visible-reference-dna" aria-label="Visible reference DNA" readOnly rows={2} value={activeStrand==='-'?reverseComplement(visibleReference.sequence):visibleReference.sequence}/></>:<small>{sceneLevel==='sequence'?'Reference sequence is loading or unavailable at this locus.':'Zoom to sequence detail for a bounded read-only reference excerpt; broad view does not fetch chromosome-wide DNA.'}</small>}
                  </section>}
                  <InlineSequenceEditor key={`${workspaceId}-dock-${editorStrand??activeStrand}`}
                    userId={userId} isLive={historyIndex===null} readSubmissionEvidence={readSubmissionEvidence} submissionVersion={submissionVersion} onOpenRecovery={onOpenRecovery}
                    syncPaused={syncPaused} canSync={canSyncDraft}
                    annotationColor={color}
                    bulkPreview={bulkEditPreview} onBulkPreviewChange={onBulkPreviewChange} showBulkPreview={false}
                    onDraft={onEditorDraft} registerUndoTargetProvider={registerUndoTargetProvider} undoStatus={undoStatus}
                    editFeedback={editFeedback} onEditFeedback={onEditFeedback} onDismissEditFeedback={onDismissEditFeedback} readEditEvidence={readEditEvidence}
                    state={editorState} range={editorRange} readOnly={editorReadOnly??(historyIndex !== null || readOnlyProject || browsingOutsideProject || state.browsingReference || editorState.selection?.kind === "interval-set")} readOnlyDescription={editorReadOnlyDescription}
                    viewport={editorViewport===undefined?(sceneLevel==="sequence"&&!browsingOutsideProject&&!state.browsingReference?shownView:null):editorViewport}
                    strand={editorStrand??activeStrand} focusToken={focusToken} focusEnabled={!!(dockOpen&&editorDockOpen)} sceneTypingRequest={dockOpen&&editorDockOpen?sceneTypingRequest:null} annotationFocusRequest={annotationFocusRequest} annotationInputRef={annotationInputRef} recoveryKey={workspaceId} onUndo={onUndo} onRedo={onRedo}
                    acknowledgedEvents={acknowledgedEvents} acknowledgedRevision={acknowledgedRevision} onRange={onEditorRange} onEdit={onEdit}
                    onAnnotate={onAnnotate} onError={onError} />
                  </div>
                  {tracksVisible && <SequenceTracks
                    intendedEdit={intendedEdit}
                    workspaceId={workspaceId} state={state} view={shownView} data={trackData} onSelect={onSelectFeature} userId={userId} historyIndex={historyIndex} readOnly={historyIndex!==null||readOnlyProject||state.browsingReference} interactionMode={interactionMode} strand={activeStrand}
                    onHover={onHover} onRange={onRange} graphicalSelection={graphicalSelection} onZoom={onZoom} onNavigateView={onNavigateView} selectedRange={range} peers={peers} />}
                  </div>);
}
