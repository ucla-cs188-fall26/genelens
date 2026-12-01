import {createLocalWorkspaceCommandFactories} from "./workspace-local-command-factories.js";
import {useViewerHintPlacement} from './use-viewer-hint-placement.js';
import ImmersiveToggles,{useImmersiveGroups} from './ImmersiveToggles.jsx';
import {useOwnedAutomaticInputFamily} from './use-owned-automatic-input-family.js';
import {useOwnedAutomaticJasparAppPort} from './use-owned-automatic-jaspar-port.js';
import {secondaryPointerActivation,isAppleKeyboardPlatform,framingGestureLabel} from '../shared/platform-shortcuts.js';
import {useOwnedWorkingGeneStyles} from './use-owned-working-gene-styles.js';
import {resolveSceneLevel} from '../shared/scene-level.js';
import {useGenomicSelectionGesture} from './use-genomic-selection-gesture.js';
import {navigationWheelHint} from '../shared/navigation-wheel.js';
import {useNavigationPreferences,NavigationPreferencesContext,NavigationViewAdmissionContext} from './navigation-preferences.js';
import {useNavigationLayerRegistration} from './use-navigation-layer-registration.js';
import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useInsertionEffect,
  useRef,
  lazy,
  Suspense,
  useMemo,
  useCallback,
  useSyncExternalStore,
  startTransition,
} from "react";
import {useReducedMotion} from './use-reduced-motion.js';
import UndoTargetRecovery from './UndoTargetRecovery.js';
import {useChromosomeOverview} from './use-chromosome-overview.js';
import {useAtlasGenes} from './use-atlas-genes.js';
import {useAnnotationDensityReport} from './use-annotation-density-report.js';
import {useTranscriptContextReport} from './use-transcript-context-report.js';
import {useOwnedWorkspaceCanonical} from './use-owned-workspace-canonical.js';
import {transcriptPreparationWindow} from '../shared/transcript-window.js';
import {useOwnedTranscriptPresentation} from './use-owned-transcript-presentation.js';
import TranscriptContextFallback from './TranscriptContextFallback.jsx';
import {transcriptContextModels} from '../shared/transcript-context.js';
import {followInputTakesControl} from '../shared/follow-input-intent.js';
import {useModalSession} from './use-modal-session.js';
import {useWorkspaceRecovery} from './use-workspace-recovery.js';
import {useRetainedWorkspaceUndo} from './use-retained-workspace-undo.js';
import {useWorkspaceResume} from './use-workspace-resume.js';
import {createWorkspaceTransport} from './workspace-transport.js';
import {createWorkspaceListController} from './workspace-list-controller.js';
import {useWorkspaceSavedRead} from './use-workspace-saved-read.js';
import SavedWorkspaceReadStatus from './SavedWorkspaceReadStatus.jsx';
import {useReferenceViewport} from './use-reference-viewport.js';
import {useReferenceStreamPublication} from './use-reference-stream-publication.js';
import {useReferenceStreamPreviewControl} from './use-reference-stream-preview-control.js';
import {useReferenceSourceCatalog} from './use-reference-source-catalog.js';
import {useReferenceIntent} from './use-reference-intent.js';
import {useRuntimeResourceOwner} from './use-runtime-resource-owner.js';
import {createWorkspaceDependencyReadScope} from '../shared/workspace-dependency-read-scope.js';
import {useEvidenceDependencySourceOwner} from './use-evidence-dependency-source-owner.js';
import {useSelectedEvidenceDependency} from './use-selected-evidence-dependency.js';
import {useNavigationViewTiming} from './use-navigation-view-timing.js';
import {useSpeculationPressure} from './use-speculation-pressure.js';
import {useDocumentOpenReadLifetime} from './use-document-open-read-lifetime.js';
import {matchingChromosomeMetadata,ownsChromosomeDescriptor} from '../shared/chromosome-metadata.js';
import {useWorkspacePlayback} from './use-workspace-playback.js';
import {useViewportWheel} from './use-viewport-wheel.js';
import {useWorkspaceCommands} from './use-workspace-commands.js';
import {useProfileSettingsCatalog} from './use-profile-settings-catalog.js';
import {useOverlaySettingsCatalog} from './use-overlay-settings-catalog.js';
import {OVERLAY_SETTINGS_HANDLER,currentOverlayTarget} from '../shared/overlay-settings.js';
import {useWorkspaceEvidenceScaleSettings} from './use-workspace-evidence-scale-settings.js';
import {EVIDENCE_SCALE_SETTINGS_HANDLER,currentEvidenceScaleTarget} from '../shared/evidence-scale-settings.js';
import {ProfileSettingsCatalogContext} from './profile-settings-catalog-context.js';
import {PROFILE_SETTINGS_HANDLER,verifiedProfileTarget} from '../shared/profile-settings.js';
import {useWorkspaceViewerNavigation} from './use-workspace-viewer-navigation.js';
import {createWorkspaceMenuCommandHandlers,bindWorkspaceMenuCommands} from '../shared/workspace-menu-commands.js';
import {tools} from '../shared/examples.js';
import {researchProjects} from '../shared/research-examples.js';
import {historicalPanelScope} from '../shared/historical-tool-snapshot.js';
import {workspaceSettingsDestinations} from '../shared/workspace-settings-destinations.js';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
import {SettingsDestinationProvider} from './settings-destination-context.js';
import {genomeControlOwnsInput} from '../shared/genome-input-ownership.js';
import {useWorkspaceKeyboard} from './use-workspace-keyboard.js';
import {createWorkspaceAuthTransitions} from './workspace-auth-transitions.js';
import {createWorkspaceCreation} from './workspace-creation.js';
import {reloadDurableImport,reloadWorkspaceChoice,observeDurableImportRecovery} from './durable-import-reload.js';
import {exactToolAvailability} from '../shared/exact-tool-availability.js';
import {useWorkspaceBootstrap,useWorkspaceSocket} from './use-workspace-session-lifecycle.js';
import {useAcknowledgedEditorDraft,useEditorDraftAcceptance,useAutomaticDraftContext} from './workspace-editor-controller.js';
import {useEditFeedback} from './use-edit-feedback.js';
import {useAdvancedEditScope} from './use-advanced-edit-scope.js';
import {useAdvancedCoordinateDraft} from './use-advanced-coordinate-draft.js';
import {workspaceFieldStore} from './workspace-field-owner.js';
import {createConflictResolutionAttempts} from './conflict-resolution-attempts.js';
import {useConflictResolutionReferences} from './use-conflict-resolution-references.js';
import {prepareBroadHighlight} from '../shared/broad-highlight.js';
import {createAuthSessionController} from '../shared/auth-session-controller.js';
import {useCommitDiagnostic} from './use-commit-diagnostic.js';
import {beginPhaseRender,endPhaseRender,recordPhasePublication} from '../shared/phase-diagnostic.js';
import {createAutomaticPublisher,projectOverviewTracks,captureAutomaticEvidence} from '../shared/automatic-presentation.js';
import {createAutomaticProjectionReader} from '../shared/automatic-projection-reader.js';
import {selectedPrimerTracks} from '../shared/primer-pair-selection.js';
import RunSnapshotInspection from './RunSnapshotInspection.jsx';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {createActionStatus} from '../shared/action-status.js';
import {createPendingActionIdentities} from '../shared/pending-action-identities.js';
import GraphicsRecoveryNotice from './GraphicsRecoveryNotice.jsx';
import SceneBoundary from './SceneBoundary.jsx';
import WorkspaceStatusbar from './WorkspaceStatusbar.jsx';
import RecoveryOverviewProvider from './RecoveryOverviewProvider.jsx';
import WorkspaceStatusDialog from './WorkspaceStatusDialog.jsx';
import WorkspaceActivityDialog from './WorkspaceActivityDialog.jsx';
import {useWorkspaceActivityCancellation} from './use-workspace-activity-cancellation.js';
import {historyPosition} from '../shared/history-position.js';
import {
  Dna,
  BrainCircuit,
  LineChart,
  History,
  FlaskConical,
  BookOpen,
  Menu,
  Loader2,
  Scissors,
} from "lucide-react";
import { diffChars } from "diff";
import { visibleHistoryDiff, historyComparisonTarget } from '../shared/visible-history-diff.js';
import { api, download } from "./api.js";
import {
  initialState,
  replay,
  applyAction,
  BASE_COLORS,
} from "../shared/model.js";
import {WorkspaceSequenceLens,WorkspaceSequenceDock} from './WorkspaceSequenceSurfaces.jsx';
import {resolveWorkingTarget} from '../shared/working-target.js';
import {useWorkspaceField,useToolDraftStatus} from './use-workspace-field.js';
import { StudioContextMenu } from "./StudioChrome.jsx";
import {useWorkspaceContextMenu} from './use-workspace-context-menu.js';
import {resolveWorkspaceContextAction} from '../shared/workspace-command-registry.js';
import LayoutArrangementDialog from './LayoutArrangementDialog.jsx';
import CommandPaletteDialog from './CommandPaletteDialog.jsx';
import FeatureListDialog from './FeatureListDialog.jsx';
import TutorialWindow from './TutorialWindow.jsx';
import FirstVisitTutorialInvitation from './FirstVisitTutorialInvitation.jsx';
import {useTutorialInteractionBarriers} from './use-tutorial-interaction-barriers.js';
import {useOwnedTutorialWindow} from './use-owned-tutorial-window.js';
import WorkspaceModebar from './WorkspaceModebar.jsx';
import NavigationHintsDialog from './NavigationHintsDialog.jsx';
import {ShortSceneHud,SceneControlsDialog} from './WorkspaceSceneControls.jsx';
import {sceneChromosomeLayout} from '../shared/scene-chromosome-layout.js';
import {atlasCaption} from '../shared/atlas-caption.js';
import WorkspaceCollectionSidebar from './WorkspaceCollectionSidebar.jsx';
import WorkspaceHeaderNotices from './WorkspaceHeaderNotices.jsx';
import WorkspaceMenubar from './WorkspaceMenubar.jsx';
import WorkspaceMenuDialog from './WorkspaceMenuDialog.jsx';
import WorkspaceCommandButton from './WorkspaceCommandButton.jsx';
import GenomeSearch from './GenomeSearch.jsx';
import {workspaceLocationContext,syntheticBasesUnavailable} from '../shared/workspace-location-context.js';
import WorkspaceLayoutSwitch from './WorkspaceLayoutSwitch.jsx';
import WorkspaceHeaderActions from './WorkspaceHeaderActions.jsx';
import ScientificToolDrawer from './ScientificToolDrawer.jsx';
import {useRecordedInspectionPublishers} from './use-recorded-inspection-publishers.js';
import {useOwnedRecordedAppSelection} from './use-owned-recorded-app-renderer.js';
import {createOwnedPrivateAppInspection} from './create-owned-private-app-inspection.js';
import {createRecordedDisplayFrameReader} from './recorded-display-frame-reader.js';
import {useOwnedRecordedDisplayCache} from './use-owned-recorded-display-cache.js';
import {useRecordedAppDisplayReceiver,useRecordedDisplayConsumer,useRecordedLocationConsumer} from './use-recorded-app-display-receiver.js';
import {useClearableDirectState} from './use-clearable-direct-state.js';
import {createOwnedOriginalNavigationQueueHandler} from './owned-navigation-queue-frame.js';
import {createRecordedAppReceiverOwner} from './recorded-app-receiver-owner.js';
import {useWorkspaceSurfaces} from './use-workspace-surfaces.js';
import {keyboardTextOwnsEvent} from '../shared/keyboard-ownership.js';
import {workspacePanelSurface} from '../shared/workspace-command-surfaces.js';
import HistoricalPlaybackControls from './HistoricalPlaybackControls.jsx';
import WorkspaceHistoryPanel from './WorkspaceHistoryPanel.jsx';
import AdvancedRangeEditor from './AdvancedRangeEditor.jsx';
import {NewWorkspaceDialog,RenameWorkspaceDialog} from './WorkspaceCreationDialogs.jsx';
import {useWorkspaceRename} from './use-workspace-rename.js';
import {useWorkspaceExportCenter} from './use-workspace-export-center.js';
import WorkspaceExportDialog from './WorkspaceExportDialog.jsx';
import {captureWorkspaceExportSnapshot,prepareWorkspaceArchiveBundle} from './workspace-export-artifacts.js';
import AccountDialog from './AccountDialog.jsx';
import WorkspaceImportDialog from './WorkspaceImportDialog.jsx';
import AnnotationManagerDialog from './AnnotationManagerDialog.jsx';
import {createSelectionFocusCommand} from './workspace-selection-focus.js';
import {createSceneTypingHandoff,sceneTypingTarget,sceneOwnsTypingEvent} from './scene-typing-handoff.js';
import {referenceEditIntent,referenceEditNotice} from '../shared/reference-edit-intent.js';
import VersionRestoreDialog from './VersionRestoreDialog.jsx';
import RecoveryConflictDialog from './RecoveryConflictDialog.jsx';
import WorkspaceViewportToolbar from './WorkspaceViewportToolbar.jsx';
import ChromosomeMetadataDialog from './ChromosomeMetadataDialog.jsx';
import {chromosomeMetadataMessage} from '../shared/chromosome-metadata-message.js';
import {referencePickerAvailability} from '../shared/reference-picker-availability.js';
import WorkspaceViewFooter from './WorkspaceViewFooter.jsx';
import './tutorial.css';
import {preparedAnnotationScope} from '../shared/prepared-annotation.js';
import {markAnnotationInspection,resolveAnnotationInspection} from '../shared/annotation-inspection.js';
import {savedAnnotationCard} from './saved-annotation-card.js';
import {resolveFeatureContext} from '../shared/feature-context.js';
import {customGeneOverview} from '../shared/custom-gene-overview.js';
import {useOwnedCustomGeneOverview,matchesNativeWorkingOverviewState} from './use-owned-custom-gene-overview.js';
import {useSceneSignalObservationSource} from './use-scene-signal-observation-source.js';
import WorkspaceInspector from './WorkspaceInspector.jsx';
import {createSavedRegionCopyOriginal} from './saved-region-copy-original.js';
import {useSavedRegionScope} from './use-saved-region-scope.js';
import {useOriginalRecordsScope} from './use-original-records-scope.js';
import {useReferenceScientificScope} from './use-reference-scientific-scope.js';
import WindowResize, {WindowArrangementContext} from './PersistedWindowResize.jsx';
import NumericSketchTools from './NumericSketchTools.jsx';
import {locusSketchAnnotationPayload} from '../shared/sketch-annotation-payload.js';
import {createPreparedAnnotationSubmitter} from './prepared-annotation-submit.js';
import {motifAnnotationSourceKey} from '../shared/motif-annotation-preparation.js';
import ViewportInkList from './ViewportInkList.jsx';
import {useViewportInkScope} from './use-viewport-ink-scope.js';
import {viewportInkRestoreAvailability} from '../shared/viewport-ink-restore.js';
import {viewportInkAnchor} from '../shared/viewport-ink-inspection.js';
import {workspaceHasMember} from '../shared/workspace-membership.js';
import AnnotationOverlay from "./AnnotationOverlay.jsx";
import SceneTooltip from "./SceneTooltip.jsx";
import GenomeContext from "./GenomeContext.jsx";
import {ExactTools} from './ExactTools.jsx';
import {AnchoredNoteEditor} from './AnchoredNoteEditor.jsx';
import { parseImport } from "../shared/import-format.js";
import { projectExportState, projectFastaExport } from '../shared/project-fasta.js';
import {hasPendingWorkingDraft,sceneAnalyses} from '../shared/scene-analysis-state.js';
import {serializeProjectArchive} from "../shared/archive-download.js";
import { referenceExcerpt } from "../shared/sequence-navigation.js";
import {exportAnnotationBed} from '../shared/annotation-export.js';
import {exportVariantVcf} from '../shared/variant-export.js';
import * as recoveryJournal from "./recovery-journal.js";
import {syncPauseState,setSyncPaused,subscribeSyncPause,isSyncPaused} from './sync-pause.js';
import { useLayoutPreferences } from './use-layout-preferences.js';
import { dockVisibility } from '../shared/layout-preferences.js';
import './v4.css';
import './v5.css';
import './model-clarity.css';
import './request-chat.css';
import './generated-dna.css';
import { browsingState } from '../shared/browsing.js';
import SourceCatalogDialog from './SourceCatalogDialog.jsx';
import WorkspaceShareDialog from './WorkspaceShareDialog.jsx';
import { useEvidenceTracks } from './useEvidenceTracks.js';
import {useSequenceGC} from './use-sequence-gc.js';
import { useWorkspaceJobLifecycle } from './use-workspace-jobs.js';
import AutomaticAnalysis from './AutomaticAnalysis.jsx';
import { locationPreview,locationPreviewIssue } from '../shared/location-preview.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {useLensAnchor} from './use-lens-anchor.js';
const GenomeScene = lazy(() => import("./GenomeScene.jsx"));
const formatSpan = (n) =>
  n >= 1e9
    ? (n / 1e9).toFixed(2) + " Gb"
    : n >= 1e6
      ? (n / 1e6).toFixed(2) + " Mb"
      : n >= 1000
        ? (n / 1000).toFixed(1) + " kb"
        : Math.round(n) + " bp";
