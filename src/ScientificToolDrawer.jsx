import React, {lazy,Suspense,useMemo} from 'react';
import {X} from 'lucide-react';
import WindowResize from './PersistedWindowResize.jsx';
import {ScientificDestinationProvider} from './scientific-destination-context.js';

const OptimizationPanel=lazy(()=>import('./OptimizationPanel.jsx')),
  TrainingPanel=lazy(()=>import('./TrainingPanel.jsx')),
  ResearchPanel=lazy(()=>import('./ResearchPanel.jsx')),
  AlphaFoldPanel=lazy(()=>import('./AlphaFoldPanel.jsx'));

export default function ScientificToolDrawer({open,scrollRef,toolsWidth,shownPanel,onClose,keyedPanelIdentity,replaySnapshot,mutationsAllowed,readOnly,panelWorkspace,panelState,workspaceId,workspaceRevision,replayRevision,historyToken,selection,importedSourceTracks,transcript,onError,onCreateSequence,onRecord,onInspectRun,onPublishSimulation,onInputIntent,onFocus,onApplyProposal,onCreateProposal,onAnnotate,onShowGuides,annotationUserId,readAnnotationContext,readAnnotationEvidence,onOpenAnnotationRecovery,destinationRequest=null,recordedInspections,readRecordedWorkspace,requireOwnedInspection=false}) {
  const destinationOwner=useMemo(()=>({}),[keyedPanelIdentity,annotationUserId,workspaceId,replayRevision,historyToken?.eventCount,historyToken?.headEventId]);
  return <ScientificDestinationProvider request={destinationRequest} open={open} panel={shownPanel} owner={destinationOwner}><div className="tool-drawer" hidden={!open} ref={scrollRef} data-ordinary-surface="tool">
    <WindowResize label="tool panel" minWidth={320} maxWidth={1000} anchoredRight persistedWidth={toolsWidth}/>
    <div className="tool-drawer-header"><button className="tool-drawer-close" aria-label="Close tool panel" onClick={onClose}><X size={18} /> Close tool panel</button></div>
    <div className="tool-drawer-content" data-ordinary-scroll-owner>
    {shownPanel === 'alphafold' ? (
      <Suspense fallback={<div className="loading-panel">Loading Protein tools…</div>}>
        <AlphaFoldPanel key={keyedPanelIdentity} replaySnapshot={replaySnapshot} mutationsAllowed={mutationsAllowed}
          proteinContext={transcript} structureEnabled work={panelWorkspace} readOnly={readOnly} onError={onError} onCreate={onCreateSequence}/>
      </Suspense>
    ) : shownPanel === 'research' ? (
      <Suspense fallback={<div className="loading-panel">Loading research prototypes…</div>}>
        <ResearchPanel recordedInspection={recordedInspections===undefined?undefined:recordedInspections?.research??null} readRecordedWorkspace={readRecordedWorkspace} requireOwnedInspection={requireOwnedInspection} actorId={annotationUserId} mutationsAllowed={mutationsAllowed} replayRevision={replayRevision} workspaceId={workspaceId} state={panelState}
          onRecord={onRecord} onError={onError} readOnly={readOnly} onInspectRun={onInspectRun} onPublishSimulation={onPublishSimulation} onInputIntent={onInputIntent} onFocus={onFocus}/>
      </Suspense>
    ) : shownPanel === 'training' ? (
      <Suspense fallback={<div className="loading-panel">Loading Models…</div>}>
        <TrainingPanel userId={annotationUserId} mutationsAllowed={mutationsAllowed} key={keyedPanelIdentity} replaySnapshot={replaySnapshot}
          work={panelWorkspace} readOnly={readOnly} onError={onError} onCreate={onCreateSequence}/>
      </Suspense>
    ) : shownPanel === 'analysis' ? (
      <Suspense fallback={<div className="loading-panel">Loading optimization studio…</div>}>
        <OptimizationPanel recordedInspection={recordedInspections===undefined?undefined:recordedInspections?.optimization??null} readRecordedWorkspace={readRecordedWorkspace} requireOwnedInspection={requireOwnedInspection} mutationsAllowed={mutationsAllowed} replayRevision={replayRevision} workspaceRevision={workspaceRevision}
          historyToken={historyToken} state={panelState} workspaceId={workspaceId} selection={selection} readOnly={readOnly}
          importedSourceTracks={importedSourceTracks} transcript={transcript} onApplyProposal={onApplyProposal} onCreateProposal={onCreateProposal} onInputIntent={onInputIntent}
          onInspectRun={onInspectRun} onFocus={onFocus} onRecord={onRecord} onAnnotate={onAnnotate} onError={onError} onShowGuides={onShowGuides}
          annotationUserId={annotationUserId} readAnnotationContext={readAnnotationContext} readAnnotationEvidence={readAnnotationEvidence} onOpenAnnotationRecovery={onOpenAnnotationRecovery}/>
      </Suspense>
    ) : null}
    </div>
  </div></ScientificDestinationProvider>;
}