const decode = (s) =>
  String(s || "")
    .replace(/&#x2F;/g, "/")
    .replace(/&amp;/g, "&");
export default function App() {
  const phaseRender=beginPhaseRender(globalThis.window,'App');
  useCommitDiagnostic('App');
  const systemReducedMotion = useReducedMotion();
  const documentSubmissionRef=useRef(null),[documentSubmission,setDocumentSubmission]=useState(null);
  const authController=useRef(null),authIdentity=useRef({phase:'pending',userId:null,modalWorkspaceId:null}),authFlight=useRef(null);
  if(!authController.current)authController.current=createAuthSessionController(api);
  const [authPhase,setAuthPhase]=useState('pending'),[authSessionError,setAuthSessionError]=useState(''),[authDocumentError,setAuthDocumentError]=useState('');
  const [user, setUser] = useState(null),
    [work, setWork] = useState(null),
    [navigationPreview,setNavigationPreview,navigationQueueCell,navigationStateQueue,dispatchNavigationState] = useClearableDirectState(null),
    [localBrowse,setLocalBrowse,localBrowseQueueCell,localBrowseStateQueue,dispatchLocalBrowseState] = useClearableDirectState(null),
    [automationOpen, setAutomationOpenRaw] = useState(false),
    [shellMenuQuery,setShellMenuQuery]=useState(''),[evidenceControlsOpen,setEvidenceControlsOpenRaw]=useState(false),
    [automaticResult, setAutomaticResult] = useState(null),
    [primerPairSelection,setPrimerPairSelection]=useState(null),
    [activeAnalysis, setActiveAnalysis] = useState(null),
    [runSnapshotInspection,setRunSnapshotInspection]=useState(null),
    [localDraft, setLocalDraft] = useState(null),
    [keepDraftDock, setKeepDraftDock] = useState(false),
    [following, setFollowing] = useState(null),
    [workspaces, setWorkspaces] = useState([]),
    [organisms, setOrganisms] = useState([]),
    [rawChromosomes, setChromosomes] = useState([]),
    [chromosomeAssembly, setChromosomeAssembly] = useState(null),
    [chromosomeMetadataStatus,setChromosomeMetadataStatus]=useState(null),
    [chromosomeMetadataRetry,setChromosomeMetadataRetry]=useState(0),
    [view, setView] = useState(initialState().view),
    [legacyStream, setLegacyStream] = useState(null),
    [panel, rawSetPanel] = useState("explore"),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [unresolvedResume, setUnresolvedResume] = useState(null),
    [busy, setBusy] = useState("Opening workspace"),
    [search, setSearch] = useState(""),
    [searchComposing, setSearchComposing] = useState(false),
    [matches, setMatches] = useState([]),
    [searching, setSearching] = useState(false),
    [searchOutcome,setSearchOutcome]=useState(null),
    [suggestionIndex, setSuggestionIndex] = useState(-1),
    [selected, rawSetSelected] = useState(null),
    [hover, setHover] = useState(null),
    [peers, setPeers] = useState([]),
    [online, setOnline] = useState(false),
    [modal, setModal, captureModalSession, isCurrentModalSession, invalidateModalOwner] = useModalSession(user?.id,work?.id??authIdentity.current.modalWorkspaceId),
    [range, rawSetRange] = useState({ start: 0, end: 1 }),
    [editSequence, rawSetEditSequence] = useState(""),
    [annotation, setAnnotation] = useState(""),
    [color, rawSetColor] = useState("#66dfb1"),
    [newSequence, setNewSequence] = useState(""),
    [newName, setNewName] = useState("My sequence"),
    [invite, setInvite] = useState(""),
    [inviteRole, setInviteRole] = useState("editor"),
    [inviteEffectiveRole, setInviteEffectiveRole] = useState(null),
    [inviteStatus, setInviteStatus] = useState('idle'),
    inviteFlight = useRef(null),
    [authMode, setAuthMode] = useState("register"),
    [auth, setAuth] = useState({ name: "", email: "", password: "" }),
    [historyIndex, rawSetHistoryIndex] = useState(null),
    [playing, setPlaying] = useState(false),
    [replayView, setReplayView] = useState(null),
    [speed, setSpeed] = useState(1),
    [diffFrom, setDiffFrom] = useState(0),
    [loadingTiles, setLoadingTiles] = useState(false),
    [interactionMode, rawSetInteractionMode] = useState("orbit"),
    [highlightPlacement,setHighlightPlacement] = useState("drag"),
    [advancedEditing, rawSetAdvancedEditing] = useState(false),
    [contextMenu, rawSetContextMenu] = useState(null),
    [lensOpen, setLensOpen] = useState(false),
    [focusToken, setFocusToken] = useState(0),
    [selectionDeletion, setSelectionDeletion] = useState(null),
    [selectionWindowHidden, setSelectionWindowHidden] = useState(false),
    [pinPreview, setPinPreview] = useState(null),
    [numericPinBoundary, rawSetNumericPinBoundary] = useState(null),
    [noteEditor, setNoteEditor] = useState(null),
    [graphicsLost, setGraphicsLost] = useState(false),
    [bookmarkName, setBookmarkName] = useState(""),
    [restorePreview, setRestorePreview] = useState(null),
    [sketchShape, setSketchShape] = useState("pen"),
    [hintOpen, setHintOpen] = useState(() => !localStorage.getItem("biolens:hints-dismissed"));
  const referencePublication=useReferenceStreamPublication({actorId:user?.id});
  const stream=referencePublication.source?referencePublication.stream:legacyStream;
  const setStream=useCallback(value=>{if(value===null)referencePublication.publish(null);setLegacyStream(value);},[referencePublication.publish]);
  const contextMenuController=useRef(null);
  const selectionDeletionIntent=useRef(null),selectionDeletionTimer=useRef(null);
  const advancedScopeControls=useRef(null);
  const conflictHistoryIntent=useRef({});
  const [conflictAttempts]=useState(createConflictResolutionAttempts);
  const [setPanel]=useState(()=>value=>{if(value!=='edit')advancedScopeControls.current?.retire();rawSetPanel(value);});
  const [setHistoryIndex]=useState(()=>value=>{conflictHistoryIntent.current={};advancedScopeControls.current?.retire();rawSetHistoryIndex(value);});
  const [setContextMenu]=useState(()=>value=>{contextMenuController.current?.retire();rawSetContextMenu(value);});
  const annotationFormIntent=useRef(0);
  const changeAnnotation=event=>{annotationFormIntent.current++;setAnnotation(event.target.value);};
  const setColor=value=>{annotationFormIntent.current++;rawSetColor(value);};
  const bookmarkNameIntent=useRef(0);
  const changeBookmarkName=event=>{bookmarkNameIntent.current++;setBookmarkName(event.target.value);};
  const [selectionIntent]=useState(()=>{
    const intent=createSelectionIntent();
    return {...intent,setRange:intent.wrap(rawSetRange),setSelected:intent.wrapWithReceipt(value=>rawSetSelected(value)),setEditSequence:intent.wrapForm(rawSetEditSequence),setInteractionMode:intent.wrap(rawSetInteractionMode),setNumericPinBoundary:intent.wrap(rawSetNumericPinBoundary)};
  });
  const {setRange,setSelected,setEditSequence,setInteractionMode,setNumericPinBoundary}=selectionIntent;
  useEffect(()=>{if(selected?.kind==='Selection')setSelectionWindowHidden(false);},[selected]);
  const statusIdentity=useRef(null);
  const highlightStatusPortal=useRef(null);
  const automaticPublicationContext=useRef(null);
  // Ready result rendering is interruptible; source invalidation stays urgent.
  // Matched priority comparisons improved frame budgets, not typing latency.
  const [automaticPublisher]=useState(()=>createAutomaticPublisher({setPresentation:setAutomaticResult,transition:startTransition,readContext:()=>automaticPublicationContext.current}));
  useLayoutEffect(()=>{if(globalThis.window?.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled===true)recordPhasePublication(globalThis.window,{stage:'commit',publisher:automaticPublisher,result:automaticResult});},[automaticPublisher,automaticResult]);
  statusIdentity.current={workspaceId:work?.id,userId:authIdentity.current.phase==='verified'?authIdentity.current.userId:null};
  const syncIdentity=useMemo(()=>work?.id&&user?.id?{workspaceId:work.id,userId:user.id}:null,[work?.id,user?.id]);
  const readSyncPause=useMemo(()=>()=>syncPauseState(syncIdentity),[syncIdentity]);
  const syncPause=useSyncExternalStore(subscribeSyncPause,readSyncPause,readSyncPause);
  const canSyncDraft=useMemo(()=>()=>!!syncIdentity&&!isSyncPaused(syncIdentity),[syncIdentity]);
  const recoveryRetry=useRef(null);
  const [recoveryRetryStatus,setRecoveryRetryStatus]=useState(null);
  const [actionStatus] = useState(()=>createActionStatus(()=>statusIdentity.current));
  const setRecoveryCount=actionStatus.setRecovery, setPendingActions=actionStatus.setPending;
  const contextGesture = useRef(null);
  const immersiveGroups=useImmersiveGroups();
  const {layout,presentation,requestLayout:changeLayout,setPresentation,setPresentationForLayout,runLocalPresentation,resetArrangement,readLocalPresentationIdentity,pending:pendingLayout,storageError:layoutError,legacyMigration,importLegacyArrangement,keepWorkspaceArrangement} = useLayoutPreferences(user,work?.state.view,work?.id,()=>statusIdentity.current?.userId===user?.id&&workRef.current?.id===work?.id&&authIdentity.current.phase==='verified'&&authIdentity.current.userId===user?.id);
  const navigationPreferences=useNavigationPreferences(user?.id);
  const layoutDraftSession=authIdentity.current,layoutDraftActor=user?.id,layoutDraftWorkspace=work?.id,layoutDraftOpening=captureModalSession();
  const layoutDraftOwner=useMemo(()=>({}),[layoutDraftSession,layoutDraftActor,layoutDraftWorkspace,layout]);
  function isCurrentLayoutDraft(expected,opening){
    const current=()=>expected===layoutDraftOwner&&layoutDraftActor!==undefined&&layoutDraftActor!==null&&authIdentity.current===layoutDraftSession&&layoutDraftSession.phase==='verified'&&layoutDraftSession.userId===layoutDraftActor&&statusIdentity.current?.userId===layoutDraftActor&&workRef.current?.id===layoutDraftWorkspace&&isCurrentModalSession(opening);
    const admits=value=>value?.actorKey===`biolens:layout:${layoutDraftActor}`&&value.workspaceId===layoutDraftWorkspace&&value.layout===layout&&value.pending===false;
    try{if(!current())return false;const before=readLocalPresentationIdentity();if(!admits(before)||!current())return false;const after=readLocalPresentationIdentity();return admits(after)&&current();}catch{return false;}
  }
  const windowArrangement=useMemo(()=>({layout,presentation,setPresentationForLayout,modal,workspaceId:work?.id,userId:user?.id}),[layout,presentation,setPresentationForLayout,modal,work?.id,user?.id]);
  const followingRef=useRef(null);followingRef.current=following;
  const {editorOpen:editorDockOpen,tracksVisible,containerOpen:dockOpen}=dockVisibility(presentation,{graphicsLost,keepDraftDock});
  const propertiesOpen = !!presentation.propertiesOpen;
  const menuOpen = !!presentation.menuOpen;
  const setMenuOpen = value => ordinarySurfaces.change('collection',value,menuOpen,next=>setPresentation({menuOpen:next}));
  const setAutomationOpen = value => ordinarySurfaces.change('automatic',value,automationOpen,setAutomationOpenRaw);
  const setEvidenceControlsOpen = value => ordinarySurfaces.change('evidence',value,evidenceControlsOpen,setEvidenceControlsOpenRaw);
  const setDockOpen = value => {setKeepDraftDock(false);setPresentation(old => ({dockOpen: typeof value === 'function' ? value(old.dockOpen) : value}));};
  function toggleTracks(){if(!graphicsLost)setPresentation(old=>({tracksOpen:!old.tracksOpen}));}
  const setPropertiesOpen = value => {
    let opened=false;
    const admitted=ordinarySurfaces.change('inspector',value,propertiesOpen,next=>{opened=next;setPresentation({propertiesOpen:next});});
    if(admitted===true&&opened===true&&ordinarySurfaces.isCurrent()){retireSettingsDestination();setAutomationOpen(false);}
    return admitted;
  };
  function activeDockDraft(){return document.activeElement?.matches('textarea,input[type="text"],input:not([type])')&&document.activeElement.closest('.inline-sequence-editor');}
  function requestLayout(name){if(activeDockDraft()||editorDockOpen&&localDraft&&work&&localDraft.owner===work.id&&localDraft.sequence!==work.state.sequence)setKeepDraftDock(true);changeLayout(name);}
  function openTutorial(){return ownedTutorial.open();}
  function applyTutorialSetup(setup){
    return runLocalPresentation(()=>{
      const targetLayout=setup.layout||layout;
      if(activeDockDraft()||editorDockOpen&&localDraft?.owner===work?.id&&localDraft.sequence!==work?.state.sequence)setKeepDraftDock(true);
      setPresentationForLayout(targetLayout,{dockOpen:setup.dockOpen,menuOpen:setup.menuOpen});
      setPanel('explore');setAutomationOpen(setup.automationOpen);setHintOpen(setup.hintOpen);
      if(setup.layout)requestLayout(setup.layout);
    });
  }
  function stopFollowing(){if(followingRef.current){followingRef.current=null;setFollowing(null);}}
  function pauseFollow(event){if(event.type==='wheel'){navigationPreferences.noteNative(event,workspaceRoot.current);return;}/* Classified non-noop wheel commands stop follow at their original semantic boundary. */if(followInputTakesControl(event))stopFollowing();}
  // These are local semantic entry points, including keyboard/AT click-only
  // activation. Remote socket updates and asynchronous result publication use
  // their existing stores directly and deliberately do not cross this boundary.
  const {createWorkspaceNavigation, createWorkspaceViewCommands, createWorkspaceAnnotationCommands, createWorkspaceRevisionCommands, createWorkspaceDraftCommands, createWorkspaceScience, createAnnotationManagerCommands, createAutomaticResultCommands, createEvidenceRecordCommands} = createLocalWorkspaceCommandFactories(stopFollowing);
  const scenePointer = useRef(null);
  const searchEpoch = useRef(0), resumedWorkspace = useRef(null), workingTargets = useRef(new Map());
  const searchComposition = useRef(false);
  const workRef = useRef(work),
    socket = useRef(null),
    queue = useRef(Promise.resolve()),
    viewTimer = useRef(null),
    viewRef = useRef(view),
    playTimer = useRef(null),
    gestureSamples = useRef([]),
    replayClock = useRef({ index: null, elapsed: 0 }),
    submittedActions = useRef(createPendingActionIdentities()),
    sceneElement = useRef(null),
    zoomHandler = useRef(null),
    viewFrame = useRef(null),
    viewDirty = useRef(false),
    tileCache = useRef(new Map()),
    loadGeneration = useRef(0),documentOpenRead=useRef(null),
    workspaceListRequest = useRef(null),
    navigationPreviewRef = useRef(null);
  useViewerHintPlacement(sceneElement);
  workRef.current = work;
  const inspectionDocument=useMemo(()=>work?(historyIndex===null?work.state:replay(work.initial,work.events,historyIndex)):initialState(),[work,historyIndex]);
  const state = useMemo(
    () =>
      work
        ? historyIndex === null
          ? browsingState(navigationPreview?.workspaceId === work.id ? navigationPreview.state : {...work.state,browseLocation:localBrowse?.workspaceId===work.id?localBrowse.location:work.state.browseLocation})
          : inspectionDocument
        : initialState(),
    [work, historyIndex, navigationPreview, localBrowse,inspectionDocument],
  );
  const chromosomes=useMemo(()=>matchingChromosomeMetadata(state,rawChromosomes,chromosomeAssembly),[state.genome,state.chrom,state.sequence.length,rawChromosomes,chromosomeAssembly]);
  const chromosomeMetadataToken=useMemo(()=>({}),[state.genome]);
  const chromosomeMetadataScope=useRef(null);
  const currentChromosomeMetadataStatus=chromosomeMetadataStatus?.assembly===state.genome?chromosomeMetadataStatus:{assembly:state.genome,status:'pending',error:null};
  const referencePicker=referencePickerAvailability({assembly:state.genome,catalogAssembly:chromosomeAssembly,sequences:chromosomes,status:currentChromosomeMetadataStatus,historyIndex});
  const advancedModalSession=captureModalSession();
  const advancedScopeOwner=useMemo(()=>({}),[authIdentity.current,advancedModalSession]);
  const advancedScope=useAdvancedEditScope({owner:advancedScopeOwner,work,documentState:state,actorId:user?.id,authSession:authIdentity.current,generation:loadGeneration.current,historyIndex,selectionIntent,open:advancedEditing,writeOpen:rawSetAdvancedEditing,readCurrent:()=>{
    const current=workRef.current,actor=statusIdentity.current?.userId,session=authIdentity.current;
    return {work:current,documentState:historyIndex===null?(state.browsingReference?state:current?.state):inspectionDocument,actorId:actor,authSession:session,generation:loadGeneration.current,historyIndex:committedDraftAcceptance.current?.historyIndex,
      verified:session.phase==='verified'&&session.userId===actor,
      canRead:!!current&&workspaceHasMember(current,actor)&&advancedEditing&&shownPanel==='edit'&&!modal&&isCurrentModalSession(advancedModalSession)&&navigationPreviewRef.current?.workspaceId!==current.id};
  }});
  advancedScopeControls.current=advancedScope;
  const setAdvancedEditing=advancedScope.setOpen;
  const advancedCoordinateSourceKey=useMemo(()=>{
    const events=work?.events||[],end=historyIndex??work?.revision??0;
    let sourceEvent=null;
    for(let index=Math.min(end,events.length)-1;index>=0;index--)if(['edit','batch','load','restore'].includes(events[index]?.type)){sourceEvent=events[index].id;break;}
    // UI storage identity only; source/target permission stays in the scopes.
    // Never serialize sequence bytes or an arbitrary source metadata object.
    return JSON.stringify([user?.id,work?.id,historyIndex,loadGeneration.current,state.genome,state.chrom,state.start,state.sequenceRevision?.id,declaredSourceVersion(state),sourceEvent].map(value=>typeof value==='string'||typeof value==='number'||value===null?value:null));
  },[advancedScope.sourceIdentity]);
  const advancedCoordinateDraft=useAdvancedCoordinateDraft({convention:presentation.coordinateConvention==='internal'?'internal':'human',workspaceId:work?.id,sourceKey:advancedCoordinateSourceKey,sourceIdentity:advancedScope.sourceIdentity,actorId:user?.id,range,length:state.sequence.length,selectionIntent,scope:advancedScope.scope,sourceScope:advancedScope.sourceScope,onCommitRange:next=>rawSetRange(next)});
  useLayoutEffect(()=>{const scope={assembly:state.genome,records:chromosomes,epoch:chromosomeMetadataRetry,token:chromosomeMetadataToken,pending:currentChromosomeMetadataStatus.status==='pending'};chromosomeMetadataScope.current=scope;return()=>{if(chromosomeMetadataScope.current===scope)chromosomeMetadataScope.current=null;};},[state.genome,chromosomes,chromosomeMetadataRetry,chromosomeMetadataToken,currentChromosomeMetadataStatus.status]);
  async function openReferenceChromosome(sequence){
    if(!ownsChromosomeDescriptor(sequence,chromosomeMetadataScope.current,state.genome,chromosomeMetadataToken))return;
    const workspaceId=work?.id,actor=user?.id;let generation=loadGeneration.current;
    try{const pending=navigate({chrom:sequence.name,start:0,end:sequence.size});generation=loadGeneration.current;await pending;}
    catch(error){if(committedSceneCardLifetime.current===sceneCardLifetime&&workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor&&loadGeneration.current===generation&&committedDraftAcceptance.current?.historyIndex===historyIndex)fail(error.message);}
  }
  function retryChromosomeMetadata(){
    const current=chromosomeMetadataScope.current;
    if(state.genome==='custom'||current?.assembly!==state.genome||current.token!==chromosomeMetadataToken||current.epoch!==chromosomeMetadataRetry||current.pending)return;
    current.pending=true;setChromosomeMetadataStatus({assembly:state.genome,status:'pending',error:null});setChromosomeMetadataRetry(value=>value+1);
  }
  const {fetchWorkspaceList,refreshList}=createWorkspaceListController({user,statusIdentity,workspaceListRequest,api,setWorkspaces,fail});
  const referenceAuthority=useMemo(()=>{
    const actorId=user?.id,workspaceId=work?.id,session=authIdentity.current;
    const verified=authPhase==='verified'&&session.phase==='verified'&&session.userId===actorId&&!!actorId;
    return {actorId:verified?actorId:null,sessionToken:{},isCurrent:()=>verified&&authIdentity.current===session&&authIdentity.current.phase==='verified'&&statusIdentity.current?.userId===actorId&&workRef.current?.id===workspaceId};
  },[user?.id,work?.id,authPhase,authIdentity.current]);
  const runtimeResources=useRuntimeResourceOwner({authority:referenceAuthority,policyName:'desktop-wire-logical-v2-selected',preparationSupport:true,workspaceRefs:{authRef:authIdentity,statusRef:statusIdentity,workRef,loadRef:loadGeneration}});
  const publicationOwner=runtimeResources.workspace;
  const recordedAppOwner=useMemo(()=>Object.freeze({}),[referenceAuthority]),recordedAppIntent=useRef(null);
  const recordedReceiverIdentity=useMemo(()=>createRecordedAppReceiverOwner({actorId:user?.id,session:authIdentity.current,authRef:authIdentity,statusRef:statusIdentity}),[user?.id,authIdentity.current]);
  const recordedDisplayReceiver=useRecordedAppDisplayReceiver(recordedReceiverIdentity,recordedReceiverIdentity.isCurrent,{queueRetention:true});
  const enqueueRecordedPreview=useMemo(()=>createOwnedOriginalNavigationQueueHandler(navigationStateQueue,dispatchNavigationState),[navigationStateQueue,dispatchNavigationState]);
  const enqueueRecordedLocal=useMemo(()=>createOwnedOriginalNavigationQueueHandler(localBrowseStateQueue,dispatchLocalBrowseState),[localBrowseStateQueue,dispatchLocalBrowseState]);
  const recordedNavigationReceipt=historyIndex===null&&work?.id?(navigationPreview?.workspaceId===work.id?navigationPreview.recordedDisplayReceipt:localBrowse?.workspaceId===work.id?localBrowse.recordedDisplayReceipt:null):null;
  useRecordedDisplayConsumer(recordedDisplayReceiver,recordedNavigationReceipt,'app');
  useRecordedLocationConsumer(recordedDisplayReceiver,work?.id&&localBrowse?.workspaceId===work.id?localBrowse.recordedDisplayReceipt:null);
  useInsertionEffect(()=>{const current={owner:recordedAppOwner,intent:Symbol('recorded App intent')};recordedAppIntent.current=current;return()=>{if(recordedAppIntent.current===current)recordedAppIntent.current=null;};},[recordedAppOwner]);
  const recordedDisplayCacheRef=useRef(null),recordedDisplayFrameRef=useRef(null);
  useInsertionEffect(()=>{const frame={owner:recordedAppOwner,historyIndex,localBrowse};recordedDisplayFrameRef.current=frame;return()=>{if(recordedDisplayFrameRef.current===frame)recordedDisplayFrameRef.current=null;};},[recordedAppOwner,historyIndex,localBrowse]);
  const readRecordedDisplay=useMemo(()=>options=>{
    const current=recordedDisplayCacheRef.current;
    if(current?.owner!==recordedAppOwner)throw new DOMException('Recorded display is not ready.','AbortError');
    return current.cache.read(options);
  },[recordedAppOwner]);
  const recordedPublishers=useRecordedInspectionPublishers({owner:referenceAuthority.actorId?recordedAppOwner:null,readWorkspace:()=>workRef.current,publicationOwner,readDisplay:readRecordedDisplay});
  const readRecordedDisplayFrame=useMemo(()=>recordedPublishers?createRecordedDisplayFrameReader({publisher:recordedPublishers.optimization,readWorkspace:()=>workRef.current,readHistory:()=>recordedDisplayFrameRef.current?.owner===recordedAppOwner?recordedDisplayFrameRef.current.historyIndex:undefined,readPreview:()=>navigationPreviewRef.current,readLocalBrowse:()=>recordedDisplayFrameRef.current?.owner===recordedAppOwner?recordedDisplayFrameRef.current.localBrowse:null,readGeneration:()=>loadGeneration.current}):()=>null,[recordedPublishers,recordedAppOwner]);
  const recordedDisplayCache=useOwnedRecordedDisplayCache({publisher:recordedPublishers?.optimization,owner:recordedAppOwner,readFrame:readRecordedDisplayFrame});
  useInsertionEffect(()=>{if(!recordedDisplayCache)return;const current={owner:recordedAppOwner,cache:recordedDisplayCache};recordedDisplayCacheRef.current=current;return()=>{if(recordedDisplayCacheRef.current===current)recordedDisplayCacheRef.current=null;};},[recordedAppOwner,recordedDisplayCache]);
  const privateAppInspections=useMemo(()=>{
    if(!recordedPublishers)return null;
    const create=publisher=>createOwnedPrivateAppInspection({publisher,owner:recordedAppOwner,readIntent:()=>recordedAppIntent.current?.owner===recordedAppOwner?recordedAppIntent.current.intent:null,isCurrent:()=>recordedAppIntent.current?.owner===recordedAppOwner&&referenceAuthority.isCurrent(),onError:error=>setNotice('Completed output could not be opened. The current draft and previous inspection are retained. '+error.message)});
    return Object.freeze({optimization:create(recordedPublishers.optimization),research:create(recordedPublishers.research)});
  },[recordedPublishers,recordedAppOwner,referenceAuthority]);
  useEffect(()=>()=>{privateAppInspections?.optimization.cancelPending();privateAppInspections?.research.cancelPending();},[privateAppInspections]);
  const recordedAppValue=useOwnedRecordedAppSelection(recordedPublishers),recordedAppAnalysis=useMemo(()=>recordedAppValue?{manifest:recordedAppValue.manifest,result:recordedAppValue.result,actorId:referenceAuthority.actorId,actorSession:authIdentity.current}:null,[recordedAppValue,referenceAuthority.actorId,authIdentity.current]);

  const {readSavedWorkspace,retrySavedWorkspace,savedReadStatus}=useWorkspaceSavedRead({workRef,statusIdentity,authIdentity,loadGeneration,readAccept:()=>value=>accept(value,{readOnlyRefresh:true}),readHistory:()=>committedDraftAcceptance.current?.historyIndex,workspaceId:work?.id,userId:user?.id,historyIndex,publicationOwner});
  const {accept,action}=createWorkspaceTransport({user,historyIndex,readCommittedHistory:()=>committedDraftAcceptance.current?.historyIndex,browsingReference:state.browsingReference,workRef,statusIdentity,workingTargets,loadGeneration,navigationPreviewRef,viewTimer,gestureSamples,viewDirty,viewRef,submittedActions,queue,recoveryRetry,invalidateModalOwner,setRange,setLensOpen,setSelected,setRecoveryCount,setNavigationPreview,setLocalBrowse,setFollowing,setStream,setPanel,setHover,setPropertiesOpen,setAdvancedEditing,setContextMenu,setInteractionMode,setLocalDraft,setWork,setView,setPresentation,setPendingActions,setModal,setUnresolvedResume,fail,readSavedWorkspace,publicationOwner,readFollowing:()=>followingRef.current});
  useDocumentOpenReadLifetime(documentOpenRead);
  const {previewNavigation,finishNavigation,restoreWorkingTarget,loadRegion,navigate,organismChange,frameWorkingDNA,frameOpenedDNA}=createWorkspaceNavigation({documentOpenRead,sourceIntentContextOwned:true,selectionIntent,acquireRecordedDisplay:recordedDisplayReceiver.acquireRecordedDisplay,enqueueRecordedPreview,enqueueRecordedLocal,work,user,state,historyIndex,selected,range,organisms,inspectionDocument,workRef,statusIdentity,loadGeneration,navigationPreviewRef,workingTargets,viewRef,viewDirty,viewTimer,gestureSamples,readCommittedDraftAcceptance:()=>committedDraftAcceptance.current,action,accept,publicationOwner,refreshList,fail,setNavigationPreview,setLocalBrowse,setView,setStream,setSelected,setHover,setLensOpen,setRange,setBusy,setMatches,setSearch,setReplayView,setNotice});
  const sequenceGCContent=useSequenceGC(state.sequence,{owner:work?.id,genome:state.genome,chrom:state.chrom,start:state.start,sourceVersion:declaredSourceVersion(state),reference:state.reference,historyIndex,domain:state.browsingReference?'reference':'project',revision:state.sequenceRevision});
  const shownView = {...(historyIndex === null ? view : replayView || state.view),...presentation};
  const annotationInspection=useMemo(()=>work?resolveAnnotationInspection(selected,{workspaceId:work.id,documentState:inspectionDocument}):null,[selected,work,inspectionDocument]);
  const activeStrand = shownView.strand || "+";
  // Unplaced annotation text belongs to this account, construct locus and tool,
  // not to the transient ExactTools mount or a placement acknowledgment.
  const {owner:preparedNoteOwner,panel:preparedNotePanel}=preparedAnnotationScope(user?.id,work?.id,state,interactionMode);
  const [preparedNote,setPreparedNote]=useWorkspaceField(preparedNoteOwner,preparedNotePanel,'input','');
  const preparedNoteStatus=useToolDraftStatus(preparedNoteOwner);
  const {store:lensAnchors,scope:lensAnchorScope,publish:publishLensAnchor}=useLensAnchor({owner:work?.id,state,historyIndex,strand:activeStrand,layout,view:shownView,range,dockOpen,propertiesOpen,menuOpen,presentation});
  useEffect(()=>{setRunSnapshotInspection(previous=>previous&&previous.workspaceId!==work?.id?null:previous);},[work?.id]);
  // A reviewed replacement belongs to its original workspace/source, not the
  // transient lens mount or viewing strand. It survives source changes for review.
  const [bulkEditPreview,setBulkEditPreview]=useWorkspaceField(work?.id,'native-bulk-preview','input',null);
  const viewerProject = !!user && work?.owner !== user.id && work?.roles?.[user.id] === "viewer";
  const readOnlyProject = authPhase!=='verified'||!!navigationPreview||viewerProject;
  useWorkspaceJobLifecycle(work?.id,historyIndex!==null,user?.id);
  useAcknowledgedEditorDraft({localDraft,work,setLocalDraft});
  useEffect(()=>{if(user?.id)observeDurableImportRecovery({actorId:user.id,workspaceId:work?.id,workspaceRevision:work?.revision,ownedAccepted:!!work&&!!publicationOwner.readSupport(work),notice:setNotice});},[user?.id,work?.id,work?.revision,authDocumentError,publicationOwner]);
  const documentResumeWriter=useRef(null);
  useWorkspaceResume({userId:user?.id,work,historyIndex,view,range,selected,localBrowse,unresolvedResume,reloadWriterRef:documentResumeWriter,resumedWorkspace,viewRef,setView,setRange,setSelected,setLocalBrowse,setUnresolvedResume,setNotice});
  useEffect(()=>{
    const epoch=++searchEpoch.current;
    setMatches([]);setSuggestionIndex(-1);
    setSearchOutcome(null);
    if(searchComposing||search.trim().length<2){setSearching(false);return;}
    const preview=locationPreview(search,chromosomeAssembly===state.genome?chromosomes:[],state);
    if(preview){setMatches(preview);setSearching(false);const issue=locationPreviewIssue(search,chromosomeAssembly===state.genome?chromosomes:[],state);if(issue)setSearchOutcome({status:'invalid',query:search.trim(),assembly:state.genome,...issue});return;}
    if(state.genome==='custom'){
      const start=state.start,end=typeof state.sequence==='string'?start+state.sequence.length:null;
      setSearching(false);setSearchOutcome({status:'unsupported',query:search.trim(),assembly:state.genome,chrom:state.chrom,...(Number.isSafeInteger(start)&&start>=0&&Number.isSafeInteger(end)&&end>start?{start,size:end}:{})});return;
    }
    const timer=setTimeout(()=>{
      if(epoch!==searchEpoch.current)return;
      setSearching(true);
      setSearchOutcome({status:'pending',query:search.trim(),assembly:state.genome});
      api(`/genome/${encodeURIComponent(state.genome)}/search?q=${encodeURIComponent(search.trim())}`)
        .then(result=>{if(epoch===searchEpoch.current){setMatches(result);setSearchOutcome({status:result.length?'ready':'empty',query:search.trim(),assembly:state.genome});}})
        .catch(error=>{if(epoch===searchEpoch.current){setSearchOutcome({status:'failed',query:search.trim(),assembly:state.genome,error:error.message});fail(error.message);}})
        .finally(()=>{if(epoch===searchEpoch.current)setSearching(false);});
    },300);
    return()=>{clearTimeout(timer);if(searchEpoch.current===epoch)searchEpoch.current++;};
  },[search,searchComposing,state.genome,chromosomes,chromosomeAssembly,state.genome==='custom'?state.chrom:null,state.genome==='custom'?state.start:null,state.genome==='custom'?state.sequence.length:null]);
  function canDispatchWorkspaceRecovery(){
    // Lazy: the hook runs before these existing layout-committed refs are
    // declared, but dispatch checks run only after the completed render.
    const current=workRef.current,actor=statusIdentity.current?.userId;
    return !!current&&!!actor&&committedDraftAcceptance.current?.historyIndex===null&&navigationPreviewRef.current?.workspaceId!==current.id&&(current.owner===actor||current.roles?.[actor]!=='viewer');
  }
  useWorkspaceRecovery({workspaceId:work?.id,userId:user?.id,isLive:historyIndex===null,readOnlyProject,syncPaused:syncPause.paused,canDispatch:canDispatchWorkspaceRecovery,readUndoDispatchers:()=>retainedUndo.readDispatchers(),workRef,statusIdentity,recoveryRetry,accept,setRecoveryCount,setRecoveryRetryStatus,setNotice,fail,readSavedWorkspace,loadGeneration,publicationOwner,readFollowing:()=>followingRef.current});
  const scientificDestinationEpoch=useRef(0),scientificDestinationLatest=useRef(null),[scientificDestinationRequest,setScientificDestinationRequest]=useState(null),scientificTaskPanelLatest=useRef(null),[scientificTaskPanel,setScientificTaskPanel]=useState(null);
  const scientificTaskOwner=useMemo(()=>({}),[user?.id,work?.id,historyIndex,authIdentity.current,loadGeneration.current]);
  const historyPresentationOwner=useMemo(()=>({}),[authIdentity.current,user?.id,work?.id,loadGeneration.current]);
  const [historyPresentation,setHistoryPresentation]=useState(null);
  const shownPanel = historyPresentation?.owner===historyPresentationOwner&&historyPresentation.isCurrent()?"history":scientificTaskPanel?.owner===scientificTaskOwner&&scientificTaskPanel.isCurrent()?scientificTaskPanel.panel:historyIndex === null ? panel : state.view.panel || "explore";
  const sceneLevel = resolveSceneLevel(shownView);
  const annotationDensity=useAnnotationDensityReport([user?.id,work?.id,historyIndex,state.genome,state.chrom,state.start,state.sequenceRevision?.id,shownView.center,shownView.span,activeStrand,sceneLevel]);
  const draftPending = hasPendingWorkingDraft(localDraft,work);
  const sceneState = useMemo(()=>{
    return {...state,analyses:sceneAnalyses(state,{activeAnalysis:recordedAppAnalysis??activeAnalysis,workspaceId:work?.id,actorId:referenceAuthority.actorId,actorSession:authIdentity.current,draftPending,historyIndex})};
  },[state,activeAnalysis,recordedAppAnalysis,work?.id,referenceAuthority.actorId,authIdentity.current,draftPending,historyIndex]);
  const ownedWorkingOverviewCandidate=(['chromosome','genome'].includes(sceneLevel)||sceneLevel==='sequence'&&!!shownView.geneView)&&state.genome==='custom'&&historyIndex===null&&!draftPending&&matchesNativeWorkingOverviewState(work,state)&&!!publicationOwner?.readSupport(work);
  const ownedWorkingOverview=useOwnedCustomGeneOverview({workspace:work,publicationOwner,enabled:ownedWorkingOverviewCandidate});
  const workingGeneOverview=useMemo(()=>ownedWorkingOverviewCandidate?ownedWorkingOverview.overview:['chromosome','genome'].includes(sceneLevel)?customGeneOverview(sceneState):null,[sceneLevel,ownedWorkingOverviewCandidate,ownedWorkingOverview.overview,sceneState.genome,sceneState.chrom,sceneState.start,sceneState.sequence,sceneState.reference,sceneState.sequenceRevision,sceneState.tracks,sceneState.overlays,sceneState.browsingReference]);
  const {committedDraftAcceptance,onEditorDraft}=useEditorDraftAcceptance({work,historyIndex,workRef,automaticPublisher,setLocalDraft});
  const workingOverviewPlanOwner=useMemo(()=>({}),[user?.id,work?.id,state.genome,state.chrom,state.start,state.sequence,state.sequenceRevision?.id,state.tracks,state.overlays]);
  const workingGeneOverviewSource=useMemo(()=>{const support=ownedWorkingOverviewCandidate?publicationOwner?.readSupport(work):null;return support?Object.freeze({overview:workingGeneOverview,scope:support.scope,isCurrent:ownedWorkingOverview.isCurrent,planIdentity:workingOverviewPlanOwner}):null;},[ownedWorkingOverviewCandidate,workingGeneOverview,ownedWorkingOverview.isCurrent,publicationOwner,work,workingOverviewPlanOwner]);
  const inkSourceOwner=useMemo(()=>({authority:referenceAuthority,generation:loadGeneration.current,historyIndex,session:captureModalSession()}),[referenceAuthority,loadGeneration.current,historyIndex,modal]);
  const currentInkConnection=()=>referenceAuthority.isCurrent()&&modal==='annotations'&&isCurrentModalSession(inkSourceOwner.session)&&loadGeneration.current===inkSourceOwner.generation&&committedDraftAcceptance.current?.historyIndex===inkSourceOwner.historyIndex&&workspaceHasMember(workRef.current,referenceAuthority.actorId);
  const inkInspectionScope=useViewportInkScope({owner:inkSourceOwner,work,historyIndex,annotations:inspectionDocument.freeformAnnotations,readWork:()=>workRef.current,isCurrent:currentInkConnection});
  const readInkRestoreAvailability=record=>viewportInkRestoreAvailability(record,{state,chromosomes,historyIndex,readOnly:readOnlyProject,navigationPending:!!navigationPreviewRef.current,current:currentInkConnection()});
  function restoreInkView(record,index,scope){
    const records=inspectionDocument.freeformAnnotations;
    if(scope!==inkInspectionScope||!scope.isCurrent({records,record,index})||!readInkRestoreAvailability(record).enabled)return;
    const anchor=viewportInkAnchor(record);
    updateView({center:anchor.center,span:anchor.span,sceneLevel:anchor.sceneLevel});
  }
  const referenceIntent=useReferenceIntent({authority:referenceAuthority,generation:loadGeneration.current,historyIndex,genome:state.genome,chrom:state.chrom,readCurrent:()=>({generation:loadGeneration.current,historyIndex:committedDraftAcceptance.current?.historyIndex})});
  const referenceScientificGeneration=loadGeneration.current;
  const referenceScientificOwner=useMemo(()=>({}),[referenceAuthority,referenceScientificGeneration,historyIndex]);
  const referenceScientificScope=useReferenceScientificScope({owner:referenceScientificOwner,work,historyIndex,readWork:()=>workRef.current,
    isCurrent:()=>referenceAuthority.isCurrent()&&loadGeneration.current===referenceScientificGeneration&&committedDraftAcceptance.current?.historyIndex===historyIndex});
  const referenceSequenceScope=useReferenceScientificScope({owner:referenceScientificOwner,work,historyIndex,readWork:()=>workRef.current,mode:'sequence',
    isCurrent:()=>referenceAuthority.isCurrent()&&loadGeneration.current===referenceScientificGeneration&&committedDraftAcceptance.current?.historyIndex===historyIndex});
  const dependencyReadGeneration=loadGeneration.current;
  const dependencyReadOwner=useMemo(()=>({}),[referenceAuthority,work?.id,historyIndex,dependencyReadGeneration]);
  const dependencyReadScope=useMemo(()=>createWorkspaceDependencyReadScope({authority:referenceAuthority,workspaceId:work?.id,historyIndex,generation:dependencyReadGeneration,workRef,historyRef:committedDraftAcceptance,generationRef:loadGeneration,authRef:authIdentity,statusRef:statusIdentity}),
    [dependencyReadOwner,referenceAuthority.isCurrent(),workRef.current?.id===work?.id,workspaceHasMember(workRef.current,referenceAuthority.actorId),committedDraftAcceptance.current?.historyIndex===null]);
  const navigationTiming=useNavigationViewTiming({authority:referenceAuthority,intent:referenceIntent,source:state});
  const navigationMeasurement=navigationTiming.capture(view);
  const {updateView,zoom,resetHeadOn,panGenome,pinchView,pinchChromosome}=createWorkspaceViewCommands({work,user,workRef,statusIdentity,loadGeneration,readCommittedDraftAcceptance:()=>committedDraftAcceptance.current,isCurrentInteraction:()=>committedSceneCardLifetime.current===sceneCardLifetime,onStrandIntent:()=>selectionIntent.invalidate(),onViewIntent:navigationTiming.recordView,historyIndex,readOnlyProject,chromosomes,state,range,selected,shownView,viewRef,viewDirty,viewFrame,viewTimer,gestureSamples,navigationPreviewRef,displayedNavigationPreview:navigationPreview,setPresentation,setView,setReplayView,action,navigate,fail});
  const referenceSource=useMemo(()=>({provider:'UCSC',assembly:state.genome,hubUrl:null,version:null}),[state.genome]);
  const referenceCatalog=useReferenceSourceCatalog({...referenceAuthority,source:referenceSource,enabled:!!work&&historyIndex===null&&state.genome!=='custom'});
  const dependencySourceOwner=useEvidenceDependencySourceOwner({owner:dependencyReadOwner,work,assembly:state.genome,catalog:referenceCatalog.catalog,historyIndex,workRef,isCurrent:dependencyReadScope?.isCurrent});
  const selectedEvidenceDependency=useSelectedEvidenceDependency({selected,selectionIntent,actorId:referenceAuthority.actorId,sessionToken:referenceAuthority.sessionToken,workspaceId:work?.id,isCurrent:dependencyReadScope?.isCurrent});
  const evidenceLocation=useMemo(()=>({genome:state.genome,chrom:state.chrom,size:chromosomes.find(c=>c.name===state.chrom)?.size}),[state.genome,state.chrom,chromosomes]);
  const evidence = useEvidenceTracks(work?.state||state,evidenceLocation,shownView,historyIndex===null,work?.id,automaticPublisher.sceneDiagnostics,{...referenceAuthority,intent:referenceIntent,catalog:referenceCatalog.catalog,resources:runtimeResources.evidence,dependencyScope:dependencyReadScope,dependencySourceOwner,selectedDependency:selectedEvidenceDependency});
  const wideTrackView = shownView.span > 100000 || sceneLevel === "chromosome";
  const overviewPublicationScope=useMemo(()=>runtimeResources.evidence?{ledger:runtimeResources.evidence.ledger,actorId:referenceAuthority.actorId,sessionToken:referenceAuthority.sessionToken}:null,[runtimeResources.evidence,referenceAuthority.actorId,referenceAuthority.sessionToken]);
  const prepareSignalObservation=useSceneSignalObservationSource({workspace:work,publicationOwner,evidenceScope:overviewPublicationScope,state,historyIndex,draftPending,strand:activeStrand,generation:loadGeneration.current});
  const atlasGenePublication=useMemo(()=>({publicationScope:historyIndex===null?overviewPublicationScope:null,ownerKey:JSON.stringify([user?.id,work?.id,historyIndex]),isCurrent:()=>referenceAuthority.isCurrent()&&committedDraftAcceptance.current?.historyIndex===historyIndex}),[overviewPublicationScope,historyIndex,user?.id,work?.id,referenceAuthority]);
  // One atlas per workspace, outliving the genome view, so returning from a
  // chromosome keeps every loaded gene and each chromosome is read once.
  const atlasChromosomes=useMemo(()=>state.genome==='custom'?[]:sceneChromosomeLayout(state,matchingChromosomeMetadata(state,chromosomes,chromosomeAssembly)).displayed,[state.genome,chromosomes,chromosomeAssembly]);
  const workspaceAtlasGenes=useAtlasGenes(state.genome,atlasChromosomes,{...atlasGenePublication,enabled:historyIndex===null,active:sceneLevel==='genome',priority:state.chrom});
  const atlasChromosomeOverview=workspaceAtlasGenes[state.chrom]?.status==='ready'?workspaceAtlasGenes[state.chrom].overview:null;
  const chromosomeOverviewRead=useChromosomeOverview({genome:state.genome,chrom:state.chrom,size:chromosomes.find(item=>item.name===state.chrom)?.size,enabled:historyIndex===null&&state.genome!=="custom"&&wideTrackView&&sceneLevel!=="genome",ownerKey:JSON.stringify([user?.id,work?.id,historyIndex]),request:api,publicationScope:overviewPublicationScope,available:atlasChromosomeOverview});
  // A chromosome read before the atlas reached it is shown in the atlas at once.
  const retainedOverview=chromosomeOverviewRead.retained,atlasSeed=!atlasChromosomeOverview&&retainedOverview?.genome===state.genome&&retainedOverview?.chrom===state.chrom?retainedOverview:null;
  const atlasGenes=useMemo(()=>atlasSeed?{...workspaceAtlasGenes,[state.chrom]:{status:'ready',overview:atlasSeed}}:workspaceAtlasGenes,[workspaceAtlasGenes,state.chrom,atlasSeed]);
  const chromosomeOverview=chromosomeOverviewRead.overview,loadingOverview=chromosomeOverviewRead.loading;
  const toolOpen = ["alphafold", "research", "training", "analysis"].includes(shownPanel);
  const workspaceRoot=useRef(null),surfaceSession=authIdentity.current,surfaceGeneration=loadGeneration.current,surfaceActor=user?.id,surfaceWorkspace=work?.id;
  const conflictActorEpoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
  const conflictOpening=modal==='conflicts'?captureModalSession():null;
  const conflictSelectionCapture=selectionIntent.capture();
  const conflictSelection=useMemo(()=>conflictSelectionCapture,[selectionIntent,scientificTaskOwner,conflictSelectionCapture.generation]);
  const conflictHead=work?.revision,conflictHistoryToken=conflictHistoryIntent.current;
  const conflictReviewOwner=useMemo(()=>({}),[surfaceSession,surfaceActor,surfaceWorkspace,surfaceGeneration,historyIndex,conflictOpening,conflictSelection,conflictHead,conflictActorEpoch,conflictHistoryToken]);
  const conflictReviewSourceGuard=useMemo(()=>createSettingsSourceGuard(work),[conflictReviewOwner]);
  const committedConflictReviewOwner=useRef(null);
  useInsertionEffect(()=>{committedConflictReviewOwner.current=conflictReviewOwner;return()=>{if(committedConflictReviewOwner.current===conflictReviewOwner)committedConflictReviewOwner.current=null;};},[conflictReviewOwner]);
  const conflictReviewScope=useMemo(()=>{const check=(expected,writable)=>{
    try{
      const current=workRef.current;
      const stable=()=>expected===conflictReviewOwner&&committedConflictReviewOwner.current===conflictReviewOwner&&!!surfaceActor&&!!surfaceWorkspace&&Number.isSafeInteger(conflictHead)&&(!writable||historyIndex===null)&&
        authIdentity.current===surfaceSession&&surfaceSession.phase==='verified'&&surfaceSession.userId===surfaceActor&&statusIdentity.current?.userId===surfaceActor&&statusIdentity.current?.workspaceId===surfaceWorkspace&&
        workRef.current===current&&current?.id===surfaceWorkspace&&current.revision===conflictHead&&loadGeneration.current===surfaceGeneration&&committedDraftAcceptance.current?.historyIndex===historyIndex&&
        conflictHistoryIntent.current===conflictHistoryToken&&modal==='conflicts'&&!!conflictOpening&&workspaceFieldStore.actorAvailable(surfaceActor)&&workspaceFieldStore.actorVersion()===conflictActorEpoch;
      if(!stable()||!isCurrentModalSession(conflictOpening)||!selectionIntent.isCurrent(conflictSelection)||!workspaceHasMember(current,surfaceActor)||!conflictReviewSourceGuard(current)||writable&&!canDispatchWorkspaceRecovery())return false;
      return stable()&&isCurrentModalSession(conflictOpening)&&selectionIntent.isCurrent(conflictSelection)&&conflictReviewSourceGuard(current)&&stable();
    }catch{return false;}
  };return {owner:conflictReviewOwner,isCurrent:expected=>check(expected,true),isReadCurrent:expected=>check(expected,false)};},[conflictReviewOwner]);
  const conflictReferences=useConflictResolutionReferences({workspaceId:surfaceWorkspace,userId:surfaceActor,sourceScope:conflictReviewScope});
  const historyFilterOwner=useMemo(()=>({}),[surfaceSession,surfaceActor,surfaceWorkspace]);
  const historyFilterModal=captureModalSession(),historyFilterIntent=useRef({});
  const historyFilterOpening=useMemo(()=>({modal:historyFilterModal,intent:historyFilterIntent.current}),[historyFilterModal,historyFilterIntent.current]);
  function isCurrentHistoryFilterOwner(expected,opening){
    return expected===historyFilterOwner&&!!surfaceActor&&!!surfaceWorkspace&&authIdentity.current===surfaceSession&&surfaceSession.phase==='verified'&&surfaceSession.userId===surfaceActor&&statusIdentity.current?.userId===surfaceActor&&workRef.current?.id===surfaceWorkspace&&opening?.intent===historyFilterIntent.current&&isCurrentModalSession(opening.modal);
  }
  const tutorialBarriers=useTutorialInteractionBarriers({rootRef:workspaceRoot});
  const tutorialWindowOwner=useMemo(()=>({}),[surfaceSession,surfaceActor,surfaceWorkspace,surfaceGeneration]);
  const ownedTutorial=useOwnedTutorialWindow({owner:tutorialWindowOwner,rootRef:workspaceRoot,modalOpen:!!modal,isCurrent:()=>authIdentity.current===surfaceSession&&authIdentity.current.phase==='verified'&&statusIdentity.current?.userId===surfaceActor&&workRef.current?.id===surfaceWorkspace&&loadGeneration.current===surfaceGeneration});
  const tutorialOpen=ownedTutorial.visible,tutorialCollapsed=ownedTutorial.collapsed;
  const surfaceFocusOwner=useMemo(()=>({}),[scientificTaskOwner,state.genome,state.chrom,state.start,state.sequence,state.reference,state.sequenceRevision?.id,declaredSourceVersion(state),state.browsingReference]);
  const surfaceFocusGuard=useMemo(()=>createSettingsSourceGuard(work),[surfaceFocusOwner]);
  const ordinarySurfaces=useWorkspaceSurfaces({owner:scientificTaskOwner,dismissalScope:{actorId:user?.id,workspaceId:work?.id,session:authIdentity.current,historyIndex},layout,modal,toolKey:shownPanel,
    rootRef:workspaceRoot,focusOwner:surfaceFocusOwner,isFocusCurrent:()=>surfaceFocusGuard(workRef.current),openStates:{collection:menuOpen,automatic:automationOpen,inspector:propertiesOpen,tool:toolOpen,history:shownPanel==='history',evidence:layout==='studio'||evidenceControlsOpen},runLocalPresentation,onBlocked:setNotice,
    isCurrent:()=>authIdentity.current===surfaceSession&&authIdentity.current.phase==='verified'&&statusIdentity.current?.userId===surfaceActor&&workRef.current?.id===surfaceWorkspace&&loadGeneration.current===surfaceGeneration&&committedDraftAcceptance.current?.historyIndex===historyIndex});
  const collectionVisible=ordinarySurfaces.visible('collection',menuOpen),automaticVisible=ordinarySurfaces.visible('automatic',automationOpen),inspectorVisible=ordinarySurfaces.visible('inspector',propertiesOpen),scientificVisible=ordinarySurfaces.visible('tool',toolOpen),historyVisible=ordinarySurfaces.visible('history',shownPanel==='history'),evidenceVisible=ordinarySurfaces.visible('evidence',layout==='studio'||evidenceControlsOpen);
  useEffect(() => {
    if (shownPanel === "edit") setDockOpen(true);
  }, [shownPanel, work?.id]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5500);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (shownPanel === "explore") document.querySelector(".browser-main")?.scrollTo({ top: 0 });
  }, [shownPanel]);
  const shownPeers = useMemo(() => {
    if (historyIndex === null) return peers;
    const cursors = new Map();
    let regionStart = work?.initial.start || 0;
    for (const event of work?.events.slice(0, historyIndex) || []) {
      if (["load", "restore"].includes(event.type)) {
        cursors.clear();
        regionStart = event.type === "load" ? event.payload.start : event.payload.state.start;
      } else if (event.type === "selection") {
        cursors.set(event.userId, {
          connectionId: "recorded-" + event.userId,
          position: event.payload.kind ? regionStart + (event.payload.start ?? event.payload.intervals?.[0]?.start ?? event.payload.boundary ?? 0) : event.payload.start,
          user: { id: event.userId, name: event.userName, color: event.color },
        });
      } else if (event.type === "edit") {
        const { start, end, sequence } = event.payload;
        for (const cursor of cursors.values()) {
          const local = cursor.position - regionStart;
          if (local >= end) cursor.position += sequence.length - (end - start);
          else if (local > start) cursor.position = regionStart + start;
        }
      }
    }
    return [...cursors.values()].map(({ position, ...cursor }) => ({
      ...cursor, cursor: position - state.start,
    }));
  }, [historyIndex, work, peers, state.start]);
  function fail(message) {
    setError(message);
    setTimeout(() => setError(""), 12000);
  }
  function pauseReadRetryRecovery(identity){
    if(identity.userId!==statusIdentity.current?.userId)throw new Error('The account changed before opening the saved workspace.');
    setSyncPaused(identity,true);
    setNotice('Saved workspace opened. Syncing is paused so reading does not resend local operations. Use Resume syncing to send them.');
  }
  const {retireAuthWorkspace,loadAuthenticatedWorkspace,finishAuthSession,runAccountMutation,retrySessionCheck,retryWorkspaceLoading,releaseAuthContinuity}=createWorkspaceAuthTransitions({documentOpenRead,authController,authFlight,authIdentity,workRef,statusIdentity,loadGeneration,workspaceListRequest,viewTimer,gestureSamples,navigationPreviewRef,socket,recoveryRetry,captureModalSession,isCurrentModalSession,invalidateModalOwner,fetchWorkspaceList,accept,setNavigationPreview,setWork,setWorkspaces,setPeers,setOnline,setPlaying,setModal,setAuthPhase,setAuthSessionError,setAuthDocumentError,setBusy,setHistoryIndex,setUser,setAuth,setNotice,pauseReadRetryRecovery,publicationOwner});
  useWorkspaceBootstrap({authController,retireAuthWorkspace,finishAuthSession,releaseAuthContinuity,setOrganisms,fail});
  useWorkspaceSocket({work,user,socket,workRef,statusIdentity,followingRef,viewRef,accept,setOnline,setPeers,setWork,setLocalBrowse,setView,fail,readSavedWorkspace,loadGeneration,publicationOwner});
  const speculationPressure=useSpeculationPressure({foregroundDemand:runtimeResources.governor?.foregroundDemand,structureDemand:runtimeResources.governor?.structureDemand,interactionBarriers:tutorialBarriers,actionStatus,busy,navigationPending:!!navigationPreview,draftPending});
  const {scientific:referenceAccess,read:referenceReadAccess}=useReferenceViewport({accessMode:'paired',readOwner:referenceSequenceScope,work,state,view,sceneLevel,chromosomes,historyIndex,tileCache,...referenceAuthority,intent:referenceIntent,scientificOwner:referenceScientificScope,timing:navigationMeasurement,referenceSource,evidenceContextOwner:'source-intent',prepareStreamPresentation:referencePublication.prepare,publishStreamReceipt:referencePublication.publish,resources:runtimeResources.reference,dependencyScope:dependencyReadScope,prefetch:{enabled:true,foregroundDemand:speculationPressure},setChromosomeAssembly,setChromosomes,setStream:setLegacyStream,setLoadingTiles,fail,metadataRetryEpoch:chromosomeMetadataRetry,metadataOwnerToken:chromosomeMetadataToken,setMetadataStatus:setChromosomeMetadataStatus,readMetadataScope:()=>chromosomeMetadataScope.current});
  useWorkspacePlayback({playing,work,userId:user?.id,readPlaybackOwner:()=>({workspaceId:workRef.current?.id,userId:statusIdentity.current?.userId,historyIndex:committedDraftAcceptance.current?.historyIndex}),historyIndex,speed,state,playTimer,replayClock,setPlaying,setReplayView,setHistoryIndex});

  const sourceData=useMemo(()=>{
    if(historyIndex!==null)return state;
    const source=stream?.genome===state.genome&&stream?.chrom===state.chrom?stream:state;
    if(state.genome==='custom')return source;
    return {...source,tracks:[...(source===state?state.tracks||[]:[]),...evidence.contextTracks],optionalContextStatus:referenceCatalog.status==='ready'?evidence.contextTracks[0]?.status||evidence.contextResolution:referenceCatalog.status,optionalContextError:referenceCatalog.error||evidence.contextReason,optionalContextRetry:referenceCatalog.status==='failed'?referenceCatalog.retry:evidence.retry};
  },[historyIndex,state,stream,evidence.contextTracks,referenceCatalog.status,referenceCatalog.error,referenceCatalog.retry,evidence.contextResolution,evidence.contextReason,evidence.retry]);
  const transcriptSource = automaticResult?.source;
  const compatibleTranscript = work && !draftPending && historyIndex === null && automaticResult?.owner === work.id && transcriptSource?.domain === 'project' && transcriptSource.sequence === work.state.sequence && transcriptSource.revision === (work.state.sequenceRevision?.id || 'initial') && transcriptSource.start === work.state.start && transcriptSource.genome === work.state.genome && transcriptSource.chrom === work.state.chrom ? automaticResult.transcript : null;
  const evidenceProjection=useMemo(()=>({sourceData,state,historyIndex,draftPending,workspaceId:work?.id,analyses:sceneState.analyses,evidenceTracks:evidence.tracks,hasEvidenceIntent:evidence.hasIntent}),[sourceData,state,historyIndex,draftPending,work?.id,sceneState.analyses,evidence.tracks,evidence.hasIntent]);
  const [readAutomaticProjection]=useState(()=>createAutomaticProjectionReader(automaticPublisher));
  const undoSourceEvent=useMemo(()=>work?.events?.findLast(event=>event.type==='load'||event.type==='restore')?.id??null,[work?.events]);
  const undoLifetime=useMemo(()=>({workspaceId:work?.id,userId:user?.id,auth:authIdentity.current,generation:loadGeneration.current,historyIndex,sourceEvent:undoSourceEvent}),[work?.id,user?.id,authIdentity.current,loadGeneration.current,historyIndex,readOnlyProject,undoSourceEvent]);
  const editFeedback=useEditFeedback({owner:undoLifetime,acceptDraft:onEditorDraft,readContext:()=>{
    const current=workRef.current,actor=statusIdentity.current?.userId;
    if(!current||!actor||!undoLifetime.workspaceId||!undoLifetime.userId||authIdentity.current!==undoLifetime.auth||authIdentity.current.phase!=='verified'||actor!==undoLifetime.userId||current.id!==undoLifetime.workspaceId||loadGeneration.current!==undoLifetime.generation||committedDraftAcceptance.current?.historyIndex!==undoLifetime.historyIndex)return null;
    if((current.events.findLast(event=>event.type==='load'||event.type==='restore')?.id??null)!==undoLifetime.sourceEvent)return null;
    return {workspaceId:current.id,userId:actor,workspace:current,isLive:committedDraftAcceptance.current.historyIndex===null,canEdit:canDispatchWorkspaceRecovery()};
  }});
  const retainedUndo=useRetainedWorkspaceUndo({lifetime:undoLifetime,revision:work?.revision,
    captureSelectionIntent:()=>({selection:selectionIntent.capture(),strand:viewRef.current.strand||'+'}),
    isSelectionIntentCurrent:token=>selectionIntent.isCurrent(token.selection)&&(viewRef.current.strand||'+')===token.strand,
    restoreTarget:target=>{setRange(target.range);updateView({strand:target.strand});},
    readCanonical:()=>{
      const current=workRef.current,actor=statusIdentity.current?.userId;
      if(!current||!actor||!undoLifetime.userId||!undoLifetime.workspaceId||authIdentity.current!==undoLifetime.auth||authIdentity.current.phase!=='verified'||actor!==undoLifetime.userId||current.id!==undoLifetime.workspaceId||loadGeneration.current!==undoLifetime.generation||committedDraftAcceptance.current?.historyIndex!==undoLifetime.historyIndex)return null;
      if((current.events.findLast(event=>event.type==='load'||event.type==='restore')?.id??null)!==undoLifetime.sourceEvent)return null;
      return {workspaceId:current.id,userId:actor,owner:undoLifetime,initial:current.initial,events:current.events,revision:current.revision,state:current.state,isLive:committedDraftAcceptance.current.historyIndex===null,canEdit:canDispatchWorkspaceRecovery(),canDispatch:!isSyncPaused({workspaceId:current.id,userId:actor})&&navigator.onLine,hasPendingDraft:draftPending};
    },
    sendUndo:body=>{
      const current=workRef.current;
      const owns=()=>authIdentity.current===undoLifetime.auth&&authIdentity.current?.phase==='verified'&&statusIdentity.current?.userId===undoLifetime.userId&&workRef.current===current&&current?.id===undoLifetime.workspaceId&&loadGeneration.current===undoLifetime.generation&&committedDraftAcceptance.current?.historyIndex===null;
      if(!owns())throw new DOMException('Original retained undo owner retired.','AbortError');
      return publicationOwner.readRetainedUndoAction(current,body,{isCurrent:owns,readFollowing:()=>followingRef.current,retainUntilConsumed:true});
    },
    sendOperation:request=>{
      const current=workRef.current;
      const owns=()=>authIdentity.current===undoLifetime.auth&&authIdentity.current?.phase==='verified'&&statusIdentity.current?.userId===undoLifetime.userId&&request.userId===undoLifetime.userId&&request.workspaceId===undoLifetime.workspaceId&&workRef.current===current&&current?.id===undoLifetime.workspaceId&&loadGeneration.current===undoLifetime.generation&&committedDraftAcceptance.current?.historyIndex===null;
      if(!owns())throw new DOMException('Original recovery owner retired.','AbortError');
      return publicationOwner.readCurrentWorkspaceAction(current,{id:request.id,revision:request.revision,type:request.type,payload:request.payload},{isCurrent:owns,readFollowing:()=>followingRef.current,retainUntilConsumed:true});
    },
    accept:response=>{if(response.workspace)accept(response.workspace);},
    releaseResponse:response=>{if(response?.workspace)publicationOwner.finishSourceAction(response.workspace);},
    onState:result=>{if(result.message)setNotice(result.message);setRecoveryCount(recoveryJournal.list({workspaceId:undoLifetime.workspaceId,userId:undoLifetime.userId}).length,{workspaceId:undoLifetime.workspaceId,userId:undoLifetime.userId});}
  });
  const automaticData=useMemo(()=>readAutomaticProjection(evidenceProjection,automaticResult),[evidenceProjection,automaticResult,readAutomaticProjection]);
  const data=useMemo(()=>{
    const tracks=selectedPrimerTracks(primerPairSelection,automaticResult,{publisher:automaticPublisher,workspaceId:work?.id,historyIndex,draftPending});
    return tracks.length?{...automaticData,tracks:[...tracks,...automaticData.tracks]}:automaticData;
  },[automaticData,primerPairSelection,automaticResult,automaticPublisher,work?.id,historyIndex,draftPending]);
  const browsingOutsideProject = historyIndex === null && state.genome !== 'custom' &&
    (!state.sequence.length || shownView.center < state.start ||
      shownView.center >= state.start + state.sequence.length);
  const intendedEdit=editFeedback.intendedEdit?.draft===localDraft&&authPhase==='verified'&&historyIndex===null&&!readOnlyProject&&!browsingOutsideProject&&!state.browsingReference?editFeedback.intendedEdit:null;
  useAutomaticDraftContext({work,historyIndex,browsingOutsideProject,sourceData,draftPending,localDraft,automaticPublicationContext,automaticPublisher});
  const canOpenStream = historyIndex===null && !!stream && stream.genome===state.genome && stream.chrom===state.chrom && shownView.center>=stream.start && shownView.center<stream.end;
  const automaticInputScope=recordedPublishers?.optimization?.scope;
  const {family:jasparInputFamily}=useOwnedAutomaticInputFamily({scope:automaticInputScope,workspaceId:work?.id,owner:recordedAppOwner,enabled:!!work?.id});
  const {port:jasparAppPort}=useOwnedAutomaticJasparAppPort({governor:runtimeResources.governor,family:jasparInputFamily,scope:automaticInputScope,workspaceId:work?.id});
  const jasparInput={port:jasparAppPort,family:jasparInputFamily,scope:automaticInputScope,workspaceId:work?.id,owner:recordedAppOwner};
  const {family:automaticInputFamily}=useOwnedAutomaticInputFamily({scope:automaticInputScope,workspaceId:work?.id,owner:scientificTaskOwner,enabled:!!referencePublication.source&&browsingOutsideProject});
  const readAutomaticWorkspace=useCallback(()=>workRef.current,[]);
  const referenceInput=referencePublication.source&&browsingOutsideProject?{family:recordedDisplayCache?automaticInputFamily:null,scope:automaticInputScope,workspaceId:work?.id,root:referencePublication.source.receiver.readRoot(referencePublication.source.cell),owner:scientificTaskOwner,readWorkspace:readAutomaticWorkspace,readDisplay:readRecordedDisplay,displayFrameKey:readRecordedDisplayFrame()?.key}:undefined;
  useLayoutEffect(()=>{if(referenceInput?.family&&!referenceInput.root)referencePublication.source?.receiver.requestBody(referencePublication.source.cell);},[referenceInput?.family,referenceInput?.root,referencePublication.source]);
  const visibleReference=referencePublication.source?null:canOpenStream?referenceExcerpt(stream,shownView):null;
  const referencePreview=useReferenceStreamPreviewControl(referencePublication.source,{center:shownView.center,span:shownView.span,strand:activeStrand,enabled:dockOpen&&editorDockOpen&&(browsingOutsideProject||state.browsingReference)});
  useLayoutEffect(()=>{if(referencePublication.source&&(sceneLevel!=='sequence'||shownView.geneView||graphicsLost))referencePublication.source.receiver.acknowledgeUnusedScene(referencePublication.source.cell);},[referencePublication.source,sceneLevel,shownView.geneView,graphicsLost]);
  const matchingOverview = historyIndex === null && chromosomeOverview?.genome === state.genome && chromosomeOverview?.chrom === state.chrom ? chromosomeOverview : null;
  const trackData=useMemo(()=>projectOverviewTracks(data,{wideTrackView,matchingOverview,state}),[wideTrackView,matchingOverview,data,state.end]);
  const navigationLayerScope=useMemo(()=>({actor:user?.id,workspace:work?.id,session:authIdentity.current,generation:loadGeneration.current,history:historyIndex,head:work?.state}),[user?.id,work?.id,authIdentity.current,loadGeneration.current,historyIndex,work?.state]);
  const navigationLayerCurrent=useCallback(()=>authIdentity.current===navigationLayerScope.session&&authIdentity.current.phase==='verified'&&statusIdentity.current?.userId===navigationLayerScope.actor&&workRef.current?.id===navigationLayerScope.workspace&&workRef.current?.state===navigationLayerScope.head&&loadGeneration.current===navigationLayerScope.generation&&committedDraftAcceptance.current?.historyIndex===navigationLayerScope.history,[navigationLayerScope]);
  const automaticNavigationLayers=useNavigationLayerRegistration({owner:navigationLayerScope,isCurrent:navigationLayerCurrent});
  const viewportNavigationLayers=useNavigationLayerRegistration({owner:navigationLayerScope,isCurrent:navigationLayerCurrent});
  const navigationLayerReaders=useMemo(()=>({acquisition:evidence.navigationLayers,automatic:automaticNavigationLayers.reader,viewportInk:viewportNavigationLayers.reader,isCurrent:navigationLayerCurrent}),[evidence.navigationLayers,automaticNavigationLayers.reader,viewportNavigationLayers.reader,navigationLayerCurrent]);
  // Transcripts are prepared for a snapped, padded window so panning/zooming reuses them.
  const transcriptWindow=transcriptPreparationWindow(shownView.center,shownView.span);
  const transcriptScope=JSON.stringify([user?.id,work?.id,historyIndex,loadGeneration.current,state.genome,state.chrom,state.start,state.sequenceRevision?.id,transcriptWindow.min,transcriptWindow.max,activeStrand,sceneLevel,!!shownView.geneView]);
  // Staged activation: native custom and certified wide overview sources use
  // the real funded producer. Other origins keep their route until their source
  // constructors are integrated; no graph acquires authority by matching IDs.
  const fundedOverviewSource=useMemo(()=>matchingOverview&&overviewPublicationScope?{overview:matchingOverview,scope:overviewPublicationScope,replaceGenes:wideTrackView,appendGenes:!!shownView.geneView,isCurrent:()=>referenceAuthority.isCurrent()&&referenceIntent.isCurrent()}:undefined,[matchingOverview,overviewPublicationScope,wideTrackView,shownView.geneView,referenceAuthority,referenceIntent]);
  const nativeWorkspaceSource=!!publicationOwner?.readSupport(work),immediateFundedTranscriptOrigin=sceneLevel==='sequence'&&historyIndex===null&&!draftPending&&nativeWorkspaceSource&&((state.genome==='custom'&&!state.browsingReference&&sourceData===state&&state.tracks===work?.state.tracks&&!matchingOverview)||(!!fundedOverviewSource&&wideTrackView));
  const fundedTranscriptCandidate=immediateFundedTranscriptOrigin||(sceneLevel==='sequence'&&historyIndex===null&&!draftPending&&nativeWorkspaceSource&&state.genome!=='custom'&&!!overviewPublicationScope&&referenceCatalog.status==='ready');
  const fundedReferenceTracksEnabled=fundedTranscriptCandidate&&state.genome!=='custom';
  const fundedReferenceTrackGroups=useMemo(()=>!fundedReferenceTracksEnabled?[]:[{tracks:evidence.contextSourceTracks,scope:overviewPublicationScope,readState:()=>state,isCurrent:()=>referenceAuthority.isCurrent()&&referenceIntent.isCurrent()},...(evidence.hasIntent?[{tracks:evidence.sourceTracks,scope:overviewPublicationScope,readState:()=>state,isCurrent:()=>referenceAuthority.isCurrent()&&referenceIntent.isCurrent()}]:[])],[fundedReferenceTracksEnabled,fundedReferenceTracksEnabled?state:null,fundedReferenceTracksEnabled?evidence.contextSourceTracks:null,fundedReferenceTracksEnabled?evidence.sourceTracks:null,fundedReferenceTracksEnabled?evidence.hasIntent:null,fundedReferenceTracksEnabled?overviewPublicationScope:null,fundedReferenceTracksEnabled?referenceAuthority:null,fundedReferenceTracksEnabled?referenceIntent:null]);
  // Custom gene source membership changes with the document or actual analysis
  // publication, independently of viewport-only evidence array replacements.
  const fundedTranscriptPlan=useMemo(()=>trackData.tracks,[work?.state,state,stream,automaticResult,sceneState.analyses,draftPending,sourceData===state,matchingOverview,wideTrackView,state.genome==='custom'?null:evidence.contextTracks,state.genome==='custom'?null:evidence.tracks,state.genome==='custom'?null:evidence.hasIntent]);
  const includeWorkingTranscripts=state.tracks===work?.state.tracks&&!(stream?.genome===state.genome&&stream?.chrom===state.chrom);
  const canonicalTranscripts=useOwnedWorkspaceCanonical({workspace:work,publicationOwner,referenceTrackGroups:fundedReferenceTrackGroups,includeWorking:includeWorkingTranscripts,overviewSource:fundedOverviewSource,projectionTracks:fundedTranscriptPlan,enabled:fundedTranscriptCandidate,min:shownView.center-shownView.span/2,max:shownView.center+shownView.span/2,padWindow:true});
  // Known native routes stay pending/unavailable until actual source admission.
  // Reminting or a resource failure must not bypass the funded constructor.
  // Unrecognized origins retain their existing staged route.
  const fundedTranscriptOrigin=fundedTranscriptCandidate;
  const preparedTranscripts=useOwnedTranscriptPresentation({canonical:canonicalTranscripts,selected,geneView:!!shownView.geneView,enabled:fundedTranscriptOrigin});
  const legacyTranscriptModels=useMemo(()=>!fundedTranscriptOrigin&&sceneLevel==='sequence'?transcriptContextModels(trackData.tracks,{min:shownView.center-shownView.span/2,max:shownView.center+shownView.span/2,overlays:state.overlays,overview:shownView.geneView?matchingOverview:null}):[],[fundedTranscriptOrigin,trackData.tracks,state.overlays,shownView.center,shownView.span,shownView.geneView,matchingOverview,sceneLevel]);
  const transcriptModels=fundedTranscriptOrigin?preparedTranscripts.models:legacyTranscriptModels,transcriptPreparation=fundedTranscriptOrigin?preparedTranscripts:undefined;
  const transcriptPresentation=useTranscriptContextReport([transcriptScope,transcriptModels]);
  const workingGeneStyles=useOwnedWorkingGeneStyles({catalogue:canonicalTranscripts.catalogue,overviewSource:workingGeneOverviewSource,enabled:state.genome==='custom'&&fundedTranscriptOrigin&&ownedWorkingOverviewCandidate});
  const annotationAnchor = { genome: state.genome, chrom: state.chrom, sceneLevel, center: shownView.center, span: shownView.span };
  async function openInspectedFeature(){
    if(annotationInspection)return;
    if(historyIndex!==null){setNotice('Return to the current revision before opening a sequence.');return;}
    if(draftPending){setNotice('Apply or discard the current sequence draft before opening a feature sequence.');return;}
    if(navigationPreviewRef.current){setNotice('Wait for the current navigation to finish before opening a feature sequence.');return;}
    const context=resolveFeatureContext(selected,state);
    if(context.status!=='available'){setNotice(context.reason);return;}
    const {genome,chrom,start,end}=context;
    if(end-start>100000){setNotice('Open a feature interval of at most 100,000 bases.');return;}
    if(!context.external){
      const working=workRef.current.state;
      if(genome!==working.genome||chrom!==working.chrom||start<working.start||end>working.start+working.sequence.length){setNotice('This feature has no available local working sequence or declared external reference.');return;}
      frameWorkingDNA({center:(start+end)/2,span:Math.max(12,end-start),sceneLevel:'sequence',geneView:false,camera:null},{restoreTarget:false});setDockOpen(true);return;
    }
    await loadRegion(genome,chrom,start,end,Math.max(12,end-start));
  }
  async function frameGene() {
    if(historyIndex!==null){setNotice('Return to the current revision before navigating to a gene.');return;}
    const candidates = (trackData.tracks || []).filter(track => track.kind === "genes").flatMap(track => track.features || []);
    const chosen = selected?.kind?.toLowerCase().includes("gene") ? selected : candidates.find(gene => gene.start <= shownView.center && gene.end >= shownView.center) ||
      candidates.slice().sort((a, b) => Math.abs((a.start + a.end) / 2 - shownView.center) - Math.abs((b.start + b.end) / 2 - shownView.center))[0];
    if (!chosen) { setNotice("No annotated gene is loaded here. Search for a gene or open a gene annotation track first."); return; }
    const context=resolveFeatureContext(chosen,state);
    if(context.status!=='available'){setNotice(context.reason);return;}
    const {genome,chrom,start,end}=context;
    const patch={center:(start+end)/2,span:Math.max(72,(end-start)*1.2),sceneLevel:'sequence',geneView:true,camera:null};
    if(genome!==state.genome||chrom!==state.chrom){
      const owner=workRef.current?.id,actor=user?.id,generation=loadGeneration.current+1;
      try{await navigate({...chosen,genome,chrom,start,end},{viewPatch:patch});}
      catch(error){if(workRef.current?.id===owner&&statusIdentity.current?.userId===actor&&loadGeneration.current===generation&&committedDraftAcceptance.current?.historyIndex===historyIndex)fail(error.message);}
    }else updateView(patch);
  }
  const exactToolsAvailability=exactToolAvailability({verified:!!user?.id&&authPhase==='verified'&&authIdentity.current.phase==='verified'&&authIdentity.current.userId===user.id&&statusIdentity.current?.userId===user.id,workspaceId:work?.id,historyIndex,navigationPending:!!navigationPreview,browsingReference:state.browsingReference===true,viewer:!!viewerProject});
  const {selectFeature,sceneSelectFeature,placePin,chooseTool:chooseAnnotationTool,selectRange,selectIntervals,selectGraphicalIntervals,annotate,prepareExactRange,previewExactRange,annotateExact,reconcileExactSelections,exactSelectionToken}=createWorkspaceAnnotationCommands({historyIndex,state,work,user,activeStrand,interactionMode,preparedNote,color,range,annotation,annotationFormIntent,shownView,socket,workRef,statusIdentity,committedDraftAcceptance,loadGeneration,selectionIntent,exactSelectionScope:scientificTaskOwner,captureModalSession,isCurrentModalSession,action,setSelected,setPropertiesOpen,setRange,setEditSequence,setNoteEditor,setNotice,setNumericPinBoundary,setInteractionMode,setContextMenu,setLensOpen,setFocusToken,setAnnotation,isCurrentInteraction:()=>committedSceneCardLifetime.current===sceneCardLifetime});
  const chooseTool=mode=>{if(mode==='select')resetHeadOn();chooseAnnotationTool(mode);};
  const sceneCardLifetime=useMemo(()=>({}),[work?.id,user?.id,historyIndex]);
  const committedSceneCardLifetime=useRef(null);
  useLayoutEffect(()=>{committedSceneCardLifetime.current=sceneCardLifetime;return()=>{if(committedSceneCardLifetime.current===sceneCardLifetime)committedSceneCardLifetime.current=null;};},[sceneCardLifetime]);
  const originalsOwner=useMemo(()=>({}),[surfaceSession,surfaceActor,surfaceWorkspace,surfaceGeneration,historyIndex]);
  const committedOriginalSelection=useRef(null);
  useInsertionEffect(()=>{const entry={selected};committedOriginalSelection.current=entry;return()=>{if(committedOriginalSelection.current===entry)committedOriginalSelection.current=null;};},[selected]);
  const originalRecordsScope=useOriginalRecordsScope({owner:originalsOwner,work,historyIndex,selected,selectionIntent,
    readWork:()=>workRef.current,readHistory:()=>committedDraftAcceptance.current?.historyIndex,readSelected:()=>committedOriginalSelection.current?.selected,
    isCurrent:()=>authIdentity.current===surfaceSession&&authIdentity.current.phase==='verified'&&surfaceSession.userId===surfaceActor&&statusIdentity.current?.userId===surfaceActor&&workRef.current?.id===surfaceWorkspace&&loadGeneration.current===surfaceGeneration&&committedDraftAcceptance.current?.historyIndex===historyIndex});
  const sceneCardContext=useMemo(()=>({workspaceId:work?.id,userId:user?.id,historyIndex,generation:loadGeneration.current,documentState:inspectionDocument,headState:work?.state}),[work?.id,user?.id,historyIndex,inspectionDocument,work?.state,loadGeneration.current,state.genome,state.chrom,state.start]);
  const committedSceneCardContext=useRef(null);
  useLayoutEffect(()=>{committedSceneCardContext.current=sceneCardContext;return()=>{if(committedSceneCardContext.current===sceneCardContext)committedSceneCardContext.current=null;};},[sceneCardContext]);
  function readSceneCardContext(){
    if(committedSceneCardContext.current!==sceneCardContext||authIdentity.current.phase!=='verified'||workRef.current?.id!==sceneCardContext.workspaceId||statusIdentity.current?.userId!==sceneCardContext.userId||committedDraftAcceptance.current?.historyIndex!==sceneCardContext.historyIndex||loadGeneration.current!==sceneCardContext.generation||workRef.current?.state!==sceneCardContext.headState)return null;
    return sceneCardContext;
  }
  async function focusSceneRecord(feature,{resolveSaved=false}={}) {
    if(!readSceneCardContext())return;
    const saved=resolveSaved?savedAnnotationCard(feature,{workspaceId:workRef.current?.id,documentState:committedDraftAcceptance.current?.historyIndex===null?workRef.current?.state:inspectionDocument}):null;
    if(saved){if(!saved.focusTarget)return fail(saved.status);feature=saved.focusTarget;}
    return evidenceRecordCommands.focus(feature,{recordedTarget:!resolveSaved});
  }
  function showInspectedProject(){
    if(historyIndex!==null||annotationInspection?.status!=='active'||!annotationInspection.localTarget)return;
    const target=annotationInspection.localTarget;
    // Framing is not selection: a stable annotation may have disjoint covered
    // pieces after editing. Never select its intervening context as annotation.
    setLensOpen(false);
    // Use the canonical construct's view directly: updateView still closes
    // over the previously browsed chromosome until React commits this handoff.
    frameWorkingDNA({center:(target.absoluteStart+target.absoluteEnd)/2,span:Math.max(36,(target.end-target.start)*1.3),sceneLevel:'sequence',geneView:false,camera:null},{restoreTarget:false});
  }
  async function browseInspectedReference(){
    if(historyIndex!==null||annotationInspection?.status!=='active'||!annotationInspection.referenceTarget)return;
    const target=annotationInspection.referenceTarget;
    try{await navigate({genome:target.assembly,chrom:target.contig,start:target.start,end:target.end},{preserveSelection:true});}catch(error){fail(error.message);}
  }
  function openLens() {
    setLensOpen(true); setFocusToken(value => value + 1);
    if (shownView.span > 180) updateView({ center: state.start + (range.start + range.end) / 2, span: 36, sceneLevel: "sequence", geneView: false, camera: null });
  }
  const {readConflictAttempt,reconcileConflictAttempts,subscribeConflictAttempts,conflictAttemptsSnapshot,undo,previewRestore,restorePreviewCurrent,confirmVersionRestore,resolvePreservedConflict,preparePreservedConflict,applyPreparedConflict,saveNamedVersion,selectNamedVersion}=createWorkspaceRevisionCommands({historyIndex,readOnlyProject,work,user,state,range,bookmarkName,bookmarkNameIntent,restorePreview,workRef,statusIdentity,loadGeneration,committedDraftAcceptance,navigationPreviewRef,isCurrentInteraction:()=>committedSceneCardLifetime.current===sceneCardLifetime,retainedUndo,publicationOwner,readFollowing:()=>followingRef.current,queue,accept,action,onRestoreAccepted:restored=>{
    clearTimeout(viewTimer.current);gestureSamples.current=[];viewDirty.current=false;
    viewRef.current=restored.state.view;setView(restored.state.view);setReplayView(null);
    setLocalBrowse(null);setStream(null);setSelected(null);setRange({start:0,end:Math.min(1,restored.state.sequence.length)});setLensOpen(false);
  },captureModalSession,isCurrentModalSession,selectionIntent,exactSelectionScope:scientificTaskOwner,conflictAttempts,conflictReferences,setNotice,fail,setPlaying,setModal,setRestorePreview,setHistoryIndex,setBookmarkName});
  useLayoutEffect(()=>{if(conflictReviewScope.isReadCurrent(conflictReviewScope.owner))reconcileConflictAttempts();},[work,conflictReviewScope,conflictReferences]);
  const {editDNA,applyEdit,prepareAdvancedEdit,applyPreparedEdit}=createWorkspaceDraftCommands({state,work,user,workRef,recoveryRetry,action,range,editSequence,setNotice,fail,strand:activeStrand,onEditorDraft:editFeedback.acceptDraft,onEditFeedback:editFeedback.publish,onEditNotIssued:editFeedback.markNotIssued,readEditEvidence:editFeedback.readEvidence,selectionIntent,exactSelectionScope:scientificTaskOwner,onEditFeedbackUnavailable:()=>editFeedback.dismiss(editFeedback.descriptor?.operationId)});
  function deleteSelectedWindow(){
    if(selectionDeletionIntent.current)return true;
    if(!work||historyIndex!==null||readOnlyProject||busy||draftPending||bulkEditPreview||modal||contextMenu||navigationPreviewRef.current||state.browsingReference||state.selection?.kind==='interval-set'||range.end<=range.start)return false;
    const target=selected?.kind==='Selection'?sceneTypingTarget({work,userId:user.id,selected,range,strand:activeStrand}):null;
    if(!target||target.start!==range.start||target.end!==range.end)return false;
    const preview={id:crypto.randomUUID(),workspaceId:work.id,userId:user.id,start:range.start,end:range.end};
    selectionDeletionIntent.current=preview;
    setSelectionDeletion(preview);
    setNotice(`Deleting ${range.end-range.start} selected base${range.end-range.start===1?'':'s'}…`);
    selectionDeletionTimer.current=globalThis.setTimeout(async()=>{
      const current=workRef.current;
      if(current?.id!==preview.workspaceId||statusIdentity.current?.userId!==preview.userId){if(selectionDeletionIntent.current===preview)selectionDeletionIntent.current=null;setSelectionDeletion(value=>value?.id===preview.id?null:value);return;}
      const expectedSequence=current.state.sequence.slice(0,preview.start)+current.state.sequence.slice(preview.end);
      try{
        await applyEdit('delete');
        const accepted=workRef.current;
        if(accepted?.id===preview.workspaceId&&statusIdentity.current?.userId===preview.userId&&accepted.state.sequence===expectedSequence){
          const boundary=Math.min(preview.start,accepted.state.sequence.length);
          setSelected(null);setRange({start:boundary,end:boundary});setEditSequence('');setLensOpen(false);setSelectionWindowHidden(true);
        }
      }
      catch(error){fail(error?.message||String(error));}
      finally{if(selectionDeletionIntent.current===preview)selectionDeletionIntent.current=null;setSelectionDeletion(value=>value?.id===preview.id?null:value);}
    },shownView.reducedMotion||systemReducedMotion?80:700);
    return true;
  }
  useEffect(()=>()=>{if(selectionDeletionTimer.current!==null)globalThis.clearTimeout(selectionDeletionTimer.current);selectionDeletionIntent.current=null;},[]);
  const {recordAnalysis,applySequenceProposal,scientificToolError,focusAnalysisResult,inspectRun,showGuides}=createWorkspaceScience({work,user,state,historyIndex,readCommittedHistory:()=>committedDraftAcceptance.current?.historyIndex,readOnlyProject,draftPending,actionStatus,workRef,statusIdentity,authIdentity,loadGeneration,isCurrentModalSession,action,editDNA,frameWorkingDNA,navigate,loadRegion,activatePanel,setActiveAnalysis,setRunSnapshotInspection,setReplayView,setPanel,setMenuOpen,setContextMenu,setNotice,fail});
  const savedRegionOriginal=useMemo(()=>createSavedRegionCopyOriginal({store:workspaceFieldStore,actor:surfaceActor,workspaceId:surfaceWorkspace}),[surfaceActor,surfaceWorkspace,conflictActorEpoch]);
  useSyncExternalStore(savedRegionOriginal.subscribe,savedRegionOriginal.snapshot,savedRegionOriginal.snapshot);
  const savedRegionSourceGuard=useMemo(()=>createSettingsSourceGuard(work),[work]);
  const savedRegionScope=useSavedRegionScope({work,documentState:inspectionDocument,historyIndex,original:savedRegionOriginal,
    isCurrent:()=>!!surfaceActor&&!modal&&!tutorialOpen&&!noteEditor&&authIdentity.current===surfaceSession&&surfaceSession.phase==='verified'&&surfaceSession.userId===surfaceActor&&statusIdentity.current?.userId===surfaceActor&&workRef.current===work&&(work?.owner===surfaceActor||['editor','viewer'].includes(work?.roles?.[surfaceActor]))&&savedRegionSourceGuard(workRef.current)&&loadGeneration.current===surfaceGeneration&&committedDraftAcceptance.current?.historyIndex===historyIndex});
  function frameSavedAnnotationRegion(index,region){
    if(!savedRegionScope.isCurrent(index,region)||!savedRegionScope.readAvailability(index,region).canFrame||!savedRegionScope.isCurrent(index,region))return;
    frameWorkingDNA({center:region.start+region.sequence.length/2,span:Math.max(36,region.sequence.length*1.3),sceneLevel:'sequence',geneView:false,camera:null});
  }
  const {documentInputIntent,copyDocument,copySavedAnnotationRegion,publishSimulation,openSequenceProposal,importData,newDocument}=createWorkspaceCreation({work,user,historyIndex,newName,readNewSequencePreview:()=>newSequencePreview,documentSubmissionRef,statusIdentity,workRef,loadGeneration,navigationPreviewRef,viewTimer,gestureSamples,isCurrentModalSession,captureModalSession,finishNavigation,setDocumentSubmission,setNotice,setModal,fetchWorkspaceList,accept,setHistoryIndex,setPlaying,setActiveAnalysis,activatePanel,fail,savedRegionOriginal,publicationOwner,readSavedWorkspace,reloadImportedWorkspace:(receipt,guard)=>reloadDurableImport(receipt,{...guard,actorId:statusIdentity.current?.userId,notice:setNotice,retireResumeWriter:()=>documentResumeWriter.current?.(),hasVolatileWork:()=>!!activeDockDraft()||hasPendingWorkingDraft(localDraft,workRef.current)||viewDirty.current||submittedActions.current.pending>0||recoveryJournal.list({userId:statusIdentity.current?.userId}).length>0||workspaceFieldStore.hasVolatileUserWork()})});
  const scientificInputIntent=(...args)=>{
    const current=recordedAppIntent.current;
    if(current?.owner===recordedAppOwner&&referenceAuthority.isCurrent()){current.intent=Symbol('recorded App intent');privateAppInspections?.optimization.cancelPending();privateAppInspections?.research.cancelPending();}
    return documentInputIntent(...args);
  };

  async function exportWorkspaceArchive() {
    const isCurrent=()=>authIdentity.current===commandSession&&isCommandOwnerCurrent()&&workRef.current===work;
    try {
      if(!isCurrent())return;
      const capturedAutomatic=captureAutomaticEvidence(automaticPublisher,work.id,evidenceProjection,{wideTrackView,matchingOverview,state});
      const bundle=await prepareWorkspaceArchiveBundle({work,viewedState:state,historyIndex,draft:localDraft,automatic:capturedAutomatic,readStructures:(id,options)=>api(`/workspaces/${id}/structure-evidence`,undefined,options),isCurrent});
      if(!isCurrent())return;
      download("biolens-workspace.json", serializeProjectArchive(bundle));
      setNotice("Archive exported with recorded inputs/results, coverage snapshots and checksums. External files are listed, not downloaded; unsaved drafts remain unapplied.");
    } catch (error) { if(isCurrent())fail(error.message); }
  }
  async function searchGenome(e) {
    e?.preventDefault();
    if(searchComposition.current||e?.nativeEvent?.isComposing)return;
    if(suggestionIndex>=0&&matches[suggestionIndex]){navigate(matches[suggestionIndex]);return;}
    const epoch=++searchEpoch.current;
    setSearchOutcome(null);
    const preview=locationPreview(search,chromosomeAssembly===state.genome?chromosomes:[],state);
    if(preview){setMatches(preview);setSearching(false);const issue=locationPreviewIssue(search,chromosomeAssembly===state.genome?chromosomes:[],state);if(issue)setSearchOutcome({status:'invalid',query:search.trim(),assembly:state.genome,...issue});return;}
    if(state.genome==='custom'){
      const start=state.start,end=typeof state.sequence==='string'?start+state.sequence.length:null;
      setSearching(false);setSearchOutcome({status:'unsupported',query:search.trim(),assembly:state.genome,chrom:state.chrom,...(Number.isSafeInteger(start)&&start>=0&&Number.isSafeInteger(end)&&end>start?{start,size:end}:{})});return;
    }
    setSearching(true);
    setSearchOutcome({status:'pending',query:search.trim(),assembly:state.genome});
    try {
      const results=await api(
          "/genome/" + state.genome + "/search?q=" + encodeURIComponent(search),
        );
      if(epoch===searchEpoch.current){setMatches(results);setSearchOutcome({status:results.length?'ready':'empty',query:search.trim(),assembly:state.genome});}
    } catch (e) {
      if(epoch===searchEpoch.current){setSearchOutcome({status:'failed',query:search.trim(),assembly:state.genome,error:e.message});fail(e.message);}
    } finally {
      if(epoch===searchEpoch.current)setSearching(false);
    }
  }
  async function signIn(e) {
    e.preventDefault();
    await runAccountMutation(authMode,auth);
  }
  async function signOut(){await runAccountMutation('logout',{});}
  function accountPreparationOwnerCurrent(owner){
    return !!owner&&authIdentity.current===owner&&owner.phase==='verified'&&
      (owner.userId??null)===(user?.id??null)&&
      (statusIdentity.current?.userId??null)===(user?.id??null);
  }
  function changeAuthField(field,value,expected){
    if(expected!==undefined){
      const owner=authIdentity.current,previousSession=captureModalSession();
      if(expected?.owner!==owner||expected.session!==previousSession||!accountPreparationOwnerCurrent(owner)||!isCurrentModalSession(previousSession)||!accountPreparationOwnerCurrent(owner))return null;
      setModal(previous=>previous);
      const session=captureModalSession();
      if(!accountPreparationOwnerCurrent(owner)||!isCurrentModalSession(session))return null;
      setAuth(previous=>({...previous,[field]:value}));
      if(!accountPreparationOwnerCurrent(owner)||!isCurrentModalSession(session)||!accountPreparationOwnerCurrent(owner))return null;
      return {owner,previousSession,session};
    }
    setModal(previous=>previous);
    setAuth(previous=>({...previous,[field]:value}));
  }
  function changeAuthMode(mode,expected){
    if(expected!==undefined){
      const owner=authIdentity.current,previousSession=captureModalSession();
      if(expected?.owner!==owner||expected.session!==previousSession||!accountPreparationOwnerCurrent(owner)||!isCurrentModalSession(previousSession)||!accountPreparationOwnerCurrent(owner))return null;
      setModal(previous=>previous);
      const session=captureModalSession();
      if(!accountPreparationOwnerCurrent(owner)||!isCurrentModalSession(session))return null;
      setAuthMode(mode);
      if(!accountPreparationOwnerCurrent(owner)||!isCurrentModalSession(session)||!accountPreparationOwnerCurrent(owner))return null;
      return {owner,previousSession,session};
    }
    setModal(previous=>previous);setAuthMode(mode);
  }
  async function changeWorkspace(event){
    const target=event.target.value,actor=user?.id,auth=authIdentity.current,ownerWorkspaceId=workRef.current?.id;
    if(!actor||statusIdentity.current?.userId!==actor)return;
    setPlaying(false);
    const generation=++loadGeneration.current;
    // Invalidate invitation/modal completions at intent, not after the GET.
    setModal(value=>value);
    invalidateModalOwner(actor,target);
    const onDocumentHandoff=()=>{
      const current=workRef.current;
      if(authIdentity.current!==auth||generation!==loadGeneration.current||statusIdentity.current?.userId!==actor||current?.id!==ownerWorkspaceId)return;
      reloadWorkspaceChoice(target,{actorId:actor,listedWorkspaces:workspaces,oldWorkspaceId:current.id,oldRevision:current.revision,
        isCurrent:()=>authIdentity.current===auth&&auth?.phase==='verified'&&auth.userId===actor&&statusIdentity.current?.userId===actor&&workRef.current===current&&loadGeneration.current===generation,
        hasVolatileWork:()=>!!activeDockDraft()||hasPendingWorkingDraft(localDraft,workRef.current)||viewDirty.current||submittedActions.current.pending>0||recoveryJournal.list({userId:actor}).length>0||workspaceFieldStore.hasVolatileUserWork(),
        retireResumeWriter:()=>documentResumeWriter.current?.(),notice:setNotice});
    };
    const result=await readSavedWorkspace({workspaceId:target,ownerWorkspaceId:workRef.current?.id,userId:actor,generation,reason:'workspace-choice',onDocumentHandoff,apply:(next,{explicitReadRetry})=>{if(explicitReadRetry&&workRef.current?.id!==next.id)pauseReadRetryRecovery({workspaceId:next.id,userId:actor});setHistoryIndex(null);if(explicitReadRetry)accept(next,{readOnlyRefresh:true});else accept(next);setStream(null);}});
    if(result.status==='unavailable'&&generation===loadGeneration.current&&statusIdentity.current?.userId===actor)fail(result.error.message);
  }
  async function share(replace=false) {
    const current=workRef.current,actor=user?.id,generation=loadGeneration.current;
    if(replace===true&&inviteFlight.current)return;
    // The canonical modal intent invalidates an older invitation request even
    // when neither request has opened a dialog yet.
    if(replace===true)setModal(value=>value);
    else {setModal('share');setInvite('');setInviteEffectiveRole(null);}
    const session=captureModalSession();
    const flight={session};inviteFlight.current=flight;setInviteStatus('pending');
    const isCurrent=()=>isCurrentModalSession(session)&&loadGeneration.current===generation&&workRef.current?.id===current?.id&&statusIdentity.current?.userId===actor;
    try {
      if(current?.owner!==actor)throw new Error('Only the project owner can change invitations.');
      const r = await api("/workspaces/" + current.id + "/invite", replace===true?{ role: inviteRole }:undefined);
      if(!isCurrent())return;
      if(r.role!=='viewer'&&r.role!=='editor')throw new Error('Invitation role could not be verified. Read the invitation again.');
      setInvite(r.invite?location.origin + "/?invite=" + r.invite:'');
      setInviteEffectiveRole(r.invite?r.role:null);
      if(replace!==true)setInviteRole(r.role);
      setInviteStatus('ready');
    } catch (e) {
      if(isCurrent()){setInviteStatus('failed');fail(e.message);}
    } finally {if(inviteFlight.current===flight)inviteFlight.current=null;}
  }
  async function browseTracks() {
    setModal("tracks");
  }
  async function openStream() {
    if(referencePublication.source&&!referencePublication.source.receiver.readMetadata(referencePublication.source.cell))return;
    if (!canOpenStream || navigationPreview || historyIndex!==null) return;
    stopFollowing();
    try { await loadRegion(stream.genome,stream.chrom,stream.start,stream.end,shownView.span); setStream(null); }
    catch(error) { fail(error.message); }
  }
  const nav = [
    ["explore", BookOpen, "Genome browser"],
    ["edit", Scissors, "Sequence editor"],
    ["analysis", FlaskConical, "Optimization studio"],
    ["training", BrainCircuit, "Models"],
    ["alphafold", Dna, "AlphaFold"],
    ["research", LineChart, "Research prototypes"],
    ["history", History, "Version history"],
  ];
  function activatePanel(id) {
    if(!ordinarySurfaces.activate(workspacePanelSurface(id)))return;
    retireScientificDestination(true);
    if(documentSubmissionRef.current)setModal(value=>value);
    setPanel(id);
    setMenuOpen(false);
    setContextMenu(null);
    if (id === "edit") setDockOpen(true);
    if (id === "history" && historyIndex !== null) showHistoryFilterPanel();
    if (id !== "history") {
      setHistoryIndex(null);
      setPlaying(false);
    }
    if (historyIndex === null || id !== "history")
      action("view", { panel: id }, true).catch(() => {});
  }
  function readSketchSubmissionEvidence(identity){
    if(workRef.current?.id!==identity.workspaceId||statusIdentity.current?.userId!==identity.userId)return null;
    return {workspaceId:identity.workspaceId,events:workRef.current.events,journalEntries:recoveryJournal.list(identity)};
  }
  function readMotifAnnotationContext(expected){
    const current=workRef.current,actor=statusIdentity.current?.userId;
    return current&&actor?{workspaceId:current.id,userId:actor,generation:loadGeneration.current,historyIndex:committedDraftAcceptance.current?.historyIndex,sourceKey:motifAnnotationSourceKey(current.state),state:current.state,revision:current.revision,session:captureModalSession(),currentIntent:!expected||isCurrentModalSession(expected.session),canAnnotate:canDispatchWorkspaceRecovery()}:null;
  }
  function openSketchRecovery(){
    if(workRef.current?.id===work?.id&&statusIdentity.current?.userId===user?.id)setModal('conflicts');
  }
  const preparedAnnotationSubmitter=createPreparedAnnotationSubmitter({work,user,historyIndex,workRef,statusIdentity,loadGeneration,navigationPreviewRef,readCommittedHistory:()=>committedDraftAcceptance.current?.historyIndex,readJournalEntries:identity=>recoveryJournal.list(identity),isCurrentInteraction:()=>committedSceneCardLifetime.current===sceneCardLifetime&&authIdentity.current.phase==='verified',action});
  const submitPreparedAnnotation=(...args)=>{stopFollowing();return preparedAnnotationSubmitter(...args);};
  function dismissWorkspaceTransient(event){
    if(!ordinarySurfaces.isCurrent()||event.ctrlKey||event.metaKey||event.altKey||keyboardTextOwnsEvent(event.target))return false;
    if(contextMenu){setContextMenu(null);return true;}
    const menus=[...(ordinarySurfaces.root()?.querySelectorAll('.studio-menu[open]')||[])].filter(item=>item.isConnected&&!item.closest('[hidden],[inert]')&&item.getClientRects().length),menu=menus.find(item=>item.contains(event.target))||menus.at(-1);
    if(menu){menu.open=false;menu.querySelector?.('summary')?.focus();return true;}
    // A note editor owns save/review and persistence failure. Its explicit Close
    // command performs the existing save path; global Escape must not bypass it.
    if(noteEditor)return false;
    if(lensOpen||advancedEditing){if(busy||draftPending)return false;if(lensOpen)setLensOpen(false);else setAdvancedEditing(false);return true;}
    if(!['orbit','select'].includes(interactionMode)){if(busy)return false;setInteractionMode('orbit');return true;}
    const surface=event.target?.closest?.('[data-ordinary-surface]')?.getAttribute('data-ordinary-surface');
    return ordinarySurfaces.dismiss(surface);
  }
  useWorkspaceKeyboard({rootRef:workspaceRoot,toolOpen,historyIndex,work,user,readOnlyProject,state,range,runSnapshotInspection,modal,authIdentity,setContextMenu,setModal,setAutomationOpen,setMenuOpen,setPropertiesOpen,setAdvancedEditing,setLensOpen,setInteractionMode,setNoteEditor,activatePanel,undo,frameOpenedDNA,onFrameSelection:()=>frameSelection(),onDeleteSelection:typeof deleteSelectedWindow==='function'?deleteSelectedWindow:undefined,onDismissTransient:dismissWorkspaceTransient});
  const historyTarget = useMemo(()=>shownPanel==='history'?historyComparisonTarget(work,localDraft,historyIndex):{sequence:work?.state.sequence,isDraft:false},[work,localDraft,historyIndex,shownPanel]);
  const diff = useMemo(() => {
    return visibleHistoryDiff({work,sequence:historyTarget.sequence,fromRevision:diffFrom,shownPanel,historyIndex},{replay,diffChars});
  }, [work, historyTarget.sequence, diffFrom,shownPanel,historyIndex]);
  const newSequencePreview=useMemo(()=>{
    try{
      const fasta=newSequence.trimStart().startsWith('>');
      const records=fasta?parseImport(newSequence,{format:'fasta'}).sequences:[{id:'sequence',sequence:newSequence.replace(/\s/g,'').toUpperCase()}];
      for(const record of records)applyAction(initialState(),{type:'load',payload:{...record,genome:'custom',chrom:record.id,start:0}});
      return {records,fasta};
    }catch(error){return {records:[],error:error.message};}
  },[newSequence]);
  const documentCreationPending=!!documentSubmission&&documentSubmission.actor===statusIdentity.current?.userId&&documentSubmission.workspaceId===workRef.current?.id&&documentSubmission.generation===loadGeneration.current&&isCurrentModalSession(documentSubmission.session);
  const accountDialog=modal === "auth" && <AccountDialog guest={user?.guest??true} userName={user?.name||''} mode={authMode} name={auth.name} email={auth.email} password={auth.password}
    accountOwner={authIdentity.current} isCurrentAccountOwner={accountPreparationOwnerCurrent} captureModalSession={captureModalSession} isCurrentModalSession={isCurrentModalSession}
    pending={authPhase==='pending'} sessionUnknown={authPhase==='unknown'} sessionMessage={authPhase==='pending'?'Verifying browser session. Other account changes are paused.':authPhase==='unknown'?`Browser session unknown. Editing is paused. ${authSessionError}`:authSessionError}
    onRetrySession={retrySessionCheck} onClose={()=>setModal(null)} onSignOut={signOut} onModeChange={changeAuthMode} onSubmit={signIn}
    onNameChange={(e,expected)=>changeAuthField('name',e.target.value,expected)} onEmailChange={(e,expected)=>changeAuthField('email',e.target.value,expected)} onPasswordChange={(e,expected)=>changeAuthField('password',e.target.value,expected)}/>;
  const [sceneTyping,setSceneTyping]=useState(null),[sceneTypingController]=useState(()=>createSceneTypingHandoff(setSceneTyping));
  useLayoutEffect(()=>{sceneTypingController.reconcile();});
  const commandAnalysisState=historyIndex===null?work?.state:state;
  const [commandDesignKind,setCommandDesignKind]=useWorkspaceField(work?.id,historicalPanelScope('optimization',historyIndex!==null,historyIndex,commandAnalysisState?.analyses||[]),'kind',(historyIndex!==null?commandAnalysisState?.analyses?.findLast(record=>tools.some(([id])=>record.kind===id))?.kind:null)||'crispr');
  const [commandResearchKind,setCommandResearchKind]=useWorkspaceField(work?.id,historicalPanelScope('research',historyIndex!==null,historyIndex,commandAnalysisState?.researchRuns||[]),'kind',(historyIndex!==null?commandAnalysisState?.researchRuns?.findLast(record=>researchProjects.some(([id])=>record.kind===id))?.kind:null)||'rare');
  const menuCallbacks={
    onWorkspaceMenu:()=>setModal('workspace-menu'),onSettings:()=>{setShellMenuQuery('settings');setModal('commands');},onEvidenceControls:()=>setEvidenceControlsOpen(true),
    onNew:()=>{setNewSequence('');setModal('new');},onRenameWorkspace:()=>renameDraft.open(),onOpenControls:()=>setMenuOpen(true),onImport:()=>setModal('import'),onCopy:copyDocument,
    onExportCenter:()=>exportCenter.open(),onExportWorkspace:exportWorkspaceArchive,onExportFasta:()=>download('sequence.fasta',projectFastaExport(work,historyIndex)),
    onExportAnnotations:()=>{try{download('annotations.bed',exportAnnotationBed(projectExportState(work,historyIndex),work.id));}catch(error){fail(error.message);}},
    onExportVcf:()=>{try{download('working-copy-difference.vcf',exportVariantVcf(projectExportState(work,historyIndex)),'text/plain');}catch(error){fail(error.message);}},
    onEditDNA:openLens,onUndo:undo,onConflicts:()=>setModal('conflicts'),onAdvancedEditor:()=>{activatePanel('edit');setAdvancedEditing(true);},onActivatePanel:activatePanel,
    onFollow:peerId=>{if(!peers.some(peer=>peer.user.id===peerId&&peerId!==user?.id)){setNotice('Choose a collaborator from the View menu to follow.');return;}setFollowing(peerId);},
    onRequestLayout:requestLayout,onCommands:()=>{setShellMenuQuery('');setModal('commands');},onArrange:()=>setModal('layout-arrangement'),onFrame:frameOpenedDNA,onResetHeadOn:()=>{if(historyIndex!==null)setReplayView({...shownView,camera:null,rotation:0});else resetHeadOn();},
    onToggleProperties:()=>setPropertiesOpen(open=>!open),onToggleDock:()=>setDockOpen(open=>!open),onToggleCollection:()=>setMenuOpen(open=>!open),
    onReverseComplement:()=>{const strand=activeStrand==='+'?'-':'+';if(historyIndex!==null)setReplayView({...shownView,strand});else updateView({strand});},onToggleTheme:()=>setPresentation({theme:shownView.theme==='light'?'dark':'light'}),onToggleMotion:()=>setPresentation({reducedMotion:!shownView.reducedMotion}),
    onConventional:()=>{setDockOpen(true);setPresentation({tracksOpen:true});},
    onImmersive:()=>{try{if(!resetArrangement('immersive'))setNotice('The local arrangement could not be reset in this session.');}catch(error){setNotice(error.message);}},
    onFeatures:()=>setModal('features'),onSceneControls:()=>setModal('scene-controls'),onWorkspaceStatus:()=>setModal('workspace-status'),onToggleAutomatic:()=>setAutomationOpen(value=>!value),onSelect:()=>setInteractionMode('select'),onChooseTool:chooseTool,onHighlightClicks:()=>runLocalPresentation(()=>{chooseTool('highlight');setHighlightPlacement('clicks');}),
    onAnnotations:()=>setModal('annotations'),onActivity:()=>setModal('activity'),onTutorial:openTutorial,onHints:()=>{setHintOpen(true);setModal('workspace-hints');},
  };
  const commandGeneration=loadGeneration.current,commandActor=user?.id,commandWorkspace=work?.id;
  const isCommandOwnerCurrent=()=>authIdentity.current.phase==='verified'&&statusIdentity.current?.userId===commandActor&&workRef.current?.id===commandWorkspace&&loadGeneration.current===commandGeneration&&committedDraftAcceptance.current?.historyIndex===historyIndex;
  const commandSession=authIdentity.current;
  const settingsSourceOwner=useMemo(()=>({}),[scientificTaskOwner,state.genome,state.chrom,state.start,state.sequence,state.reference,state.sequenceRevision?.id,declaredSourceVersion(state),state.browsingReference]);
  const settingsSourceGuard=useMemo(()=>createSettingsSourceGuard(work),[settingsSourceOwner]);
  const isActivityOwnerCurrent=()=>authIdentity.current===commandSession&&isCommandOwnerCurrent()&&settingsSourceGuard(workRef.current);
  const activityCancellation=useWorkspaceActivityCancellation({enabled:modal==='activity',work,actorId:commandActor,sessionToken:commandSession,scopeOwner:settingsSourceOwner,readOnly:viewerProject||historyIndex!==null,mutationsAllowed:!readOnlyProject&&historyIndex===null,isCurrent:isActivityOwnerCurrent,
    readCurrent:()=>({work:workRef.current,actorId:statusIdentity.current?.userId,sessionToken:authIdentity.current,authPhase:authIdentity.current.phase,historyIndex:committedDraftAcceptance.current?.historyIndex})});
  const committedSettingsSourceOwner=useRef(null);
  useLayoutEffect(()=>{committedSettingsSourceOwner.current=settingsSourceOwner;return()=>{if(committedSettingsSourceOwner.current===settingsSourceOwner)committedSettingsSourceOwner.current=null;};},[settingsSourceOwner]);
  const catalogModalSession=modal==='tracks'?captureModalSession():null;
  const isCatalogOwnerCurrent=()=>catalogModalSession!==null&&isCurrentModalSession(catalogModalSession)&&authIdentity.current===commandSession&&isCommandOwnerCurrent()&&committedSettingsSourceOwner.current===settingsSourceOwner;
  const settingsDestinationLatest=useRef(null),[settingsDestinationRequest,setSettingsDestinationRequest]=useState(null);
  const profileCatalogOwner=useMemo(()=>({}),[settingsSourceOwner,layout]);
  const profileCatalog=useProfileSettingsCatalog({owner:profileCatalogOwner,isCurrent:()=>committedSettingsSourceOwner.current===settingsSourceOwner&&settingsSourceGuard(workRef.current)&&authIdentity.current===commandSession&&isCommandOwnerCurrent()});
  const overlaySettingsOwner=useMemo(()=>({}),[scientificTaskOwner,settingsSourceOwner,layout]);
  const overlaySettings=useOverlaySettingsCatalog({owner:overlaySettingsOwner,workspaceId:commandWorkspace,documentState:inspectionDocument,work,historyIndex,readCurrent:()=>({work:workRef.current,historyIndex:committedDraftAcceptance.current?.historyIndex}),isCurrent:()=>committedSettingsSourceOwner.current===settingsSourceOwner&&settingsSourceGuard(workRef.current)&&authIdentity.current===commandSession&&isCommandOwnerCurrent()});
  const evidenceScaleSettings=useWorkspaceEvidenceScaleSettings({owner:settingsSourceOwner,workspaceId:commandWorkspace,tracks:trackData.tracks||[],readOnly:viewerProject||historyIndex!==null,work,historyIndex,referenceIntent,layout,readWork:()=>workRef.current,readHistory:()=>committedDraftAcceptance.current?.historyIndex,isCurrent:()=>committedSettingsSourceOwner.current===settingsSourceOwner&&settingsSourceGuard(workRef.current)&&authIdentity.current===commandSession&&isCommandOwnerCurrent()});
  useLayoutEffect(()=>{
    const request=settingsDestinationLatest.current;
    if(request&&(!request.isCurrent()||!(request.panel==='automatic'?automaticVisible:request.panel==='collection'?collectionVisible:request.panel==='history'?historyVisible&&shownPanel==='history':modal===request.panel)))retireSettingsDestination();
  },[automaticVisible,collectionVisible,historyVisible,shownPanel,modal,settingsSourceOwner,work?.revision]);
  useLayoutEffect(()=>()=>{scientificDestinationEpoch.current++;scientificDestinationLatest.current=null;scientificTaskPanelLatest.current=null;settingsDestinationLatest.current=null;},[scientificTaskOwner]);
  function retireSettingsDestination(){settingsDestinationLatest.current=null;setSettingsDestinationRequest(null);}
  function retireScientificDestination(clearPanel=false){historyFilterIntent.current={};setHistoryPresentation(null);scientificDestinationEpoch.current++;scientificDestinationLatest.current=null;setScientificDestinationRequest(null);retireSettingsDestination();if(clearPanel){scientificTaskPanelLatest.current=null;setScientificTaskPanel(null);}}
  function openSettingsDestination(id,panel,isTargetCurrent=()=>true){
    if(!isCommandOwnerCurrent())return;
    const request={id,panel,token:{},isCurrent:()=>settingsDestinationLatest.current===request&&committedSettingsSourceOwner.current===settingsSourceOwner&&settingsSourceGuard(workRef.current)&&authIdentity.current===commandSession&&isCommandOwnerCurrent()&&isTargetCurrent()===true};
    settingsDestinationLatest.current=request;setSettingsDestinationRequest(request);setContextMenu(null);
    if(panel==='automatic')setAutomationOpen(true);
    else if(panel==='collection')setMenuOpen(true);
    else if(panel==='history'){setModal(null);showHistoryFilterPanel();}
    else if(['layout-arrangement','scene-controls','workspace-status','workspace-menu'].includes(panel))setModal(panel);
  }
  function showHistoryFilterPanel(){
    if(!isCommandOwnerCurrent())return;
    setHistoryPresentation({owner:historyPresentationOwner,isCurrent:()=>authIdentity.current===surfaceSession&&surfaceSession.phase==='verified'&&surfaceSession.userId===surfaceActor&&statusIdentity.current?.userId===surfaceActor&&workRef.current?.id===surfaceWorkspace&&loadGeneration.current===surfaceGeneration});
  }
  function showScientificTaskPanel(panel){
    if(!isCommandOwnerCurrent())return;
    const presentation={panel,owner:scientificTaskOwner,isCurrent:()=>scientificTaskPanelLatest.current===presentation&&authIdentity.current===commandSession&&isCommandOwnerCurrent()};
    scientificTaskPanelLatest.current=presentation;setScientificTaskPanel(presentation);
  }
  function openPreparationPanel(panel){
    if(!isCommandOwnerCurrent())return;
    showScientificTaskPanel(panel);setPanel(panel);setMenuOpen(false);setContextMenu(null);
  }
  function openScientificDestination(id,panel){
    if(!isCommandOwnerCurrent())return;
    const intent=++scientificDestinationEpoch.current;
    const request={id,token:{},isCurrent:()=>scientificDestinationLatest.current===request&&scientificDestinationEpoch.current===intent&&authIdentity.current===commandSession&&isCommandOwnerCurrent()};
    scientificDestinationLatest.current=request;setScientificDestinationRequest(request);
    // Task inspection preserves the current historical snapshot. Unlike the
    // generic panel action, it neither returns to live nor emits a view action.
    openPreparationPanel(panel);
  }
  const commandHandlers=createWorkspaceMenuCommandHandlers(menuCallbacks);
  for(const {id,panel}of workspaceSettingsDestinations)commandHandlers[id]=()=>openSettingsDestination(id,panel);
  commandHandlers[PROFILE_SETTINGS_HANDLER]=metadata=>openSettingsDestination(metadata.command.id,'automatic',()=>metadata.context.profileSettingsCatalog?.isCurrent()===true&&!!verifiedProfileTarget(metadata.command.id,metadata.context.profileSettingsCatalog.library));
  commandHandlers[OVERLAY_SETTINGS_HANDLER]=metadata=>openSettingsDestination(metadata.command.id,'collection',()=>!!currentOverlayTarget(metadata.command.id,metadata.context.overlaySettingsCatalog));
  commandHandlers[EVIDENCE_SCALE_SETTINGS_HANDLER]=metadata=>openSettingsDestination(metadata.command.id,'collection',()=>!!currentEvidenceScaleTarget(metadata.command.id,metadata.context.evidenceScaleSettingsCatalog));
  for(const id of ['models.pretrained','models.train','models.generate'])commandHandlers[id]=()=>openScientificDestination(id,'training');
  for(const id of ['protein.existing','protein.similarity','protein.predict'])commandHandlers[id]=()=>openScientificDestination(id,'alphafold');
  for(const [id]of tools)commandHandlers[`design.${id}`]=()=>{setCommandDesignKind(id);openPreparationPanel('analysis');};
  for(const [id]of researchProjects)commandHandlers[`research.${id}`]=()=>{setCommandResearchKind(id);openPreparationPanel('research');};
  Object.assign(commandHandlers,{'tracks.open':()=>setModal('tracks'),'view.dock':()=>setDockOpen(true),'view.search':()=>requestAnimationFrame(()=>{if(isCommandOwnerCurrent())document.querySelector('[aria-label="Search genome"]')?.focus();}),'share.open':()=>share(),'account.open':()=>{setAuthMode(user?.guest?'register':'login');setModal('auth');}});
  const workspaceCommands=useWorkspaceCommands({actorId:commandActor,workspaceId:commandWorkspace,historyIndex,sessionToken:authIdentity.current,verified:authPhase==='verified',
    context:{evidenceScaleSettingsCatalog:evidenceScaleSettings.catalog,overlaySettingsCatalog:overlaySettings.catalog,profileSettingsCatalog:profileCatalog.catalog,canEdit:!readOnlyProject&&historyIndex===null&&!navigationPreview&&!busy,editUnavailableReason:readOnlyProject||historyIndex!==null?null:navigationPreview?'Wait for the current sequence navigation to finish before editing.':busy?'Wait for the current operation to finish before editing.':null,readOnly:readOnlyProject,replaying:historyIndex!==null,commandState:{'view.tool.orbit':{checked:interactionMode==='orbit'},'view.tool.select':{checked:interactionMode==='select',enabled:!busy&&!readOnlyProject,reason:readOnlyProject?'This 3D selection tool is unavailable in read-only or historical context. Base-snapped range remains available for local inspection.':'Wait for the current operation to finish before selecting DNA in 3D.'},'annotate.select':{enabled:!busy,reason:'Wait for the current operation to finish before selecting bases.'},'layout.studio':{checked:layout==='studio'},'layout.immersive':{checked:layout==='immersive'},'view.dock.toggle':{checked:dockOpen},'view.properties':{checked:ordinarySurfaces.owned('inspector',propertiesOpen)},'view.collection':{checked:ordinarySurfaces.owned('collection',menuOpen)},'view.reverse':{checked:activeStrand==='-'},'view.theme':{checked:shownView.theme==='light'},'view.motion':{checked:!!shownView.reducedMotion},'automatic.open':{checked:ordinarySurfaces.owned('automatic',automationOpen)},'share.open':{enabled:work?.owner===commandActor,reason:'Only the workspace owner can manage invitation links.'}}},
    handlers:Object.fromEntries(Object.entries(commandHandlers).map(([id,handler])=>[id,metadata=>{if(!ordinarySurfaces.activate(metadata.command.surface))return false;retireScientificDestination();if(['commands','workspace-menu'].includes(modal))setModal(null);return handler(metadata);}])),
    isCurrent:isCommandOwnerCurrent,
    onUnavailable:setNotice});
  const boundMenuCommands=bindWorkspaceMenuCommands(workspaceCommands.invoke);
  const recoveryReadSession=authIdentity.current,recoveryReadActor=user?.id,recoveryReadWorkspace=work?.id,recoveryReadGeneration=loadGeneration.current;
  const recoveryReadOwner=useMemo(()=>({}),[recoveryReadSession,recoveryReadActor,recoveryReadWorkspace,recoveryReadGeneration,historyIndex,work?.owner,work?.roles?.[recoveryReadActor],work?.state?.genome,work?.state?.chrom,work?.state?.start,work?.state?.sequence,work?.state?.reference,work?.state?.sequenceRevision?.id,work?declaredSourceVersion(work.state):null]);
  const recoveryReadSourceGuard=useMemo(()=>createSettingsSourceGuard(work),[recoveryReadOwner]),committedRecoveryReadOwner=useRef(null);
  useInsertionEffect(()=>{committedRecoveryReadOwner.current=recoveryReadOwner;return()=>{if(committedRecoveryReadOwner.current===recoveryReadOwner)committedRecoveryReadOwner.current=null;};},[recoveryReadOwner]);
  const recoveryReadScope={owner:recoveryReadOwner,isCurrent:expected=>expected===recoveryReadOwner&&committedRecoveryReadOwner.current===recoveryReadOwner&&!!recoveryReadActor&&!!recoveryReadWorkspace&&authPhase==='verified'&&authIdentity.current===recoveryReadSession&&recoveryReadSession.phase==='verified'&&recoveryReadSession.userId===recoveryReadActor&&statusIdentity.current?.userId===recoveryReadActor&&workRef.current?.id===recoveryReadWorkspace&&workspaceHasMember(workRef.current,recoveryReadActor)&&loadGeneration.current===recoveryReadGeneration&&committedDraftAcceptance.current?.historyIndex===historyIndex&&recoveryReadSourceGuard(workRef.current)&&committedRecoveryReadOwner.current===recoveryReadOwner};
  const recoveryDialogOpening=modal==='conflicts'?captureModalSession():null;
  function recoveryItemHandoffCurrent(item,overview){return !!recoveryDialogOpening&&isCurrentModalSession(recoveryDialogOpening)&&recoveryReadScope.isCurrent(recoveryReadOwner)&&overview?.snapshot.identity?.userId===recoveryReadActor&&overview?.snapshot.identity?.workspaceId===recoveryReadWorkspace&&overview.isItemCurrent(item)===true&&isCurrentModalSession(recoveryDialogOpening);}
  function recoveryPreparationCommand(item){
    if(item?.kind==='tool-input'){
      const {panel,tool}=item.original;
      if(panel==='optimization'&&tools.some(([id])=>id===tool))return 'design.'+tool;
      if(panel==='research'&&researchProjects.some(([id])=>id===tool))return 'research.'+tool;
      if(panel==='alphafold'&&['existing','similarity','predict'].includes(tool))return 'protein.'+tool;
      if(panel==='training'&&['pretrained','train','generate'].includes(tool))return 'models.'+tool;
      return null;
    }
    return {'numeric-points':'annotate.draw','viewport-note':'annotate.view-sketch','inline-highlight':'annotate.highlight'}[item?.original?.kind]||null;
  }
  function readRecoveryItemAction(item){
    if(item.kind==='tool-input'&&item.recommendedAction==='export-tool-input'&&!item.original.exportable)return {enabled:false,reason:'The original stored wrapper is unavailable. Its bytes remain retained; inspect the original tool for any memory-only input.'};
    if(!['open-preparation','open-tool-input'].includes(item.recommendedAction))return {enabled:true};
    if(item.kind==='tool-input'&&(readOnlyProject||historyIndex!==null))return {enabled:false,reason:'This retained input belongs to the live editable tool. Return to live editing or create an editable copy; original input export remains available.'};
    const id=recoveryPreparationCommand(item),command=id?workspaceCommands.readCommand(id):null;
    return command?{enabled:command.enabled,reason:command.disabledReason}:{enabled:false,reason:'Inspect or export the retained original; no matching preparation command is available.'};
  }
  function openRecoveryPreparation(item,overview){
    if(!recoveryItemHandoffCurrent(item,overview))return;
    const id=recoveryPreparationCommand(item),command=id?workspaceCommands.readCommand(id):null;
    if(!readRecoveryItemAction(item).enabled||!command?.enabled||!recoveryItemHandoffCurrent(item,overview))return;
    setModal(null);return workspaceCommands.invoke(id);
  }
  function inspectRecoveryCopy(item,overview){
    if(item.kind!=='saved-region-copy'||!recoveryItemHandoffCurrent(item,overview))return;
    if(!ordinarySurfaces.activate('inspector')||!recoveryItemHandoffCurrent(item,overview))return;
    setModal(null);setPropertiesOpen(true);
  }
  function closeRecoveryDialog(){if(recoveryDialogOpening&&isCurrentModalSession(recoveryDialogOpening)&&recoveryReadScope.isCurrent(recoveryReadOwner))setModal(null);}
  const hintsOpening=modal==='workspace-hints'?captureModalSession():null;
  const hintsOwner=useMemo(()=>({}),[commandSession,commandActor,commandWorkspace,commandGeneration,historyIndex,hintsOpening]);
  const committedHintsOwner=useRef(null);
  useInsertionEffect(()=>{committedHintsOwner.current=hintsOwner;return()=>{if(committedHintsOwner.current===hintsOwner)committedHintsOwner.current=null;};},[hintsOwner]);
  const hintsScope={isCurrent:()=>!!hintsOpening&&committedHintsOwner.current===hintsOwner&&authIdentity.current===commandSession&&isCommandOwnerCurrent()&&workspaceHasMember(workRef.current,commandActor)&&settingsSourceGuard(workRef.current)&&isCurrentModalSession(hintsOpening)&&committedHintsOwner.current===hintsOwner};
  function closeNavigationHints(){if(hintsScope.isCurrent())setModal(null);}
  function dismissNavigationHints(){
    if(!hintsScope.isCurrent())return;
    try{localStorage.setItem('biolens:hints-dismissed','1');}catch{if(hintsScope.isCurrent())setNotice('The hint preference could not be saved on this device.');}
    if(!hintsScope.isCurrent())return;setHintOpen(false);setModal(null);
  }
  function invokeHintCommand(id){
    if(!['view.tool.orbit','annotate.select','view.head-on','view.dock'].includes(id)||!hintsScope.isCurrent())return;
    const command=workspaceCommands.readCommand(id);
    if(!command?.enabled||!hintsScope.isCurrent())return;
    setModal(null);return workspaceCommands.invoke(id);
  }
  useEffect(()=>{if(modal!=='commands')setShellMenuQuery('');},[modal]);
  const renameSession=authIdentity.current,renameActor=user?.id,renameWorkspace=work?.id,renameRole=work?.roles?.[user?.id],renameOwnerId=work?.owner;
  const renameOwner=useMemo(()=>({}),[renameSession,renameActor,renameWorkspace,historyIndex,renameRole,renameOwnerId]);
  const renameDraft=useWorkspaceRename({owner:renameOwner,actorId:renameActor,workspaceId:renameWorkspace,currentName:work?.state.name||'',permission:workspaceCommands.resolve('workspace.rename'),isOpen:modal==='rename',
    isCurrent:()=>authIdentity.current===renameSession&&renameSession.phase==='verified'&&renameSession.userId===renameActor&&statusIdentity.current?.userId===renameActor&&workRef.current?.id===renameWorkspace&&workRef.current?.owner===renameOwnerId&&workRef.current?.roles?.[renameActor]===renameRole&&committedDraftAcceptance.current?.historyIndex===historyIndex,
    readPermission:()=>workspaceCommands.readCommand('workspace.rename'),readRecovery:()=>recoveryJournal.list({workspaceId:renameWorkspace,userId:renameActor}),
    rename:name=>action('rename',{name}),refreshList,captureModalSession,isCurrentModalSession,onOpen:()=>setModal('rename'),onClose:()=>setModal(null),onUnavailable:setNotice});
  const exportOwner=useMemo(()=>({}),[commandSession,commandActor,commandWorkspace,commandGeneration,historyIndex]);
  const exportOwnerCurrent=()=>authIdentity.current===commandSession&&isCommandOwnerCurrent();
  const exportCenter=useWorkspaceExportCenter({owner:exportOwner,isCurrent:exportOwnerCurrent,
    capture:()=>{
      const capturedWork=work;if(workRef.current!==capturedWork)throw Error('Wait for the current document snapshot.');
      let recovery=[],recoveryError=null;try{recovery=recoveryJournal.list({workspaceId:capturedWork.id,userId:commandActor});}catch(error){recoveryError=error.message;}
      return captureWorkspaceExportSnapshot({work:capturedWork,viewedState:state,historyIndex,draft:localDraft,
        automatic:captureAutomaticEvidence(automaticPublisher,capturedWork.id,evidenceProjection,{wideTrackView,matchingOverview,state}),selected,originalRecordsScope,recovery,recoveryError,
        readStructures:(id,options)=>api(`/workspaces/${id}/structure-evidence`,undefined,options),isCurrent:()=>exportOwnerCurrent()&&workRef.current===capturedWork});
    },captureModalSession,isCurrentModalSession,onOpen:()=>setModal('export'),onClose:()=>setModal(null),download,onUnavailable:setNotice});
  const contextMenuOwner=useMemo(()=>({}),[surfaceSession,surfaceActor,surfaceWorkspace,surfaceGeneration,historyIndex,layout,work?.owner,work?.roles?.[surfaceActor]]);
  const contextMenuActions=useWorkspaceContextMenu({position:contextMenu,setPosition:rawSetContextMenu,owner:contextMenuOwner,rootRef:workspaceRoot,readContext:readSceneCardContext,
    isCurrent:()=>authIdentity.current===surfaceSession&&authIdentity.current.phase==='verified'&&surfaceSession.userId===surfaceActor&&statusIdentity.current?.userId===surfaceActor&&workRef.current?.id===surfaceWorkspace&&workRef.current?.owner===work?.owner&&workRef.current?.roles?.[surfaceActor]===work?.roles?.[surfaceActor]&&loadGeneration.current===surfaceGeneration&&committedDraftAcceptance.current?.historyIndex===historyIndex&&!modal&&!tutorialOpen&&!noteEditor,
    captureIntent:()=>({selection:selectionIntent.capture(),modal:captureModalSession()}),isIntentCurrent:ticket=>selectionIntent.isCurrent(ticket.selection)&&isCurrentModalSession(ticket.modal),
    readAction:key=>resolveWorkspaceContextAction(key,{context:workspaceCommands.readContext(),handlers:workspaceCommands.readHandlers(),onAnnotationPrepare:()=>setDockOpen(true)}),
    onFrame:frameOpenedDNA,onSelect:()=>setInteractionMode('select'),onEdit:()=>activatePanel('edit'),onAnnotate:()=>setDockOpen(true),onHighlightClicks:()=>menuCallbacks.onHighlightClicks(),onProperties:()=>setPropertiesOpen(true)});
  useInsertionEffect(()=>{const controller=contextMenuActions;contextMenuController.current=controller;return()=>{if(contextMenuController.current===controller)contextMenuController.current=null;};},[contextMenuActions]);
  const viewerPointer=useRef(null),pinToolDragOwner=useRef({}),pointerChromosome=useRef(null);
  const viewerNavigationOwner=useMemo(()=>({}),[commandActor,commandWorkspace,commandSession,authPhase,historyIndex,commandGeneration,state.genome,state.chrom,state.start,state.sequence,state.reference,state.sequenceRevision?.id,declaredSourceVersion(state),state.browsingReference,activeStrand]);
  const viewerWheelSessionOwner=useMemo(()=>({}),[commandActor,commandWorkspace,commandSession,authPhase,historyIndex]);
  const viewerNavigationHead=work?.state;
  const viewerNavigation=useWorkspaceViewerNavigation({owner:viewerNavigationOwner,wheelSessionOwner:viewerWheelSessionOwner,elementRef:sceneElement,pointerRef:viewerPointer,
    isCurrent:()=>isCommandOwnerCurrent()&&authIdentity.current===commandSession&&workRef.current?.state===viewerNavigationHead,
    enabled:!!work&&authPhase==='verified'&&!graphicsLost,
    blocked:!!modal||!!contextMenu||runSnapshotInspection?.workspaceId===work?.id,
    view:shownView,state,range,selected,chromosomes,level:sceneLevel,runLocalPresentation,applyView:pinchView,applyPanView:(next,options)=>pinchView(next,{...options,preserveSceneLevel:true}),resetView:menuCallbacks.onResetHeadOn,preferences:navigationPreferences,takeControl:stopFollowing,openPointerChromosome:()=>pointerChromosome.current?.open()===true,onWheelUnavailable:reason=>setNotice(reason),onUnavailable:reason=>setNotice(sceneLevel==='genome'?'The genome atlas has no single horizontal genomic axis. Open a chromosome for left/right navigation.':reason)});
  const graphicalSelection=useGenomicSelectionGesture({owner:viewerNavigationOwner,isCurrent:()=>viewerNavigation.wheelContext.current()&&historyIndex===null&&!state.browsingReference&&!busy&&!draftPending&&!bulkEditPreview&&!navigationPreview&&!modal&&!contextMenu&&runSnapshotInspection?.workspaceId!==work?.id,selectionIntent,selectedWriter:setSelected,range,state,scope:scientificTaskOwner,readOnly:readOnlyProject,onRange:selectRange,onIntervals:selectGraphicalIntervals,onUnavailable:reason=>setNotice(reason)});
  const viewportWheel=useViewportWheel({workspaceId:work?.id,sceneElement,zoomHandler,zoom,viewTimer,viewFrame,bridge:viewerNavigation});
  if (!work)
    return endPhaseRender(phaseRender,(
      <div className="boot">
        <Dna size={42} />
        <h1>BioLens</h1>
        <p role="status" aria-label="Browser session status">{authPhase==='unknown'?'Browser session unknown. Editing is paused; the previous account request will not be repeated.':authPhase==='pending'?'Verifying browser session. Editing is paused.':!user?'No verified browser session.':authDocumentError||busy||'Session verified. Choose a workspace to continue.'}</p>
        {(authSessionError||authDocumentError||error)&&<p role="alert">{authSessionError||authDocumentError||error}</p>}
        <button onClick={()=>setModal('auth')}>Account</button>
        {authPhase==='unknown'&&<button onClick={retrySessionCheck}>Retry session check</button>}
        {authPhase==='verified'&&!user&&<button onClick={()=>runAccountMutation('guest',{})}>Continue as guest</button>}
        {/* While a workspace is still opening, show only the status; the chooser and retry are for when it stops or fails. */}
        {authPhase==='verified'&&user&&(!busy||authSessionError||authDocumentError||error)&&<>
          <label>Verified workspace<select aria-label="Select verified workspace" value="" onChange={changeWorkspace}><option value="" disabled>Choose a workspace</option>{workspaces.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <button disabled={!!busy} onClick={retryWorkspaceLoading}>Retry workspace loading</button>
        </>}
        <SavedWorkspaceReadStatus status={savedReadStatus} onRetry={retrySavedWorkspace}/>
        {accountDialog}
      </div>
    ));
  // The displayed browse source is not the native editor's working document.
  const dockEditorState=inspectionDocument;
  const dockReferenceInspection=historyIndex===null&&!!(state.browsingReference||browsingOutsideProject);
  const dockWorkingTargetRecord=workingTargets.current.get(work.id);
  const dockWorkingTarget=state.browsingReference?resolveWorkingTarget(dockWorkingTargetRecord,work,user.id):null;
  const dockOriginalStrand=dockWorkingTargetRecord?.workspaceId===work.id&&dockWorkingTargetRecord?.userId===user.id?(dockWorkingTargetRecord.selection?.strand||dockWorkingTargetRecord.strand):null;
  const dockEditorStrand=state.browsingReference?(dockOriginalStrand||inspectionDocument.view?.strand||'+'):activeStrand;
  const dockEditorRange=state.browsingReference?(dockWorkingTarget?.status==='available'?dockWorkingTarget.range:null):range;
  const dockEditorReadOnly=historyIndex!==null||readOnlyProject||dockReferenceInspection||!!navigationPreview||dockEditorState.selection?.kind==='interval-set';
  const dockEditorViewport=sceneLevel==='sequence'&&!dockReferenceInspection&&!navigationPreview?shownView:null;
  const dockEditorReadOnlyDescription=historyIndex!==null?'Read-only historical working DNA':readOnlyProject?'Read-only shared working DNA':navigationPreview?'Read-only while navigation is pending':dockReferenceInspection?'Preserved working DNA — return to opened DNA to edit':dockEditorState.selection?.kind==='interval-set'?'Choose one contiguous interval before editing':null;
  const dockEditorGeneration=loadGeneration.current;
  function onDockEditorRange(next){
    if(dockEditorReadOnly||committedSceneCardLifetime.current!==sceneCardLifetime||loadGeneration.current!==dockEditorGeneration||workRef.current?.id!==work.id||statusIdentity.current?.userId!==user.id||committedDraftAcceptance.current?.historyIndex!==historyIndex||!canDispatchWorkspaceRecovery())return;
    selectRange(next,false);
  }
  const annotationManagerSelectionAvailable=!state.browsingReference&&!navigationPreview&&inspectionDocument.selection?.kind!=='interval-set';
  const automaticResultCommands=createAutomaticResultCommands({work,user,historyIndex,workRef,statusIdentity,loadGeneration,readCommittedHistory:()=>committedDraftAcceptance.current?.historyIndex,isCurrentInteraction:()=>committedSceneCardLifetime.current===sceneCardLifetime&&authIdentity.current.phase==='verified',readAutomaticContext:()=>automaticPublicationContext.current,displayState:state,workingStrand:dockEditorStrand,setSelected,setPropertiesOpen,frameWorkingDNA,updateView,navigate,fail});
  const evidenceRecordCommands=createEvidenceRecordCommands({work,user,historyIndex,documentState:inspectionDocument,displayState:state,sourceTracks:trackData.tracks||[],workingStrand:dockEditorStrand,workRef,statusIdentity,loadGeneration,readCommittedHistory:()=>committedDraftAcceptance.current?.historyIndex,readSceneCardContext,isCurrentInteraction:()=>committedSceneCardLifetime.current===sceneCardLifetime&&authIdentity.current.phase==='verified',selectFeature,sceneSelectFeature,setSelected,setPropertiesOpen,setRange,setReplayView,frameWorkingDNA,updateView,navigate,fail});
  const canInspectTranscript=()=>!!readSceneCardContext();
  const inspectTranscript=(feature,options)=>evidenceRecordCommands.select(feature,options);
  const frameSelection=createSelectionFocusCommand({selected,range,work,user,displayState:state,workingStrand:dockEditorStrand,workingTargets,readSceneCardContext,evidenceRecordCommands,automaticResultCommands,focusSceneRecord,frameWorkingDNA,fail});
  // An edit keystroke over a browsed reference region opens that region
  // instead of being dropped. Navigation alone still creates nothing.
  function openReferenceForEditIntent(event){
    const intent=referenceEditIntent(event,{browsingReference:state.browsingReference,canOpen:canOpenStream&&!navigationPreview&&!busy&&!draftPending&&!modal&&historyIndex===null&&!readOnlyProject});
    if(!intent)return false;
    event.preventDefault();event.stopPropagation();
    setNotice(referenceEditNotice(intent));
    openStream();
    return true;
  }
  function typeFromScene(event){
    if(openReferenceForEditIntent(event))return;
    if(!sceneOwnsTypingEvent(event)||modal||historyIndex!==null||readOnlyProject||busy||draftPending||bulkEditPreview||state.browsingReference||state.selection?.kind==='interval-set'||navigationPreviewRef.current||!['orbit','select'].includes(interactionMode))return;
    const context=readSceneCardContext(),current=workRef.current,actor=statusIdentity.current?.userId;
    if(!context||actor!==user.id||current?.id!==work.id||current.state.selection?.kind==='interval-set'||state.genome!==current.state.genome||state.chrom!==current.state.chrom||state.start!==current.state.start||state.sequence!==current.state.sequence)return;
    const target=sceneTypingTarget({work:current,userId:actor,selected,range,strand:activeStrand});if(!target)return;
    const selection=selectionIntent.capture(),session=captureModalSession(),surface=editorDockOpen||layout==='studio'?'dock':'lens';
    const isCurrent=()=>{
      const live=workRef.current;
      if(!readSceneCardContext()||!selectionIntent.isCurrent(selection)||!isCurrentModalSession(session)||live?.id!==current.id||statusIdentity.current?.userId!==actor||live.state!==current.state||live.owner!==actor&&live.roles?.[actor]==='viewer')return false;
      try{return runLocalPresentation(()=>true);}catch{return false;}
    };
    try{runLocalPresentation(()=>{if(sceneTypingController.offer(event,{work:current,userId:actor,range:target,strand:activeStrand,surface,isCurrent})){if(surface==='dock')setDockOpen(true);else setLensOpen(true);setFocusToken(value=>value+1);}});}catch{/* An active gesture or composition retains keyboard ownership. */}
  }
  const annotationManagerChromosomes=modal==='annotations'?matchingChromosomeMetadata(inspectionDocument,rawChromosomes,chromosomeAssembly):[];
  const annotationManagerCommands=modal==='annotations'?createAnnotationManagerCommands({workspaceId:work.id,userId:user.id,historyIndex,documentState:inspectionDocument,displayState:state,workingStrand:dockEditorStrand,selectionAvailable:annotationManagerSelectionAvailable,readOnly:historyIndex!==null||readOnlyProject,readContext:readMotifAnnotationContext,isCurrentInteraction:()=>committedSceneCardLifetime.current===sceneCardLifetime,action,setSelected,setPropertiesOpen,setRange,setNoteEditor,setModal,frameWorkingDNA,frameOpenedDNA,setReplayView,updateView,navigate,fail}):null;
  const sceneControlSession=modal==='scene-controls'?captureModalSession():null;
  function handoffSceneControl(callback){
    if(sceneControlSession&&!isCurrentModalSession(sceneControlSession))return;
    const result=callback();
    if(sceneControlSession&&isCurrentModalSession(sceneControlSession))setModal(null);
    return result;
  }
  const sceneControlToolbar=<WorkspaceViewportToolbar pinToolDragOwner={pinToolDragOwner.current} shelfOrder={presentation.shelfOrder} shelfDensity={presentation.shelfDensity} busy={!!busy||readOnlyProject} mode={interactionMode} onMode={chooseTool}
    onDock={() => handoffSceneControl(()=>setDockOpen(open => !open))} dockOpen={editorDockOpen} onLayers={()=>handoffSceneControl(()=>setMenuOpen(open=>!open))} onProperties={()=>handoffSceneControl(()=>setPropertiesOpen(open=>!open))} propertiesOpen={inspectorVisible}
    onHistory={()=>handoffSceneControl(()=>activatePanel("history"))} onFrame={frameOpenedDNA} tracksVisible={tracksVisible} graphicsLost={graphicsLost} onToggleTracks={()=>handoffSceneControl(toggleTracks)} navigationDisabled={historyIndex!==null}
    onPanLeft={()=>updateView({center:view.center-view.span*.3})} onPanRight={()=>updateView({center:view.center+view.span*.3})} onZoom={zoom} spanLabel={formatSpan(shownView.span)} onResetHeadOn={resetHeadOn}
    metadataAssembly={state.genome} metadataStatus={state.genome==='custom'?'ready':currentChromosomeMetadataStatus.status} metadataKnownSizes={chromosomes.length>0} metadataMessage={chromosomeMetadataMessage(state.genome,currentChromosomeMetadataStatus,chromosomes.length>0)} onRetryMetadata={retryChromosomeMetadata} onMetadataDetails={()=>setModal('chromosome-metadata')}/>;
  const sceneControlFooter=<WorkspaceViewFooter showInputSettings={modal==='scene-controls'} chromosomeSpan={chromosomes.find(c=>c.name===state.chrom)?.size||(state.genome==='custom'?Math.max(12,state.sequence.length):null)} sceneLevel={sceneLevel} geneView={shownView.geneView} span={shownView.span}
    onDetail={(label,span)=>label==="Gene"?frameGene():updateView({span,geneView:false,
      ...(sceneLevel!=="sequence"&&!["Chromosome","Genome"].includes(label)&&state.sequence.length?{center:state.start+state.sequence.length/2}:{}),
      ...(label==="Chromosome"?{center:span/2,sceneLevel:"chromosome"}:{sceneLevel:label==="Genome"?"genome":"sequence"}),
    })}/>;
  const sceneControlContext=<GenomeContext state={state} view={shownView} data={trackData} level={sceneLevel} overview={matchingOverview} loadingOverview={loadingOverview} overviewStatus={chromosomeOverviewRead.status} overviewError={chromosomeOverviewRead.error} onRetryOverview={chromosomeOverviewRead.retry} workingGeneOverview={workingGeneOverview} onTracks={() => handoffSceneControl(()=>setPresentation({tracksOpen:true}))} embedded={modal==='scene-controls'}/>;
  const workspaceStatusProps={actionStatus,statusIdentity:statusIdentity.current,draftPending,busy,viewDirty,online,syncPaused:syncPause.paused,syncError:syncPause.error,canToggleSync:!!syncIdentity,onToggleSync:()=>setSyncPaused(syncIdentity,!syncPause.paused),retryState:recoveryRetryStatus?.workspaceId===work.id&&recoveryRetryStatus?.userId===user.id?recoveryRetryStatus.status:null,retryAttempt:recoveryRetryStatus?.attempt,retryNextDelay:recoveryRetryStatus?.nextDelay,onRetry:()=>recoveryRetry.current?.controller.start(),onReviewRejected:()=>setModal('conflicts'),source:state.source,unknownSequence:syntheticBasesUnavailable(state.syntheticReference),genome:state.genome,chrom:state.chrom,sequenceLength:state.sequence.length};
  const sceneLegend=<div className="scene-bottom"><div className="base-legend">{Object.entries(BASE_COLORS).filter(([base])=>base!=='N').map(([base,color])=><span key={base}><i style={{background:color}}/>{base}</span>)}<span className="legend-detail">Watson–Crick pairing</span></div><span>{navigationWheelHint(navigationPreferences)} · {framingGestureLabel()}: zoom to target · Drag: select DNA / orbit background · Right-drag: pan</span></div>;
  const workspaceMenubar=<WorkspaceMenubar replaying={historyIndex!==null} conflictCount={(work.conflicts||[]).filter(c=>c.status==="open").length} peers={peers} userId={user.id}
    resolveCommand={workspaceCommands.resolve} readCommand={workspaceCommands.readCommand}
    activeStrand={activeStrand} theme={shownView.theme} reducedMotion={shownView.reducedMotion} nav={nav} busy={busy}
    {...boundMenuCommands}/>;
  return endPhaseRender(phaseRender,(
    <WindowArrangementContext.Provider value={windowArrangement}><NavigationPreferencesContext.Provider value={navigationPreferences}><NavigationViewAdmissionContext.Provider value={viewerNavigation.wheelContext}><RecoveryOverviewProvider identity={{userId:recoveryReadActor,workspaceId:recoveryReadWorkspace}} scope={recoveryReadScope} events={work.events} conflicts={work.conflicts} savedCopy={savedRegionOriginal} syncPaused={syncPause.paused} readCurrentWork={()=>workRef.current}><div ref={workspaceRoot} className={`app studio-app spec2-app layout-${layout}${inspectorVisible ? " has-properties" : ""}`} style={{'--inspector-width':`${presentation.panelWidths?.inspector||290}px`,'--tools-width':`${presentation.panelWidths?.tools||650}px`}} data-layout={layout} data-immersive-open={immersiveGroups.attribute} data-evidence-controls={evidenceVisible?'open':'closed'} onPointerDownCapture={pauseFollow} onWheelCapture={pauseFollow} onBeforeInputCapture={pauseFollow} onPasteCapture={pauseFollow} onCompositionStartCapture={pauseFollow} onKeyDownCapture={pauseFollow} data-theme={shownView.theme || "dark"} data-reduced-motion={shownView.reducedMotion || systemReducedMotion}>
      {layout==='immersive'&&<ImmersiveToggles open={immersiveGroups.open} onToggle={immersiveGroups.toggle}/>}
      <header className="topbar">
        <span className="studio-short-menu"><WorkspaceCommandButton commandId="workspace.menu" commands={workspaceCommands} label="Menu" aria-label="Workspace menu" aria-haspopup="dialog"/></span>
        <button
          className="mobile-menu"
          aria-label="Toggle navigation"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <Menu size={20} />
        </button>
        <div className="brand">
          <span className="brand-mark">
            <Dna size={23} />
          </span>
          <strong>BioLens</strong>
          <span className="brand-sub">STUDIO</span>
        </div>
        {workspaceMenubar}
        <WorkspaceLayoutSwitch layout={layout} pendingLayout={pendingLayout} layoutError={layoutError} onRequestLayout={requestLayout}/>
        <GenomeSearch inputRef={contextMenuActions.searchRef} key="workspace-search" location={workspaceLocationContext({state,view:shownView,strand:activeStrand,level:sceneLevel,replaying:historyIndex!==null,chromosomeAssembly,chromosomes})} value={search} matches={matches} suggestionIndex={suggestionIndex} searching={searching} outcome={!searchComposing&&searchOutcome?.query===search.trim()&&searchOutcome?.assembly===state.genome?searchOutcome:null} onSubmit={searchGenome} decode={decode}
          onKeyDown={event=>{
            if(searchComposition.current||event.nativeEvent.isComposing||event.nativeEvent.keyCode===229){event.stopPropagation();return;}
            if(event.key==='Escape'){event.stopPropagation();searchEpoch.current++;setMatches([]);setSearching(false);setSearchOutcome(null);setSuggestionIndex(-1);}
            if(['ArrowDown','ArrowUp'].includes(event.key)&&matches.length){event.preventDefault();setSuggestionIndex(index=>index<0?(event.key==='ArrowDown'?0:matches.length-1):(index+(event.key==='ArrowDown'?1:-1)+matches.length)%matches.length);}
          }}
          onCompositionStart={()=>{searchComposition.current=true;setSearchComposing(true);}}
          onCompositionEnd={event=>{searchComposition.current=false;setSearchComposing(false);setSearch(event.currentTarget.value);}}
          onBlur={()=>{searchComposition.current=false;setSearchComposing(false);}}
          onChange={(e)=>setSearch(e.target.value)} onNavigate={navigate}/>
        <WorkspaceHeaderActions user={user} peers={peers} onShare={share} onAccount={()=>{setModal("auth");setAuthMode(user.guest?"register":"login");}}/>
      </header>
      <WorkspaceModebar nav={nav} shownPanel={shownPanel} projectName={state.name} onActivatePanel={activatePanel} showHints={hintOpen&&!toolOpen} onHints={()=>setModal('workspace-hints')}/>
      {annotationDensity.report&&<aside className="annotation-density-fallback" data-annotation-layout-fallback="external" aria-label="Annotation display fallback" style={{padding:'4px 12px',fontSize:12}}><span role="status">{annotationDensity.report.eligible} locus annotations in view · {annotationDensity.report.markers} markers · {annotationDensity.report.labels} labels · {annotationDensity.report.collapsed} labels collapsed. {annotationDensity.report.reason}</span> <button type="button" onClick={()=>setModal('annotations')}>Open all locus annotations</button></aside>}
      <TranscriptContextFallback sceneElement={sceneElement} preparation={transcriptPreparation} report={transcriptPresentation.report} models={transcriptModels} scope={transcriptScope} canInspect={canInspectTranscript} onSelect={inspectTranscript}/>
      <SavedWorkspaceReadStatus sceneElement={sceneElement} status={savedReadStatus} onRetry={retrySavedWorkspace}/>
      {sceneTyping?.capacity?.userId===user.id&&<div role="alert" className="notice">{sceneTyping.capacity.reason}</div>}
      {(sceneTyping?.retained||[]).filter(item=>item.userId===user.id).map(item=><div key={item.id} role="alert" className="notice">{item.reason} Retained scene text: <code>{item.text}</code> · workspace {item.workspaceId}, {item.genome} {item.chrom}. Copy this text before discarding it. <button onClick={()=>{const actor=statusIdentity.current?.userId;if(actor===user.id)sceneTypingController.discard(item.id,actor);}}>Discard retained scene typing</button></div>)}
      <div className="highlight-status-host" data-highlight-tool-active={interactionMode==='highlight'} ref={highlightStatusPortal}/>
      <div className="app-body">
        {following&&<div className="follow-status" role="status">Following {peers.find(peer=>peer.user.id===following)?.user.name||'collaborator'} · local interaction pauses follow <button data-follow-command onClick={()=>setFollowing(null)}>Stop following</button></div>}
        <SettingsDestinationProvider request={settingsDestinationRequest} owner={settingsSourceOwner} panel="automatic" open={automaticVisible}><section className="automation-panel" hidden={!automaticVisible} ref={ordinarySurfaces.refs.automatic} data-ordinary-surface="automatic" aria-label="Automatic context controls">
          <WindowResize label="automatic context" anchoredRight resetKey={layout}/>
          <header><strong>Automatic context</strong><button aria-label="Close automatic context" onClick={()=>{retireSettingsDestination();setAutomationOpen(false);}}>×</button></header>
          <ProfileSettingsCatalogContext.Provider value={profileCatalog.channel}><AutomaticAnalysis guideDraftOwner={settingsSourceOwner} isGuideDraftCurrent={()=>referenceIntent.isCurrent()&&committedSettingsSourceOwner.current===settingsSourceOwner} onNavigationLayers={automaticNavigationLayers.publish} taskOwner={scientificTaskOwner} actorId={referenceAuthority.actorId} referenceLocation={state} referenceAccess={referenceAccess} referenceReadAccess={referenceReadAccess} layout={layout} enabled={historyIndex===null} presentationVisible={automaticVisible} state={historyIndex===null?work.state:state} selected={selected} selectionIntent={selectionIntent} selectedPrimerPair={data!==automaticData?primerPairSelection:null} selectedPrimerGate={data!==automaticData?data.tracks[0][AUTOMATIC_PRESENTATION_GATE]:null} onSelectPrimerPair={setPrimerPairSelection} tracks={automaticData.tracks||[]} range={range} owner={work.id} referenceInput={referenceInput} jasparInput={jasparInput} reference={referenceInput?undefined:sourceData} browsingReference={browsingOutsideProject} draft={localDraft}
            onResults={automaticPublisher.publish} onSelect={automaticResultCommands.onSelect}
            onAnnotate={historyIndex===null&&!readOnlyProject?hit=>submitPreparedAnnotation('annotation',{kind:'highlight',start:hit.start,end:hit.end,label:hit.name||hit.id,color,provenance:hit.provenance,...(hit.domain==='reference'?{anchor:{domain:'reference',kind:'interval',assembly:hit.assembly,contig:hit.contig,start:hit.start,end:hit.end}}:{})}):undefined}/></ProfileSettingsCatalogContext.Provider>
        </section></SettingsDestinationProvider>
        <SettingsDestinationProvider request={settingsDestinationRequest} owner={settingsSourceOwner} panel="collection" open={collectionVisible}><WorkspaceCollectionSidebar open={collectionVisible} scrollRef={ordinarySurfaces.refs.collection} layout={layout} workspaceId={work.id} workspaceName={work.state.name} workspaces={workspaces}
          onRefreshList={refreshList} onWorkspaceChange={changeWorkspace}
          online={online} actionStatus={actionStatus} statusIdentity={statusIdentity.current} draftPending={draftPending} busy={busy} viewDirty={viewDirty} syncPaused={syncPause.paused}
          onClose={()=>{if(ordinarySurfaces.dismiss('collection')){retireSettingsDestination();setMenuOpen(false);}}} assembly={state.genome} organisms={organisms} onOrganismChange={organismChange}
          referenceSequences={chromosomeAssembly===state.genome?chromosomes:[]} referenceDisabled={referencePicker.disabled} referenceUnavailableReason={referencePicker.reason} onReferenceRetry={referencePicker.canRetry?retryChromosomeMetadata:undefined}
          onReferenceOpen={openReferenceChromosome}
          overlays={state.overlays} tracks={state.tracks} overlaySettingsSnapshot={overlaySettings.catalog} onBrowseTracks={browseTracks} onToggleOverlay={(key,enabled)=>action("overlay",{key,enabled:!enabled}).catch(()=>{})}
          scaleSettingsCatalog={evidenceScaleSettings.catalog} evidenceKey={`${work.id}:${historyIndex??'live'}`} evidenceReadOnly={viewerProject||historyIndex!==null} evidenceTracks={trackData.tracks||[]} onEvidenceRetry={evidence.retry} onEvidenceCancel={evidence.cancel}
          onScale={historyIndex===null&&!viewerProject?(track,scaleLock)=>action('track',{...(work.state.tracks.find(item=>item.id===track.id)||{...track,features:[]}),scaleLock}):undefined} onSharedScale={historyIndex===null&&!viewerProject?(tracks,scaleLock)=>Promise.all(tracks.map(track=>action('track',{...(work.state.tracks.find(item=>item.id===track.id)||{...track,features:[]}),scaleLock}))):undefined}
          onNew={()=>setModal("new")} onExport={exportWorkspaceArchive}/></SettingsDestinationProvider>
        <main className="main" data-transcript-source={fundedTranscriptOrigin?'owned':'legacy'} data-transcript-preparation={transcriptPreparation?.status??'legacy'} data-working-overview-source={ownedWorkingOverviewCandidate?'owned':'legacy'} data-working-overview-preparation={ownedWorkingOverviewCandidate?ownedWorkingOverview.status:'legacy'}>
          <WorkspaceHeaderNotices compact={false} organisms={organisms} assembly={state.genome} chrom={state.chrom} workspaceName={state.name} onRename={()=>workspaceCommands.invoke('workspace.rename')} renameCommand={workspaceCommands.resolve('workspace.rename')}
            replaying={historyIndex!==null} center={shownView.center} span={shownView.span} source={state.source} openSpan={formatSpan(state.sequence.length)} revision={historyIndex??work.revision}
            error={error} notice={notice} unresolvedResume={unresolvedResume?.workspaceId===work?.id?unresolvedResume:null}
            onDismissError={()=>setError("")} onDismissNotice={()=>setNotice("")} onDismissResume={()=>setUnresolvedResume(null)}/>
          <UndoTargetRecovery recovery={retainedUndo.targetRecovery}/>
          {documentCreationPending&&<div className="toast notice" role="status" aria-label="Document creation status">{documentSubmission.label} in progress. Closing or changing views does not cancel records already being saved.</div>}
          {historyIndex !== null && <HistoricalPlaybackControls navigationOwner={referenceIntent.token} isNavigationCurrent={referenceIntent.isCurrent} shownPanel={shownPanel} historyIndex={historyIndex} headRevision={work.revision} playing={playing} speed={speed} readOnly={readOnlyProject}
            onTogglePlaying={()=>setPlaying(value=>!value)} onRevisionChange={e=>{setPlaying(false);setHistoryIndex(Number(e.target.value));}} onSpeedChange={e=>setSpeed(Number(e.target.value))}
            onRestore={previewRestore} onReturnLive={()=>{setPlaying(false);setHistoryIndex(null);}} bookmarkName={bookmarkName} bookmarks={work.state.versionBookmarks||[]}
            onBookmarkNameChange={changeBookmarkName} onSaveBookmark={saveNamedVersion} onSelectBookmark={selectNamedVersion}/>}
          <ScientificToolDrawer open={scientificVisible} scrollRef={ordinarySurfaces.refs.tool} toolsWidth={presentation.panelWidths?.tools} shownPanel={shownPanel}
            destinationRequest={scientificDestinationRequest} readRecordedWorkspace={()=>workRef.current}
            onClose={() => { if(ordinarySurfaces.dismiss('tool'))retireScientificDestination(); }}
            keyedPanelIdentity={historyIndex===null?'live-'+work.id:historyPosition(work,historyIndex).key} replaySnapshot={historyPosition(work,historyIndex)}
            mutationsAllowed={!viewerProject} readOnly={historyIndex!==null} panelWorkspace={{...work,state:historyIndex===null?work.state:state}} panelState={historyIndex===null?work.state:state}
            workspaceId={work.id} workspaceRevision={work.revision} replayRevision={historyIndex} historyToken={{eventCount:work.events.length,headEventId:work.events.at(-1)?.id??null}}
            selection={range} importedSourceTracks={(historyIndex===null?work.state:state).tracks||[]} transcript={compatibleTranscript}
            onError={scientificToolError} onCreateSequence={(sequence,name)=>{setNewSequence(sequence);setNewName(name);setModal("new");}} onRecord={recordAnalysis}
            onInspectRun={inspectRun}
            onPublishSimulation={publishSimulation} onInputIntent={scientificInputIntent}
            onFocus={focusAnalysisResult} onApplyProposal={applySequenceProposal} onCreateProposal={openSequenceProposal} onAnnotate={annotate}
            annotationUserId={user.id} readAnnotationContext={readMotifAnnotationContext} readAnnotationEvidence={readSketchSubmissionEvidence} onOpenAnnotationRecovery={openSketchRecovery}
            onShowGuides={showGuides}/>
            <div className="browser-layout" style={{'--sequence-dock-height':`${Number.isFinite(shownView.dockHeight||28)&&(shownView.dockHeight||28)>0?Math.min(50,shownView.dockHeight||28):50}%`}}>
              <div className="browser-main">
                <section className="browser-card">
                  <ShortSceneHud genome={state.genome} chrom={state.chrom} mode={interactionMode} replaying={historyIndex!==null} onOpen={()=>workspaceCommands.invoke('view.scene-controls')}/>
                  {modal!=='scene-controls'&&sceneControlToolbar}
                  <div
                    className={`scene${dockOpen ? " scene-with-dock" : ""}`}
                    ref={sceneElement}
                    data-reference-source={referencePublication.source?'owned':stream?.sequenceStatus==='loading'?'pending':'legacy'}
                    tabIndex={0}
                    role="region"
                    aria-label="3D genome viewport"
                    aria-describedby="viewer-keyboard-hint"
                    aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
                    onPointerMoveCapture={event => { scenePointer.current = { x: event.clientX, y: event.clientY };viewerPointer.current=genomeControlOwnsInput(event)?null:{x:event.clientX,y:event.clientY,owner:viewerNavigationOwner}; }}
                    onPointerLeave={()=>{viewerPointer.current=null;}}
                    onContextMenu={event => {if(genomeControlOwnsInput(event))return;if(isAppleKeyboardPlatform(globalThis.navigator?.platform)&&event.ctrlKey){const start=contextGesture.current;contextGesture.current=null;if(!start||Math.hypot(event.clientX-start.x,event.clientY-start.y)<5)contextMenuActions.open({x:event.clientX,y:event.clientY,invoker:event.currentTarget,event,...(start?{ticket:start.ticket}:{})});}event.preventDefault();}}
                    onPointerDown={event => { if(genomeControlOwnsInput(event))return;if (secondaryPointerActivation(event)) contextGesture.current = { x: event.clientX, y: event.clientY,ticket:contextMenuActions.capture() }; }}
                    onPointerUp={event => {
                      const start = contextGesture.current;
                      if (!genomeControlOwnsInput(event)&&event.button === 2 && !(isAppleKeyboardPlatform(globalThis.navigator?.platform)&&event.ctrlKey) && start && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 5)
                        contextMenuActions.open({x:event.clientX,y:event.clientY,invoker:event.currentTarget,event,ticket:start.ticket});
                      contextGesture.current = null;
                    }}
                    onKeyDown={event => {
                      if(genomeControlOwnsInput(event))return;
                      typeFromScene(event);
                      if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
                        const bounds = event.currentTarget.getBoundingClientRect();
                        if(contextMenuActions.open({x:bounds.left+bounds.width/2,y:bounds.top+bounds.height/2,invoker:event.currentTarget,event}))event.preventDefault();
                      }
                    }}
                  >
                    <p id="viewer-keyboard-hint" className="viewer-keyboard-hint">{graphicsLost?'3D navigation is unavailable. Use the conventional sequence view or the 3D recovery control.':busy||navigationPreview?'Viewer camera navigation remains available while data or the current operation loads.':sceneLevel==='genome'?'Viewer focused: ↑/↓ zoom. The genome atlas has no single horizontal genomic axis; open a chromosome for ←/→ navigation.':'Viewer focused: ←/→ pan in the on-screen genomic direction; ↑/↓ zoom. If no horizontal genomic component is visible, pan vertically, orbit, or reset to head-on.'} <button type="button" disabled={graphicsLost} onClick={viewerNavigation.reset}>Reset navigation view</button></p>
                    <div className="scene-heading">
                      <span className="eyebrow" hidden={dockOpen && sceneLevel === "sequence" && shownView.span <= 3000}>
                        {sceneLevel === "genome" ? "GENOME OVERVIEW" : sceneLevel === "chromosome"
                          ? `${state.chrom.toUpperCase()} · WHOLE CHROMOSOME`
                          : shownView.span > 3000
                            ? "DNA STRUCTURE · COARSE LEVEL OF DETAIL"
                            : "MOLECULAR VIEW"}
                      </span>
                      <span className="scene-live">
                        {loadingTiles || busy ? (
                          <>
                            <Loader2 size={11} className="spin" />
                            {busy || "Streaming region"}
                          </>
                        ) : (
                          <>
                            <span className="status-dot" />{" "}
                            {shownView.span <= 180
                              ? "Base-pair detail"
                              : "Adaptive level of detail"}
                          </>
                        )}
                      </span>
                    </div>
                    <SceneBoundary onKeep={()=>setDockOpen(true)} onFailure={() => { setGraphicsLost(true);window.dispatchEvent(new Event('biolens-renderer-failed')); }} onRetry={()=>{if(activeDockDraft()||localDraft?.owner===work.id&&localDraft.sequence!==work.state.sequence)setKeepDraftDock(true);setGraphicsLost(false);}}>
                      <Suspense
                        fallback={
                          <div className="scene-fallback">
                            Loading 3D genome…
                          </div>
                        }
                      >
                        <GenomeScene prepareSignalObservation={prepareSignalObservation} referenceSourceReceipt={referencePublication.source} recordedInspectionPublishers={recordedPublishers} recordedDisplayReceiver={recordedDisplayReceiver} recordedDisplayReceipt={recordedNavigationReceipt} pinToolDragOwner={pinToolDragOwner.current} highlightPlacement={highlightPlacement} geneRegionStyles={state.genome==='custom'&&shownView.geneView?workingGeneStyles:undefined} graphicalSelection={graphicalSelection} atlasGenePublication={atlasGenePublication} atlasGenes={historyIndex===null?atlasGenes:undefined} wheelNavigation={viewportWheel} navigationPreferences={navigationPreferences}
                          navigationMeasurement={navigationMeasurement}
                          navigationLayerReaders={navigationLayerReaders}
                          intendedEdit={intendedEdit}
                          evidenceOrdinarySurface={{ref:ordinarySurfaces.refs.evidence,visible:evidenceVisible}}
                          registerViewerProjection={viewerNavigation.registerProjection}
                          viewerNavigationOwner={viewerNavigation.owner}
                          highlightStatusPortal={highlightStatusPortal}
                          onAnnotationDensityReport={annotationDensity.publish}
                          transcriptReportChannel={transcriptPresentation.channel}
                          transcriptScope={transcriptScope}
                          transcriptModels={transcriptModels}
                          transcriptPreparation={transcriptPreparation}
                          canInspectTranscript={canInspectTranscript}
                          onInspectTranscript={inspectTranscript}
                          onKeepConventional={()=>setDockOpen(true)}
                          workspaceId={work.id}
                          userId={user.id}
                          isLive={historyIndex===null}
                          historyIndex={historyIndex}
                          readSceneCardContext={readSceneCardContext}
                          onCardPlacementChange={(key,position)=>setPresentation(old=>{const cardPositions={...old.cardPositions};if(position)cardPositions[key]=position;else delete cardPositions[key];return {cardPositions};})}
                          state={sceneState}
                          view={{ ...shownView, dockOpen }}
                          data={trackData}
                          automaticTracks={automaticData.tracks}
                          chromosomeOverview={matchingOverview}
                          chromosomeOverviewStatus={chromosomeOverviewRead.status}
                          chromosomeOverviewError={chromosomeOverviewRead.error}
                          onRetryChromosomeOverview={chromosomeOverviewRead.retry}
                          workingGeneOverviewSource={workingGeneOverviewSource} workingGeneOverview={workingGeneOverview}
                          geneView={!!shownView.geneView}
                          chromosomes={chromosomes}
                          highlightChromosomeAssembly={chromosomeAssembly}
                          sceneLevel={sceneLevel}
                          interactionMode={interactionMode}
                          selectionDeletion={selectionDeletion}
                          strand={activeStrand}
                          readOnly={historyIndex !== null || !!busy || readOnlyProject}
                          selectedFeature={selected}
                          annotationDocument={inspectionDocument}
                          onDismissSelected={() => {}}
                          onInspect={feature => { stopFollowing();setSelected(feature); setPropertiesOpen(true); }}
                          onBoundary={offset => selectRange({ start: offset, end: offset }, true)}
                          onReferenceRange={({genome,chrom,start,end}) => {stopFollowing();setLensOpen(false);setSelected({kind:"Reference selection",name:"Selected reference region",genome,chrom,start,end,
                            anchor:{domain:"reference",kind:"interval",assembly:genome,contig:chrom,start,end}});}}
                          onEditAnchor={publishLensAnchor}
                          onPinPreview={preview => setPinPreview(preview ? { ...preview, observedAt: performance.now() } : null)}
                          previewBoundary={numericPinBoundary}
                          onPinnedCardsChange={cards => updateView({ pinnedCards: JSON.parse(JSON.stringify(cards)) })}
                          onAnnotationPresentation={(id, presentation) => submitPreparedAnnotation("updateAnnotation", { id, presentation }).catch(() => {})}
                          onUpdateAnnotation={payload=>submitPreparedAnnotation('updateAnnotation',payload)}
                          onAnnotationError={fail}
                          onRemoveAnnotation={id => submitPreparedAnnotation("removeAnnotation", { id }).catch(() => {})}
                          onPinPlace={payload => placePin(payload).catch(error => fail(error.message))}
                          onSketchCreate={payload => submitPreparedAnnotation("annotation", { kind: "locus-sketch", start: payload.anchor.start, end: payload.anchor.end,
                            label: "Locus sketch", strand: activeStrand, color: payload.style.color, points: payload.points, plane: payload.plane,
                            style: payload.style, shape: payload.shape }).catch(() => {})}
                          sketchShape={sketchShape}
                          annotationColor={color}
                          onContextLost={() => { setGraphicsLost(true);window.dispatchEvent(new Event('biolens-renderer-failed')); }}
                          onContextRestored={() => {if(activeDockDraft()||localDraft?.owner===work?.id&&localDraft.sequence!==work?.state.sequence)setKeepDraftDock(true);setGraphicsLost(false);}}
                          onRequestExact={coordinate => { updateView({ center: coordinate, span: 36, sceneLevel: "sequence", geneView: false }); setLensOpen(coordinate>=state.start&&coordinate<state.start+state.sequence.length); }}
                          onReferenceHighlight={target => {
                            try{return action("annotation",prepareBroadHighlight(target,workRef.current?.state,workRef.current?.id,{color,strand:activeStrand})).catch(() => {});}
                            catch(error){fail(error.message);}
                          }}
                          readHighlightOwner={()=>{const current=workRef.current,actor=statusIdentity.current?.userId,preview=navigationPreviewRef.current;return {workspaceId:current?.id,userId:actor,isLive:committedDraftAcceptance.current?.historyIndex===null,canEdit:authIdentity.current.phase==='verified'&&!!actor&&!!current&&(current.owner===actor||current.roles?.[actor]!=='viewer'),state:current?.state,revision:current?.revision,events:current?.events,generation:loadGeneration.current,interactionLifetime:committedSceneCardLifetime.current,navigation:preview?.workspaceId===current?.id?browsingState(preview.state):null};}}
                          onCommitHighlight={target=>{let payload;try{payload=prepareBroadHighlight(target,workRef.current?.state,workRef.current?.id,{color:target.color||color,strand:target.strand||activeStrand});}catch(error){error.highlightNotSubmitted=true;throw error;}return action('annotation',payload);}}
                          onHighlightNavigate={({context,anchor,onActivated})=>{
                            if(workRef.current?.id!==context.workspaceId||statusIdentity.current?.userId!==user?.id||committedDraftAcceptance.current?.historyIndex!==null)throw Error('The highlight owner changed.');
                            const span=Math.max(12,Math.min(context.size,100000));
                            if(context.domain==='project')return frameWorkingDNA({center:context.start+anchor,span,sceneLevel:'sequence',camera:null},{restoreTarget:false,onActivated});
                            const start=Math.max(0,Math.min(context.size-span,Math.floor(anchor-span/2)));
                            return navigate({genome:context.genome,chrom:context.chrom,start,end:start+span},{preserveSelection:true,onActivated});
                          }}
                          selectedRange={selectionWindowHidden?null:range}
                          onRange={(r, final) => selectRange(r, final)}
                          onCameraChange={camera => updateView({ camera })}
                          onGenomicPan={panGenome}
                          layout={layout}
                          onPinchView={pinchView}
                          onPinchChromosome={pinchChromosome}
                          onNavigate={(center, span) => {
                            if(historyIndex===null){updateView({center,span,sceneLevel:'sequence',geneView:false});return;}
                            if(workRef.current?.id!==work.id||statusIdentity.current?.userId!==user?.id||committedDraftAcceptance.current?.historyIndex!==historyIndex||![center,span].every(Number.isFinite))return;
                            const project=inspectionDocument.genome==='custom',start=project?inspectionDocument.start:0,end=project?start+inspectionDocument.sequence.length:chromosomes.find(c=>c.name===inspectionDocument.chrom)?.size||1e12;
                            span=Math.max(12,Math.min(4e9,span));const padding=project?Math.min(span,end-start)/2:span/2;
                            center=Math.max(start+padding,Math.min(Math.max(start+padding,end-padding),center));
                            setReplayView(previous=>({...shownView,...previous,center,span,sceneLevel:'sequence',geneView:false,camera:null}));
                          }}
                          onFocusRecord={focusSceneRecord}
                          onSelect={(feature,options)=>evidenceRecordCommands.select(feature,{...options,scene:true})}
                          onHover={setHover}
                          peers={shownPeers}
                          pointerChromosome={pointerChromosome}
                          canWheelOpenChromosome={c => {
                            if(committedSceneCardLifetime.current!==sceneCardLifetime||workRef.current?.id!==work.id||statusIdentity.current?.userId!==user?.id||historyIndex!==committedDraftAcceptance.current?.historyIndex)return false;
                            if(state.genome==='custom'){
                              const working=historyIndex===null?workRef.current.state:inspectionDocument;
                              return working?.genome==='custom'&&c?.name===working.chrom;
                            }
                            return historyIndex===null&&ownsChromosomeDescriptor(c,chromosomeMetadataScope.current,state.genome,chromosomeMetadataToken);
                          }}
                          onChromosome={async c => {
                            if(state.genome==='custom'){
                              if(workRef.current?.id!==work.id||statusIdentity.current?.userId!==user?.id||historyIndex!==committedDraftAcceptance.current?.historyIndex)return;
                              const working=historyIndex===null?workRef.current.state:inspectionDocument;
                              if(working?.genome!=='custom'||c.name!==working.chrom)return;
                              const patch={center:working.start+working.sequence.length/2,span:Math.max(72,working.sequence.length),sceneLevel:working.sequence.length>=5e6?'chromosome':'sequence',geneView:false,camera:null};
                              if(historyIndex!==null)setReplayView(previous=>({...working.view,...previous,...patch}));else frameWorkingDNA(patch);
                              return;
                            }
                            if(!ownsChromosomeDescriptor(c,chromosomeMetadataScope.current,state.genome,chromosomeMetadataToken))return;
                            const workspaceId=work.id,actor=user?.id;let generation=loadGeneration.current;
                            try {const pending=navigate({chrom:c.name,start:0,end:c.size});generation=loadGeneration.current;await pending;}catch(error){if(committedSceneCardLifetime.current===sceneCardLifetime&&workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor&&loadGeneration.current===generation&&committedDraftAcceptance.current?.historyIndex===historyIndex)fail(error.message);}
                          }}
                        />
                      </Suspense>
                    </SceneBoundary>
                    <AnnotationOverlay onNavigationLayers={viewportNavigationLayers.publish} key={work.id} workspaceId={work.id} userId={user.id} historyIndex={historyIndex} sourceRevision={state.sequenceRevision?.id} sourceVersion={declaredSourceVersion(state)} readSubmissionEvidence={readSketchSubmissionEvidence} submissionVersion={work.revision} onOpenRecovery={openSketchRecovery} showPreparation={interactionMode==='view-sketch'} color={color} annotations={state.freeformAnnotations || []}
                      active={interactionMode === "view-sketch" && historyIndex === null && !busy && !readOnlyProject} anchor={annotationAnchor}
                      onCreate={(payload,{operationId,issueTicket}={}) => {
                        return submitPreparedAnnotation("freeformAnnotation",payload,operationId,issueTicket);
                      }} onRemove={id => action("removeFreeformAnnotation", { id })} onError={fail} />
                    {(historyIndex===null&&bulkEditPreview||lensOpen && state.selection?.kind !== "interval-set" && !editorDockOpen) && <WorkspaceSequenceLens state={state} range={range} workspaceId={work.id} userId={user.id} readSubmissionEvidence={readSketchSubmissionEvidence} submissionVersion={work.revision} onOpenRecovery={openSketchRecovery} acknowledgedEvents={work.events} acknowledgedRevision={work.revision} historyIndex={historyIndex} readOnlyProject={readOnlyProject}
                      editFeedback={editFeedback.descriptor} onEditFeedback={editFeedback.publish} onDismissEditFeedback={editFeedback.dismiss} readEditEvidence={editFeedback.readEvidence}
                      sceneTypingRequest={sceneTyping?.status==='pending'&&sceneTyping.userId===user.id&&sceneTyping.workspaceId===work.id&&sceneTyping.surface==='lens'?sceneTyping:null}
                      syncPaused={syncPause.paused} canSyncDraft={canSyncDraft} color={color} bulkEditPreview={bulkEditPreview} activeStrand={activeStrand} focusToken={focusToken}
                      onBulkPreviewChange={setBulkEditPreview} onEditorDraft={editFeedback.acceptDraft} onEditorRange={r=>selectRange(r,false)} onEdit={editDNA} onAnnotate={(payload,{operationId,issueTicket}={})=>submitPreparedAnnotation("annotation",payload,operationId,issueTicket)} onUndo={()=>undo(false)} onRedo={()=>undo(true)} registerUndoTargetProvider={retainedUndo.registerUndoTargetProvider} undoStatus={retainedUndo.status} onError={fail}
                      onReverseStrand={()=>updateView({strand:activeStrand==="+"?"-":"+"})}
                      lensAnchors={lensAnchors} lensAnchorScope={lensAnchorScope} sceneElement={sceneElement} onClose={()=>setLensOpen(false)}/>}
                    {hover && <SceneTooltip feature={hover} chrom={state.chrom} sceneRef={sceneElement} pointerRef={scenePointer}/>}
                    {sceneLegend}
                  </div>
                  {noteEditor && state.annotations.find(a => a.id === noteEditor) && <AnchoredNoteEditor sequenceLength={state.sequence.length} key={`${work.id}:${noteEditor}`} workspaceId={work.id} userId={user.id} readOnly={historyIndex!==null||readOnlyProject} annotation={state.annotations.find(a => a.id === noteEditor)} onSave={payload => submitPreparedAnnotation("updateAnnotation", payload)} onClose={() => setNoteEditor(null)} onError={fail}/>}
                  {modal!=='scene-controls'&&sceneControlContext}
                  {(state.deletedAnnotations || []).filter(a => a.mappingStatus === "deleted-target").length > 0 && <button className="deleted-target-marker" onClick={() => setModal("annotations")}>{state.deletedAnnotations.filter(a => a.mappingStatus === "deleted-target").length} annotations have deleted targets</button>}
                  {["pin", "highlight", "text"].includes(interactionMode) && <ExactTools highlightPlacement={highlightPlacement} onHighlightPlacementChange={value=>{if(!['drag','clicks'].includes(value))return;try{runLocalPresentation(()=>setHighlightPlacement(value));}catch(error){setNotice(error.message);}}} state={state} range={range} strand={activeStrand} mode={interactionMode} preview={pinPreview}
                    key={`${preparedNoteOwner}:${preparedNotePanel}`} noteText={preparedNote} onNoteTextChange={setPreparedNote} onDiscardNote={()=>setPreparedNote('')} draftStatus={preparedNoteStatus}
                    color={color} onColor={setColor}
                    previewBoundary={numericPinBoundary} onPreviewBoundary={setNumericPinBoundary}
                    onSelectIntervals={selectIntervals}
                    selectionIntent={selectionIntent} selectionScope={scientificTaskOwner} selectionToken={exactSelectionToken} onReconcileSelection={reconcileExactSelections}
                    mutationAvailability={exactToolsAvailability.mutationAvailability} rangeAvailability={exactToolsAvailability.rangeAvailability}
                    onRange={prepareExactRange} onPreviewRange={previewExactRange} onPin={placePin} onAnnotation={payload => annotateExact(payload,{scope:scientificTaskOwner,selectionToken:exactSelectionToken,propagateError:true})} onClose={() => chooseTool("orbit")} onError={error => fail(error.message || error)}/>}
                  {interactionMode === "draw" && <div className="annotation-help"><strong>LOCUS SKETCH</strong><span>Plane stays fixed while drawing; vector strokes follow this locus after release.</span>
                    <select aria-label="Sketch shape" value={sketchShape} onChange={e => setSketchShape(e.target.value)}>{["pen", "arrow", "rectangle", "ellipse"].map(shape => <option key={shape}>{shape}</option>)}</select>
                    <label>Color <input aria-label="Locus sketch color" type="color" value={color} onChange={e => setColor(e.target.value)}/></label>
                    <NumericSketchTools workspaceId={work.id} userId={user.id} historyIndex={historyIndex} readSubmissionEvidence={readSketchSubmissionEvidence} submissionVersion={work.revision} onOpenRecovery={openSketchRecovery} state={state} view={shownView} range={range} strand={activeStrand} shape={sketchShape} color={color} readOnly={historyIndex!==null||readOnlyProject||!!busy} onCreate={(payload,{operationId,issueTicket}={})=>submitPreparedAnnotation('annotation',locusSketchAnnotationPayload(payload,activeStrand),operationId,issueTicket)} onError={fail}/>
                    <button onClick={() => setModal("annotations")}>Erase or manage strokes</button><button onClick={() => chooseTool("orbit")}>Done</button></div>}
                  {interactionMode === "view-sketch" && <div className="annotation-help annotation-help--viewport">
                    <strong>FREE-FORM PEN</strong><span>Draw anywhere · double-click to type a note · no base snapping</span>
                    <small>Viewport notes, not genomic coordinates. Bound to this region and zoom.</small>
                    <label>Color <input aria-label="Free-form annotation color" type="color" value={color} onChange={e => setColor(e.target.value)}/></label>
                    <button onClick={() => setInteractionMode("orbit")}>Done</button>
                    <button onClick={()=>workspaceCommands.invoke('annotations.open')}>Manage saved viewport marks</button>
                  </div>}
                  {modal!=='scene-controls'&&sceneControlFooter}
                  <WorkspaceSequenceDock state={state} editorStrand={dockEditorStrand} editorState={dockEditorState} editorRange={dockEditorRange} editorViewport={dockEditorViewport} editorReadOnly={dockEditorReadOnly} editorReadOnlyDescription={dockEditorReadOnlyDescription} range={range} workspaceId={work.id} userId={user.id} readSubmissionEvidence={readSketchSubmissionEvidence} submissionVersion={work.revision} onOpenRecovery={openSketchRecovery} interactionMode={interactionMode} acknowledgedEvents={work.events} acknowledgedRevision={work.revision} historyIndex={historyIndex} readOnlyProject={readOnlyProject}
                      editFeedback={editFeedback.descriptor} onEditFeedback={editFeedback.publish} onDismissEditFeedback={editFeedback.dismiss} readEditEvidence={editFeedback.readEvidence}
                      annotationFocusRequest={contextMenuActions.annotationFocusRequest} annotationInputRef={contextMenuActions.annotationRef} sceneTypingRequest={sceneTyping?.status==='pending'&&sceneTyping.userId===user.id&&sceneTyping.workspaceId===work.id&&sceneTyping.surface==='dock'?sceneTyping:null}
                      syncPaused={syncPause.paused} canSyncDraft={canSyncDraft} color={color} bulkEditPreview={bulkEditPreview} activeStrand={activeStrand} focusToken={focusToken}
                      intendedEdit={intendedEdit}
                      onBulkPreviewChange={setBulkEditPreview} onEditorDraft={editFeedback.acceptDraft} onEditorRange={dockEditorReadOnly?undefined:onDockEditorRange} onEdit={editDNA} onAnnotate={(payload,{operationId,issueTicket}={})=>submitPreparedAnnotation("annotation",payload,operationId,issueTicket)} onUndo={()=>undo(false)} onRedo={()=>undo(true)} registerUndoTargetProvider={retainedUndo.registerUndoTargetProvider} undoStatus={retainedUndo.status} onError={fail}
                      onReverseStrand={()=>updateView({strand:activeStrand==="+"?"-":"+"})}
                    dockOpen={dockOpen} editorDockOpen={editorDockOpen} tracksVisible={tracksVisible} graphicsLost={graphicsLost} shownView={shownView} advancedEditing={advancedEditing}
                    stream={referencePublication.source?undefined:stream} referenceStreamPresent={!!stream} referencePreviewControl={referencePublication.source?referencePreview.control:undefined} canOpenStream={canOpenStream} navigationPending={!!navigationPreview} sceneLevel={sceneLevel} browsingOutsideProject={browsingOutsideProject} hasWorkingSequence={work.state.sequence.length>0} visibleReference={visibleReference}
                    trackData={trackData} peers={shownPeers} navigationOwner={referenceIntent.token} isNavigationCurrent={referenceIntent.isCurrent} onDockHeightChange={e=>updateView({dockHeight:Number(e.target.value)})} onToggleAdvanced={()=>{setAdvancedEditing(open=>!open);setPanel("edit");}} onCloseEditor={()=>{setDockOpen(false);setAdvancedEditing(false);}}
                    onHideTracks={()=>setPresentation({tracksOpen:false})} onOpenStream={openStream} onFrameOpenedDNA={frameOpenedDNA} onSelectFeature={evidenceRecordCommands.select} onHover={setHover} onRange={selectRange} graphicalSelection={graphicalSelection} onZoom={zoom} onNavigateView={pinchView}/>
                  {stream && !dockOpen && (
                    <div className="stream-note">
                      Browsing a streamed reference region.{" "}
                      <button disabled={!canOpenStream||!!navigationPreview} onClick={openStream}>
                        Open this region for editing
                      </button>
                    </div>
                  )}
                </section>
                <SettingsDestinationProvider request={settingsDestinationRequest} owner={settingsSourceOwner} panel="history" open={historyVisible&&shownPanel==='history'}>
                  <WorkspaceHistoryPanel open={historyVisible&&shownPanel==='history'} navigationOwner={referenceIntent.token} isNavigationCurrent={referenceIntent.isCurrent} filterOwner={historyFilterOwner} filterOpening={historyFilterOpening} isCurrentFilterOwner={isCurrentHistoryFilterOwner} scrollRef={ordinarySurfaces.refs.history} layout={layout} headRevision={work.revision} historyIndex={historyIndex} playing={playing} speed={speed} readOnly={readOnlyProject}
                    diffFrom={diffFrom} diff={diff} historyTargetIsDraft={historyTarget.isDraft} historyInitial={work.initial} events={work.events} bookmarkName={bookmarkName} bookmarks={work.state.versionBookmarks||[]}
                    onBookmarkNameChange={changeBookmarkName} onSaveBookmark={saveNamedVersion} onSelectBookmark={selectNamedVersion}
                    onReturnLive={() => {
                          setHistoryIndex(null);
                          setPlaying(false);
                        }} onClose={() => activatePanel("explore")}
                    onPlay={() => {
                          if (playing) setPlaying(false);
                          else {
                            if (
                              historyIndex === null ||
                              historyIndex >= work.events.length
                            )
                              setHistoryIndex(0);
                            setPlaying(true);
                          }
                        }} onStop={() => {
                          setPlaying(false);
                          setHistoryIndex(0);
                        }} onRestore={previewRestore}
                    onSelectEvent={revision=>{setHistoryIndex(revision);setPlaying(false);}}
                    onSpeedChange={(e) => setSpeed(Number(e.target.value))} onRevisionChange={(e) => {
                        setHistoryIndex(Number(e.target.value));
                        setPlaying(false);
                      }} onDiffFromChange={(e) => setDiffFrom(Number(e.target.value))}/>
                </SettingsDestinationProvider>
                {shownPanel === "edit" && advancedEditing ? (
                  <AdvancedRangeEditor graphicalSelection={graphicalSelection} selectionSourceScope={advancedScope.sourceScope} onCoordinateConventionChange={value=>{if(!advancedCoordinateDraft.dirty&&advancedCoordinateDraft.reviewScope.isCurrent(advancedCoordinateDraft.reviewScope.owner))setPresentation({coordinateConvention:value});}} layout={layout} shownPanel={shownPanel} sequence={state.sequence} start={state.start} range={range}
                    onPrepareEdit={prepareAdvancedEdit} onConfirmEdit={applyPreparedEdit} reviewScope={advancedCoordinateDraft.reviewScope} coordinateDraft={advancedCoordinateDraft} strand={activeStrand}
                    editFeedback={editFeedback.descriptor} onDismissEditFeedback={editFeedback.dismiss}
                    replacementDNA={editSequence} annotationLabel={annotation} color={color} annotations={state.annotations} mutationDisabled={historyIndex!==null||readOnlyProject||state.browsingReference===true} mutationUnavailableReason={state.browsingReference?'Return to the working project before editing reference DNA.':null}
                    onClose={() => setAdvancedEditing(false)} onExport={() =>
                          download(
                            "biolens-sequence.fasta",
                            ">" +
                              state.name +
                              " " +
                              state.genome +
                              " " +
                              state.chrom +
                              ":" +
                              (state.start + 1) +
                              "-" +
                              state.end +
                              "\n" +
                              (state.sequence.match(/.{1,80}/g) || []).join(
                                "\n",
                              ),
                            "text/plain",
                          )}
                    onSelectRange={next=>selectRange(next,!readOnlyProject,{selectOnly:!readOnlyProject})} onApplyEdit={applyEdit} onAnnotate={() => annotate()}
                    onRemoveAnnotation={id=>action("removeAnnotation",{id}).catch(()=>{})}
                    onStartChange={(e) =>
                                setRange((r) => ({
                                  ...r,
                                  start: Number(e.target.value),
                                }))} onEndChange={(e) =>
                                setRange((r) => ({
                                  ...r,
                                  end: Number(e.target.value),
                                }))}
                    onReplacementChange={(e) =>
                            setEditSequence(e.target.value.toUpperCase())} onAnnotationChange={changeAnnotation} onColorChange={(e) => setColor(e.target.value)}/>
                ) : null}
              </div>
              <WorkspaceInspector open={inspectorVisible} scrollRef={ordinarySurfaces.refs.inspector} width={presentation.panelWidths?.inspector} selected={selected} originalRecordsScope={originalRecordsScope} tracks={state.tracks} annotationInspection={annotationInspection} isLive={historyIndex===null}
                savedRegionScope={savedRegionScope} onFrameSavedRegion={frameSavedAnnotationRegion} onCopySavedRegion={copySavedAnnotationRegion}
                transcriptModels={transcriptModels} transcriptPreparation={transcriptPreparation} transcriptScope={transcriptScope} canInspectTranscript={canInspectTranscript} onInspectTranscript={inspectTranscript}
                onClose={() => {if(ordinarySurfaces.dismiss('inspector'))setPropertiesOpen(false);}} onShowProject={showInspectedProject} onBrowseReference={browseInspectedReference}
                onOpenFeature={openInspectedFeature} onHistory={() => activatePanel("history")} decode={decode}
                assembly={state.genome} chrom={state.chrom} annotationLibrary={state.annotationLibrary} sequenceLength={state.sequence.length} gcContent={sequenceGCContent}
                annotationCount={state.annotations.length} source={state.source} user={user} peers={peers}/>
            </div>
        </main>
      </div>
          <WorkspaceStatusbar {...workspaceStatusProps} commands={workspaceCommands}/>
      <StudioContextMenu position={contextMenu} rootRef={workspaceRoot} scope={contextMenuActions.scope} readAction={contextMenuActions.readAction} onClose={contextMenuActions.close} onTab={contextMenuActions.prepareTab}
        onFrame={contextMenuActions.frame} onSelect={contextMenuActions.select} onEdit={contextMenuActions.edit}
        onHighlightClicks={contextMenuActions.highlightClicks} onAnnotate={contextMenuActions.annotate} onProperties={contextMenuActions.properties} onSearch={contextMenuActions.search}/>
      <FirstVisitTutorialInvitation actorId={user.id} sessionOwner={commandSession} firstVisit={user?.newSession===true}
        dialogOpen={!!modal||tutorialOpen||!!noteEditor||!!contextMenu} inputActive={tutorialBarriers.inputActive} gestureActive={tutorialBarriers.gestureActive} composing={tutorialBarriers.composing}
        isCurrent={()=>{const barriers=tutorialBarriers.readCurrent();return authIdentity.current===commandSession&&isCommandOwnerCurrent()&&settingsSourceGuard(workRef.current)&&!barriers.inputActive&&!barriers.gestureActive&&!barriers.composing;}} onStart={openTutorial}/>
      {tutorialOpen&&user?.id&&work&&<TutorialWindow userId={user.id} currentLayout={layout} collapsed={tutorialCollapsed} modalOpen={modal} onToggle={ownedTutorial.toggle} onClose={ownedTutorial.close} focusRef={ownedTutorial.focusRef} surfaceRef={ownedTutorial.surfaceRef} onApply={applyTutorialSetup} commands={workspaceCommands} onTask={id=>ownedTutorial.handoff(()=>workspaceCommands.invoke(id))} navigationPreferences={navigationPreferences}/>}
      {modal === 'workspace-menu' && <SettingsDestinationProvider request={settingsDestinationRequest} owner={settingsSourceOwner} panel="workspace-menu" open={true}><WorkspaceMenuDialog commands={workspaceCommands} onClose={()=>{retireSettingsDestination();setModal(null);}}>{workspaceMenubar}</WorkspaceMenuDialog></SettingsDestinationProvider>}
      {modal === 'commands' && <CommandPaletteDialog initialQuery={shellMenuQuery} onClose={()=>setModal(null)} context={workspaceCommands.context} handlers={workspaceCommands.handlers}
        readContext={workspaceCommands.readContext} readHandlers={workspaceCommands.readHandlers}/>}
      {modal === "new" && <NewWorkspaceDialog name={newName} sequence={newSequence} preview={newSequencePreview} pending={documentCreationPending} pendingLabel={documentSubmission?.label} onNameChange={e=>{documentInputIntent();setNewName(e.target.value);}}
        onSequenceChange={e=>{documentInputIntent();setNewSequence(e.target.value);}} onCreate={newDocument} onClose={()=>setModal(null)}/>}
      {modal === "rename" && <RenameWorkspaceDialog name={renameDraft.name} targetName={work.state.name} workspaceId={work.id}
        pending={renameDraft.pending} disabled={renameDraft.disabled} readOnly={renameDraft.readOnly} reason={renameDraft.reason} message={renameDraft.message} status={renameDraft.status} storageMessage={renameDraft.storageMessage}
        onNameChange={renameDraft.changeName} onClose={renameDraft.close} onSave={renameDraft.save}/>}
      {modal==='export'&&exportCenter.snapshot&&<WorkspaceExportDialog snapshot={exportCenter.snapshot} available={exportCenter.available} busy={exportCenter.busy} phase={exportCenter.phase} rowStatus={exportCenter.rowStatus} onExport={exportCenter.exportRow} onClose={exportCenter.close}/>}
      {modal === "share" && <WorkspaceShareDialog invite={invite} role={inviteRole} effectiveRole={inviteEffectiveRole} status={inviteStatus} onRefresh={()=>share()} replaceAllowed={work.owner===user?.id} onClose={()=>setModal(null)}
        onRoleChange={e=>setInviteRole(e.target.value)} onReplace={()=>share(true)} onCopy={async () => {
              if(!invite||inviteStatus!=='ready')return;
              try {
                await navigator.clipboard.writeText(invite);
                setNotice("Invitation copied.");
              } catch {
                setNotice("Select and copy the invitation link above.");
              }
            }}/>}
      {accountDialog}
      {modal === "tracks" && <SourceCatalogDialog workspaceId={work.id} genome={state.genome} enabledTracks={work.state.tracks} readOnly={historyIndex!==null} mutationsAllowed={!readOnlyProject} isOwnerCurrent={isCatalogOwnerCurrent} onClose={()=>{if(isCatalogOwnerCurrent())setModal(null);}} onAdd={payload=>{
            if(!isCatalogOwnerCurrent() || historyIndex!==null || readOnlyProject || workRef.current?.id!==work.id || browsingState(workRef.current.state).genome!==state.genome)return Promise.reject(new Error('The workspace or assembly changed. Reopen the source catalog for the intended context.'));
            return action('track',payload);
          }}/>}
      {modal === 'scene-controls' && <SettingsDestinationProvider request={settingsDestinationRequest} owner={settingsSourceOwner} panel="scene-controls" open={true}><SceneControlsDialog legend={sceneLegend} onClose={()=>{retireSettingsDestination();setModal(null);}} toolbar={sceneControlToolbar} footer={sceneControlFooter} context={sceneControlContext} caption={sceneLevel==='genome'?atlasCaption(state,sceneChromosomeLayout(state,chromosomes)):null}
        location={<WorkspaceHeaderNotices organisms={organisms} assembly={state.genome} chrom={state.chrom} workspaceName={state.name} onRename={()=>workspaceCommands.invoke('workspace.rename')} renameCommand={workspaceCommands.resolve('workspace.rename')} replaying={historyIndex!==null} center={shownView.center} span={shownView.span} source={state.source} openSpan={formatSpan(state.sequence.length)} revision={historyIndex??work.revision}/>}/></SettingsDestinationProvider>}
      {modal === 'workspace-status' && <SettingsDestinationProvider request={settingsDestinationRequest} owner={settingsSourceOwner} panel="workspace-status" open={true}><WorkspaceStatusDialog statusProps={workspaceStatusProps} commands={workspaceCommands} timing={navigationTiming} onClose={()=>{retireSettingsDestination();setModal(null);}}/></SettingsDestinationProvider>}
      {modal === 'activity' && <WorkspaceActivityDialog workspaceId={work.id} actorId={user.id} scopeOwner={settingsSourceOwner} sessionToken={commandSession} readOnly={viewerProject||historyIndex!==null} historical={historyIndex!==null} isCurrent={isActivityOwnerCurrent} cancellation={activityCancellation} onClose={()=>setModal(null)}/>}
      {modal === 'workspace-hints' && <NavigationHintsDialog mode={interactionMode} highlightPlacement={highlightPlacement} navigationPreferences={navigationPreferences} readOnly={readOnlyProject} replaying={historyIndex!==null} level={sceneLevel} scope={hintsScope} readCommand={workspaceCommands.readCommand} onCommand={invokeHintCommand} onClose={closeNavigationHints} onDismiss={dismissNavigationHints}/>}
      {modal === 'chromosome-metadata' && <ChromosomeMetadataDialog message={chromosomeMetadataMessage(state.genome,currentChromosomeMetadataStatus,chromosomes.length>0)} pending={currentChromosomeMetadataStatus.status==='pending'} onRetry={retryChromosomeMetadata} onClose={()=>setModal(null)}/>}
      {modal === "restore-preview" && restorePreview && <VersionRestoreDialog preview={restorePreview} current={restorePreviewCurrent()} readOnly={readOnlyProject} onClose={()=>setModal(null)} onConfirm={confirmVersionRestore}/>}
      {modal === "import" && <WorkspaceImportDialog state={state} referenceState={work.state} chromosomes={chromosomes} workspaceId={work.id} revision={work.revision} pending={documentCreationPending} onInputIntent={documentInputIntent} onImport={importData} onError={fail} onClose={()=>setModal(null)}/>}
      {runSnapshotInspection?.workspaceId===work.id&&<RunSnapshotInspection key={`${runSnapshotInspection.inspection.identity.runId}:${runSnapshotInspection.inspection.target.start0}:${runSnapshotInspection.inspection.target.end0}`} inspection={runSnapshotInspection.inspection} onClose={()=>setRunSnapshotInspection(null)}/>}
      {modal === "annotations" && <AnnotationManagerDialog readContext={readMotifAnnotationContext} onClose={() => setModal(null)} workspaceId={work.id} userId={user.id} isLive={historyIndex===null} state={inspectionDocument} range={range} chromosomes={annotationManagerChromosomes} referenceState={state} referenceChromosomes={chromosomes} readOnly={historyIndex!==null||readOnlyProject} selectionAvailable={annotationManagerSelectionAvailable} browsingReference={!!state.browsingReference} canEditNote={annotationManagerCommands.canEditNote} onReturnWorking={annotationManagerCommands.onReturnWorking} onAction={annotationManagerCommands.onAction} onEditNote={annotationManagerCommands.onEditNote} onError={error => fail(error.message || error)} onFocus={annotationManagerCommands.onFocus}>
        <ViewportInkList annotations={inspectionDocument.freeformAnnotations||[]} workspaceId={work.id} userId={user.id} isLive={historyIndex===null} readOnly={readOnlyProject||historyIndex!==null}
          returnFocusBeforeClose={true} inspectionScope={inkInspectionScope} readRestoreAvailability={readInkRestoreAvailability} onRestoreSavedView={restoreInkView}
          onRemove={id=>{const current=workRef.current,actor=statusIdentity.current?.userId;if(current?.id!==work.id||actor!==user?.id)return;if(!canDispatchWorkspaceRecovery())throw Error('Return to the live, editable workspace and finish navigation before removing saved viewport ink.');if(!currentInkConnection())return;return action('removeFreeformAnnotation',{id});}} onError={fail}/>
      </AnnotationManagerDialog>}
      {modal === 'layout-arrangement' && <SettingsDestinationProvider request={settingsDestinationRequest} owner={settingsSourceOwner} panel="layout-arrangement" open={true}><LayoutArrangementDialog layoutStorageError={layoutError} legacyMigration={legacyMigration} onImportLegacy={importLegacyArrangement} onKeepWorkspace={keepWorkspaceArrangement} layout={layout} presentation={presentation} onChange={setPresentation} draftOwner={layoutDraftOwner} draftOpening={layoutDraftOpening} isCurrentDraft={isCurrentLayoutDraft} onClose={()=>{retireSettingsDestination();setModal(null);}}/></SettingsDestinationProvider>}
      {modal === "features" && <FeatureListDialog data={{...trackData,overlays:state.overlays}} view={shownView} onSelect={(feature,options) => { if(evidenceRecordCommands.select(feature,options)!==false)setModal(null); }} onClose={()=>setModal(null)}/>}
      {modal === "conflicts" && <RecoveryConflictDialog store={actionStatus} identity={statusIdentity.current} readLocalEntries={()=>recoveryJournal.list({workspaceId:work.id,userId:user.id})}
        events={work.events} syncPaused={syncPause.paused} recoveryRetryStatus={recoveryRetryStatus?.workspaceId===work.id&&recoveryRetryStatus?.userId===user.id?recoveryRetryStatus:null}
        onResumeExisting={()=>{if(authIdentity.current.phase!=='verified'||workRef.current?.id!==work.id||statusIdentity.current?.userId!==user.id||!canDispatchWorkspaceRecovery())return;setSyncPaused({workspaceId:work.id,userId:user.id},false);}}
        onRetryExisting={()=>{if(authIdentity.current.phase!=='verified'||workRef.current?.id!==work.id||statusIdentity.current?.userId!==user.id||!canDispatchWorkspaceRecovery())return;const retry=recoveryRetry.current;if(retry?.workspaceId===work.id&&retry.userId===user.id&&!['waiting','retrying'].includes(retry.controller.state().status))retry.controller.start();}}
        conflicts={work.conflicts||[]} range={range} readOnly={readOnlyProject||historyIndex!==null} onClose={closeRecoveryDialog} onInspectCopy={inspectRecoveryCopy} onOpenPreparation={openRecoveryPreparation} readItemAction={readRecoveryItemAction}
        onExportAll={()=>download("biolens-pending-operations.json",JSON.stringify(recoveryJournal.list({workspaceId:work.id,userId:user.id}),null,2))}
        onExportEntry={entry=>download("biolens-unapplied-proposal.json",JSON.stringify(entry,null,2))}
        onArchive={entry=>{try{recoveryJournal.archive(entry.request);setRecoveryCount(recoveryJournal.list({workspaceId:work.id,userId:user.id}).length,{workspaceId:work.id,userId:user.id});window.dispatchEvent(new Event("online"));}catch(error){fail(error.message);}}}
        onResolve={resolvePreservedConflict} onPrepareConflict={preparePreservedConflict} onConfirmConflict={applyPreparedConflict} reviewScope={conflictReviewScope} readConflictAttempt={readConflictAttempt} subscribeConflictAttempts={subscribeConflictAttempts} conflictAttemptsSnapshot={conflictAttemptsSnapshot} conflictReferences={conflictReferences}
        onReadConflictStatus={()=>{if(!conflictReviewScope.isReadCurrent(conflictReviewScope.owner))return Promise.reject(Error("This recovery opening is no longer current."));return readSavedWorkspace({workspaceId:work.id,userId:user.id,generation:surfaceGeneration,reason:"conflict-reconciliation",isCurrent:()=>conflictReviewScope.isReadCurrent(conflictReviewScope.owner)}).then(result=>{if(result.status!=="available")throw Error("Saved conflict status could not be read.");});}}/>}
    </div></RecoveryOverviewProvider></NavigationViewAdmissionContext.Provider></NavigationPreferencesContext.Provider></WindowArrangementContext.Provider>
  ));
}
