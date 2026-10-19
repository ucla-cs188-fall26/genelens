import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  lazy,
  Suspense,
  useMemo,
  useSyncExternalStore,
  startTransition,
} from "react";
import {useReducedMotion} from './use-reduced-motion.js';
import {useModalSession} from './use-modal-session.js';
import {useWorkspaceRecovery} from './use-workspace-recovery.js';
import {createAuthSessionController} from '../shared/auth-session-controller.js';
import {useCommitDiagnostic} from './use-commit-diagnostic.js';
import {beginPhaseRender,endPhaseRender,recordPhasePublication} from '../shared/phase-diagnostic.js';
import {recordDiagnosticTrigger} from '../shared/commit-diagnostic.js';
import {acknowledgedLocalDraft} from '../shared/acknowledged-local-draft.js';
import {createAutomaticPublisher,projectOverviewTracks,captureAutomaticEvidence} from '../shared/automatic-presentation.js';
import {createAutomaticProjectionReader} from '../shared/automatic-projection-reader.js';
import {selectedPrimerTracks} from '../shared/primer-pair-selection.js';
import {resolveResultNavigation} from '../shared/result-navigation.js';
import {createRunSnapshotInspection} from '../shared/run-snapshot-inspection.js';
import RunSnapshotInspection from './RunSnapshotInspection.jsx';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
import {acceptEditorDraft,editorDraftOrigin} from '../shared/accept-editor-draft.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {createActionStatus} from '../shared/action-status.js';
import {createPendingActionIdentities} from '../shared/pending-action-identities.js';
import GraphicsRecoveryNotice from './GraphicsRecoveryNotice.jsx';
import SceneBoundary from './SceneBoundary.jsx';
import WorkspaceStatusbar from './WorkspaceStatusbar.jsx';
import {historyPosition} from '../shared/history-position.js';
import {
  Dna,
  BrainCircuit,
  LineChart,
  ChevronDown,
  Layers,
  MousePointer2,
  History,
  Users,
  FlaskConical,
  Download,
  Settings2,
  Play,
  Pause,
  Check,
  X,
  BookOpen,
  Menu,
  Loader2,
  Wifi,
  WifiOff,
  Scissors,
} from "lucide-react";
import { diffChars } from "diff";
import { visibleHistoryDiff, historyComparisonTarget } from '../shared/visible-history-diff.js';
import { api, download } from "./api.js";
import {
  initialState,
  replay,
  applyAction,
  transformEdit,
  mapSelectionAfterEdit,
  gestureView,
  BASE_COLORS,
  complement,
  reverseComplement,
} from "../shared/model.js";
import SequenceTracks from "./SequenceTracks.jsx";
import InlineSequenceEditor from "./InlineSequenceEditor.jsx";
import {useWorkspaceField,useToolDraftStatus} from './use-workspace-field.js';
import { StudioContextMenu } from "./StudioChrome.jsx";
import LayoutArrangementDialog from './LayoutArrangementDialog.jsx';
import CommandPaletteDialog from './CommandPaletteDialog.jsx';
import FeatureListDialog from './FeatureListDialog.jsx';
import TutorialWindow from './TutorialWindow.jsx';
import WorkspaceModebar from './WorkspaceModebar.jsx';
import WorkspaceCollectionSidebar from './WorkspaceCollectionSidebar.jsx';
import WorkspaceHeaderNotices from './WorkspaceHeaderNotices.jsx';
import WorkspaceMenubar from './WorkspaceMenubar.jsx';
import GenomeSearch from './GenomeSearch.jsx';
import WorkspaceLayoutSwitch from './WorkspaceLayoutSwitch.jsx';
import WorkspaceHeaderActions from './WorkspaceHeaderActions.jsx';
import ScientificToolDrawer from './ScientificToolDrawer.jsx';
import HistoricalPlaybackControls from './HistoricalPlaybackControls.jsx';
import WorkspaceHistoryPanel from './WorkspaceHistoryPanel.jsx';
import AdvancedRangeEditor from './AdvancedRangeEditor.jsx';
import {NewWorkspaceDialog,RenameWorkspaceDialog} from './WorkspaceCreationDialogs.jsx';
import AccountDialog from './AccountDialog.jsx';
import WorkspaceImportDialog from './WorkspaceImportDialog.jsx';
import AnnotationManagerDialog from './AnnotationManagerDialog.jsx';
import VersionRestoreDialog from './VersionRestoreDialog.jsx';
import RecoveryConflictDialog from './RecoveryConflictDialog.jsx';
import WorkspaceViewportToolbar from './WorkspaceViewportToolbar.jsx';
import WorkspaceViewFooter from './WorkspaceViewFooter.jsx';
import './tutorial.css';
import {keyboardControlOwnsEvent,keyboardTextOwnsEvent} from '../shared/keyboard-ownership.js';
import {preparedAnnotationScope,preparedAnnotationLabel} from '../shared/prepared-annotation.js';
import {markAnnotationInspection,resolveAnnotationInspection} from '../shared/annotation-inspection.js';
import {resolveFeatureContext} from '../shared/feature-context.js';
import {captureWorkingTarget,advanceWorkingTarget,resolveWorkingTarget} from '../shared/working-target.js';
import WorkspaceInspector from './WorkspaceInspector.jsx';
import WindowResize, {WindowArrangementContext} from './PersistedWindowResize.jsx';
import NumericSketchTools from './NumericSketchTools.jsx';
import AnnotationOverlay from "./AnnotationOverlay.jsx";
import SceneTooltip from "./SceneTooltip.jsx";
import GenomeContext from "./GenomeContext.jsx";
import { ExactTools, AnchoredNoteEditor } from "./WorkspaceTools.jsx";
import { parseImport } from "../shared/import-format.js";
import { projectExportState, projectFastaExport } from '../shared/project-fasta.js';
import {hasPendingWorkingDraft,sceneAnalyses} from '../shared/scene-analysis-state.js';
import { createProjectArchive, verifyProjectArchive } from "../shared/project-archive.js";
import {serializeProjectArchive} from "../shared/archive-download.js";
import { viewAcknowledged } from "../shared/presentation-sync.js";
import { referenceTile, referenceExcerpt } from "../shared/sequence-navigation.js";
import { geneExons } from "../shared/gene-annotation.js";
import {exportAnnotationBed} from '../shared/annotation-export.js';
import {exportVariantVcf} from '../shared/variant-export.js';
import * as recoveryJournal from "./recovery-journal.js";
import {syncPauseState,setSyncPaused,subscribeSyncPause,isSyncPaused} from './sync-pause.js';
import {retryableRecoveryError} from '../shared/recovery-retry-controller.js';
import { useLayoutPreferences } from './use-layout-preferences.js';
import { readLocal, splitPresentation, dockVisibility } from '../shared/layout-preferences.js';
import './v4.css';
import { browsingState } from '../shared/browsing.js';
import SourceCatalogDialog from './SourceCatalogDialog.jsx';
import WorkspaceShareDialog from './WorkspaceShareDialog.jsx';
import { useEvidenceTracks } from './useEvidenceTracks.js';
import {useSequenceGC} from './use-sequence-gc.js';
import { useWorkspaceJobLifecycle } from './use-workspace-jobs.js';
import AutomaticAnalysis from './AutomaticAnalysis.jsx';
import { analysisCurrency } from '../shared/analysis-run.js';
import { locationPreview } from '../shared/location-preview.js';
import { proposalApplicability } from '../shared/analysis-binding.js';
import { resumePresentationPolicy, recoverResumeTarget } from '../shared/session-resume.js';
import {retainExactSelectionState,localSelectionZoomAnchor} from '../shared/selection-state.js';
import {boundGenomicPinchView} from '../shared/genomic-pinch.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {useLensAnchor} from './use-lens-anchor.js';
import AnchoredSequenceLens from './AnchoredSequenceLens.jsx';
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
    [navigationPreview, setNavigationPreview] = useState(null),
    [localBrowse, setLocalBrowse] = useState(null),
    [automationOpen, setAutomationOpen] = useState(false),
    [tutorialOpen,setTutorialOpen] = useState(false),
    [tutorialCollapsed,setTutorialCollapsed] = useState(false),
    [automaticResult, setAutomaticResult] = useState(null),
    [primerPairSelection,setPrimerPairSelection]=useState(null),
    [activeAnalysis, setActiveAnalysis] = useState(null),
    [runSnapshotInspection,setRunSnapshotInspection]=useState(null),
    [localDraft, setLocalDraft] = useState(null),
    [keepDraftDock, setKeepDraftDock] = useState(false),
    [following, setFollowing] = useState(null),
    [workspaces, setWorkspaces] = useState([]),
    [organisms, setOrganisms] = useState([]),
    [chromosomes, setChromosomes] = useState([]),
    [chromosomeAssembly, setChromosomeAssembly] = useState(null),
    [view, setView] = useState(initialState().view),
    [stream, setStream] = useState(null),
    [panel, setPanel] = useState("explore"),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [unresolvedResume, setUnresolvedResume] = useState(null),
    [busy, setBusy] = useState("Opening workspace"),
    [search, setSearch] = useState(""),
    [searchComposing, setSearchComposing] = useState(false),
    [matches, setMatches] = useState([]),
    [searching, setSearching] = useState(false),
    [suggestionIndex, setSuggestionIndex] = useState(-1),
    [selected, rawSetSelected] = useState(null),
    [hover, setHover] = useState(null),
    [peers, setPeers] = useState([]),
    [online, setOnline] = useState(false),
    [modal, setModal, captureModalSession, isCurrentModalSession, invalidateModalOwner] = useModalSession(user?.id,work?.id??authIdentity.current.modalWorkspaceId),
    [range, rawSetRange] = useState({ start: 0, end: 1 }),
    [editSequence, rawSetEditSequence] = useState(""),
    [annotation, setAnnotation] = useState(""),
    [color, setColor] = useState("#66dfb1"),
    [newSequence, setNewSequence] = useState(""),
    [newName, setNewName] = useState("My sequence"),
    [invite, setInvite] = useState(""),
    [inviteRole, setInviteRole] = useState("editor"),
    [authMode, setAuthMode] = useState("register"),
    [auth, setAuth] = useState({ name: "", email: "", password: "" }),
    [historyIndex, setHistoryIndex] = useState(null),
    [playing, setPlaying] = useState(false),
    [replayView, setReplayView] = useState(null),
    [speed, setSpeed] = useState(1),
    [diffFrom, setDiffFrom] = useState(0),
    [loadingTiles, setLoadingTiles] = useState(false),
    [interactionMode, rawSetInteractionMode] = useState("orbit"),
    [advancedEditing, setAdvancedEditing] = useState(false),
    [contextMenu, setContextMenu] = useState(null),
    [chromosomeOverview, setChromosomeOverview] = useState(null),
    [loadingOverview, setLoadingOverview] = useState(false),
    [lensOpen, setLensOpen] = useState(false),
    [focusToken, setFocusToken] = useState(0),
    [pinPreview, setPinPreview] = useState(null),
    [numericPinBoundary, rawSetNumericPinBoundary] = useState(null),
    [noteEditor, setNoteEditor] = useState(null),
    [graphicsLost, setGraphicsLost] = useState(false),
    [bookmarkName, setBookmarkName] = useState(""),
    [restorePreview, setRestorePreview] = useState(null),
    [sketchShape, setSketchShape] = useState("pen"),
    [hintOpen, setHintOpen] = useState(() => !localStorage.getItem("biolens:hints-dismissed"));
  const [selectionIntent]=useState(()=>{
    const intent=createSelectionIntent();
    return {...intent,setRange:intent.wrap(rawSetRange),setSelected:intent.wrap(rawSetSelected),setEditSequence:intent.wrap(rawSetEditSequence),setInteractionMode:intent.wrap(rawSetInteractionMode),setNumericPinBoundary:intent.wrap(rawSetNumericPinBoundary)};
  });
  const {setRange,setSelected,setEditSequence,setInteractionMode,setNumericPinBoundary}=selectionIntent;
  const statusIdentity=useRef(null);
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
  const {layout,presentation,requestLayout:changeLayout,setPresentation,setPresentationForLayout,runLocalPresentation,pending:pendingLayout,storageError:layoutError} = useLayoutPreferences(user,work?.state.view);
  const windowArrangement=useMemo(()=>({layout,presentation,setPresentationForLayout,modal}),[layout,presentation,setPresentationForLayout,modal]);
  const followingRef=useRef(null);followingRef.current=following;
  const {editorOpen:editorDockOpen,tracksVisible,containerOpen:dockOpen}=dockVisibility(presentation,{graphicsLost,keepDraftDock});
  const propertiesOpen = !!presentation.propertiesOpen;
  const menuOpen = !!presentation.menuOpen;
  const setMenuOpen = value => setPresentation(old => ({menuOpen:typeof value==='function'?value(old.menuOpen):value}));
  const setDockOpen = value => {setKeepDraftDock(false);setPresentation(old => ({dockOpen: typeof value === 'function' ? value(old.dockOpen) : value}));};
  function toggleTracks(){if(!graphicsLost)setPresentation(old=>({tracksOpen:!old.tracksOpen}));}
  const setPropertiesOpen = value => setPresentation(old => ({propertiesOpen: typeof value === 'function' ? value(old.propertiesOpen) : value}));
  function activeDockDraft(){return document.activeElement?.matches('textarea,input[type="text"],input:not([type])')&&document.activeElement.closest('.inline-sequence-editor');}
  function requestLayout(name){if(activeDockDraft()||editorDockOpen&&localDraft&&work&&localDraft.owner===work.id&&localDraft.sequence!==work.state.sequence)setKeepDraftDock(true);changeLayout(name);}
  function openTutorial(){setTutorialCollapsed(false);setTutorialOpen(true);requestAnimationFrame(()=>document.querySelector('.tutorial-window > header button')?.focus());}
  function applyTutorialSetup(setup){
    return runLocalPresentation(()=>{
      const targetLayout=setup.layout||layout;
      if(activeDockDraft()||editorDockOpen&&localDraft?.owner===work?.id&&localDraft.sequence!==work?.state.sequence)setKeepDraftDock(true);
      setPresentationForLayout(targetLayout,{dockOpen:setup.dockOpen,menuOpen:setup.menuOpen});
      setPanel('explore');setAutomationOpen(setup.automationOpen);setHintOpen(setup.hintOpen);
      if(setup.layout)requestLayout(setup.layout);
    });
  }
  function pauseFollow(event){if(followingRef.current&&!event.target.closest('[data-follow-command]')){followingRef.current=null;setFollowing(null);}}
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
    loadGeneration = useRef(0),
    workspaceListRequest = useRef(null),
    navigationPreviewRef = useRef(null);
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
  useWorkspaceJobLifecycle(work?.id,historyIndex!==null);
  useEffect(()=>{
    if(!localDraft)return;
    const acknowledged=localDraft.owner!==work?.id?null:acknowledgedLocalDraft(localDraft,work);
    if(acknowledged!==null)return;
    recordDiagnosticTrigger(globalThis.window,'ack-draft-clear');
    setLocalDraft(previous=>previous===localDraft?acknowledged:previous?.owner!==work?.id?null:acknowledgedLocalDraft(previous,work));
  },[work?.id,work?.state.sequence,work?.state.sequenceRevision?.id,localDraft]);
  // Publish a newly opened workspace immediately. Caret/selection changes use
  // the existing debounced position save below, not a synchronous duplicate
  // write of this unchanged workspace identifier on every key event.
  useEffect(()=>{
    if(!user?.id||!work?.id||historyIndex!==null)return;
    try{localStorage.setItem(`biolens:resume:${user.id}`,JSON.stringify({workspaceId:work.id}));}
    catch{setNotice('Session position cannot be saved locally on this device.');}
  },[user?.id,work?.id,historyIndex]);
  useEffect(() => {
    if (!user?.id || !work?.id || historyIndex !== null) return;
    const key=`biolens:resume:${user.id}`;
    if(resumedWorkspace.current!==work.id){
      resumedWorkspace.current=work.id;
      const saved=readLocal(`${key}:${work.id}`);
      setUnresolvedResume(null);
      if(saved){
        const restore=resumePresentationPolicy(saved,work,user.id);
        const recovered=recoverResumeTarget(saved,work);
        if(restore.browse&&'browseLocation' in saved)setLocalBrowse({workspaceId:work.id,location:saved.browseLocation});
        if(restore.view&&recovered.status==='resolved'&&saved.view){viewRef.current={...viewRef.current,...recovered.view};setView(viewRef.current);}
        if(restore.browse&&recovered.status==='resolved'){if(recovered.range)setRange(recovered.range);setSelected(recovered.selected);}
        else if(recovered.status==='unresolved'&&(saved.selected||saved.range||saved.unresolvedTarget))setUnresolvedResume({workspaceId:work.id,...recovered});
      }
    }
    const timer=setTimeout(()=>{
      try{
        localStorage.setItem(key,JSON.stringify({workspaceId:work.id}));
        localStorage.setItem(`${key}:${work.id}`,JSON.stringify({revision:work.revision,sequenceRevision:work.state.sequenceRevision?.id||'initial',genome:work.state.genome,chrom:work.state.chrom,start:work.state.start,browseLocation:localBrowse?.workspaceId===work.id?localBrowse.location:work.state.browseLocation,view:splitPresentation(viewRef.current)[1],range,selected,unresolvedTarget:unresolvedResume?.workspaceId===work.id?unresolvedResume:null}));
      }catch{setNotice('Session position cannot be saved locally on this device.');}
    },250);
    return()=>clearTimeout(timer);
  },[user?.id,work?.id,work?.revision,view,range,selected,historyIndex,localBrowse,unresolvedResume]);
  useEffect(()=>{
    const epoch=++searchEpoch.current;
    setMatches([]);setSuggestionIndex(-1);
    if(searchComposing||search.trim().length<2){setSearching(false);return;}
    const preview=locationPreview(search,chromosomeAssembly===state.genome?chromosomes:[]);
    if(preview){setMatches(preview);setSearching(false);return;}
    const timer=setTimeout(()=>{
      setSearching(true);
      api(`/genome/${encodeURIComponent(state.genome)}/search?q=${encodeURIComponent(search.trim())}`)
        .then(result=>{if(epoch===searchEpoch.current)setMatches(result);})
        .catch(error=>{if(epoch===searchEpoch.current)fail(error.message);})
        .finally(()=>{if(epoch===searchEpoch.current)setSearching(false);});
    },300);
    return()=>{clearTimeout(timer);if(searchEpoch.current===epoch)searchEpoch.current++;};
  },[search,searchComposing,state.genome,chromosomes,chromosomeAssembly]);
  function canDispatchWorkspaceRecovery(){
    // Lazy: the hook runs before these existing layout-committed refs are
    // declared, but dispatch checks run only after the completed render.
    const current=workRef.current,actor=statusIdentity.current?.userId;
    return !!current&&!!actor&&committedDraftAcceptance.current?.historyIndex===null&&navigationPreviewRef.current?.workspaceId!==current.id&&(current.owner===actor||current.roles?.[actor]!=='viewer');
  }
  useWorkspaceRecovery({workspaceId:work?.id,userId:user?.id,isLive:historyIndex===null,readOnlyProject,syncPaused:syncPause.paused,canDispatch:canDispatchWorkspaceRecovery,workRef,statusIdentity,recoveryRetry,accept,setRecoveryCount,setRecoveryRetryStatus,setNotice,fail});
  const shownPanel = historyIndex === null ? panel : state.view.panel || "explore";
  const sceneLevel = shownView.sceneLevel === "genome" ? "genome" : shownView.sceneLevel === "chromosome" || shownView.span >= 5e6 ? "chromosome" : "sequence";
  const draftPending = hasPendingWorkingDraft(localDraft,work);
  const sceneState = useMemo(()=>{
    return {...state,analyses:sceneAnalyses(state,{activeAnalysis,workspaceId:work?.id,draftPending,historyIndex})};
  },[state,activeAnalysis,work?.id,draftPending,historyIndex]);
  const evidence = useEvidenceTracks(work?.state||state,state,shownView,historyIndex===null,work?.id,automaticPublisher.sceneDiagnostics);
  const wideTrackView = shownView.span > 100000 || sceneLevel === "chromosome";
  useEffect(() => {
    if (historyIndex !== null || state.genome === "custom" || !wideTrackView || sceneLevel === "genome") return;
    let cancelled = false;
    setLoadingOverview(true);
    api(`/genome/${encodeURIComponent(state.genome)}/chromosome-overview?` + new URLSearchParams({ chrom: state.chrom }))
      .then(result => { if (!cancelled) setChromosomeOverview(result); })
      .catch(error => { if (!cancelled) setChromosomeOverview({ genome: state.genome, chrom: state.chrom, genes: [], bins: [], warnings: [error.message] }); })
      .finally(() => { if (!cancelled) setLoadingOverview(false); });
    return () => { cancelled = true; };
  }, [state.genome, state.chrom, wideTrackView, sceneLevel, historyIndex]);
  const toolOpen = ["alphafold", "research", "training", "analysis"].includes(shownPanel);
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
  function accept(w) {
    const sameWorkspace = workRef.current?.id === w.id;
    if (
      !workRef.current ||
      w.id !== workRef.current.id ||
      w.revision >= workRef.current.revision
    ) {
      const cachedTarget=workingTargets.current.get(w.id);
      if(cachedTarget)workingTargets.current.set(w.id,advanceWorkingTarget(cachedTarget,sameWorkspace?workRef.current:null,w));
      if (sameWorkspace && user && w.revision > workRef.current.revision) {
        const previous = workRef.current;
        const changes = w.events.slice(previous.revision);
        if (changes.some(event => ["load", "restore"].includes(event.type))) {
          setRange({ start: 0, end: Math.min(1, w.state.sequence.length) }); setLensOpen(false); setSelected(null);
        } else if (changes.some(event => event.userId !== user.id && ["edit", "batch"].includes(event.type))) {
          setRange(current => {
            let before = previous.state, mapped = { kind: current.start === current.end ? "boundary" : "interval", ...current, boundary: current.start, strand: before.view.strand || "+" };
            for (const event of changes) {
              if (event.userId !== user.id) mapped = mapped && mapSelectionAfterEdit(mapped, before, event);
              before = applyAction(before, event);
            }
            return mapped && Number.isInteger(mapped.start) ? { start: mapped.start, end: mapped.end } : { start: 0, end: 0 };
          });
        }
      }
      try {
        if (recoveryJournal.acknowledgeResolutions(w, user?.id)) {
          setRecoveryCount(recoveryJournal.list({ workspaceId: w.id, userId: user.id }).length,{workspaceId:w.id,userId:user.id});
          window.dispatchEvent(new Event("online"));
        }
      } catch (error) { fail(error.message); }
      if (!workRef.current || w.id !== workRef.current.id) {
        invalidateModalOwner(statusIdentity.current?.userId,w.id);
        loadGeneration.current++;
        navigationPreviewRef.current = null;
        setNavigationPreview(null);
        setLocalBrowse({workspaceId:w.id,location:w.state.browseLocation||null});
        setFollowing(null);
        setStream(null);
        clearTimeout(viewTimer.current);
        gestureSamples.current = [];
        viewDirty.current = false;
        setPanel(w.state.view.panel || "explore");
        setSelected(null);
        setHover(null);
        setPropertiesOpen(false);
        setLensOpen(false);
        setAdvancedEditing(false);
        setContextMenu(null);
        setInteractionMode("orbit");
      }
      workRef.current = w;
      setLocalDraft(previous=>acknowledgedLocalDraft(previous,w));
      setWork(w);
      if (viewDirty.current && viewAcknowledged(viewRef.current, w.state.view)) viewDirty.current = false;
      const remotePresentation = sameWorkspace && user && w.events.at(-1)?.userId && w.events.at(-1).userId !== user.id;
      const appliesPresentation = !sameWorkspace || ["view", "browse", "load", "restore"].includes(w.events.at(-1)?.type);
      if (appliesPresentation && !navigationPreviewRef.current && !remotePresentation && !viewDirty.current && !gestureSamples.current.length) {
        viewRef.current = w.state.view;
        setView(w.state.view);
      }
    }
  }
  async function fetchWorkspaceList(actor,{reportError=false}={}){
    if(!actor||statusIdentity.current?.userId!==actor)return null;
    const request={actor};workspaceListRequest.current=request;
    const owns=()=>workspaceListRequest.current===request&&statusIdentity.current?.userId===actor;
    try{
      const list=await api('/workspaces');
      if(!owns())return null;
      setWorkspaces(list);return list;
    }catch(error){
      if(!owns())return null;
      if(reportError){fail(error.message);return null;}
      throw error;
    }
  }
  async function refreshList() {
    // React passes an onFocus event: it is deliberately not an owner argument.
    return fetchWorkspaceList(user?.id,{reportError:true});
  }
  async function recordAnalysis(type,payload,originId=work.id) {
    if(!user?.id||statusIdentity.current?.userId!==user.id)throw new Error('The account changed. The completed result remains available for inspection.');
    if(historyIndex!==null)throw new Error('Replay cannot submit or record scientific computation.');
    if(originId===workRef.current?.id)return action(type,payload);
    const original=await api(`/workspaces/${originId}`);
    if(statusIdentity.current?.userId!==user.id)throw new Error('The account changed. The completed result remains available for inspection.');
    if(user&&original.owner!==user.id&&original.roles?.[user.id]==='viewer')throw new Error('This project is read-only. The completed result remains available for inspection.');
    return api(`/workspaces/${originId}/events`,{id:crypto.randomUUID(),revision:original.revision,type,payload});
  }
  function action(type, payload, allowHistorical = false, navigationGeneration = null, operationId = null) {
    const originatingActor=user?.id;
    if(!originatingActor||statusIdentity.current?.userId!==originatingActor)return Promise.reject(new Error('Verify the current browser session before changing a workspace.'));
    if (historyIndex !== null && type !== "restore" && !allowHistorical) {
      const message = "Return to live before changing this workspace.";
      fail(message);
      return Promise.reject(new Error(message));
    }
    const currentWorkspace=workRef.current,viewer=!!user&&currentWorkspace?.owner!==user.id&&currentWorkspace?.roles?.[user.id]==='viewer';
    if(viewer){
      if(type==='view'){
        const [local,shared]=splitPresentation(payload);if(Object.keys(local).length)setPresentation(local);
        viewDirty.current=false;viewRef.current={...viewRef.current,...shared};setView(viewRef.current);return Promise.resolve({type,payload});
      }
      if(type==='browse'){
        if(historyIndex!==null)return Promise.reject(new Error('Return to live before browsing another locus.'));
        if(navigationGeneration!==null&&navigationGeneration!==loadGeneration.current)return Promise.resolve();
        const localState=applyAction(currentWorkspace.state,{type,payload});setLocalBrowse({workspaceId:currentWorkspace.id,location:localState.browseLocation});viewRef.current=localState.view;setView(localState.view);return Promise.resolve({type,payload});
      }
      return Promise.reject(new Error('This project is read-only. Create your own copy to edit.'));
    }
    if(state.browsingReference&&(['edit','batch'].includes(type)||type==='annotation'&&payload.anchor?.domain!=='reference'))return Promise.reject(new Error('Open this reference region as a working construct before editing or annotating project bases.'));
    if (navigationPreviewRef.current && ["edit", "annotation", "updateAnnotation", "removeAnnotation", "restoreAnnotation", "freeformAnnotation", "removeFreeformAnnotation", "selection", "batch", "track", "removeTrack", "restore"].includes(type)) {
      return Promise.reject(new Error("Wait for chromosome navigation to finish before changing its DNA or annotations."));
    }
    // Preserve a gesture before a later edit or panel/navigation action enters
    // the queue, so its recorded path cannot appear after that later action.
    if (!payload?.samples && gestureSamples.current.length) {
      clearTimeout(viewTimer.current);
      const samples = gestureSamples.current;
      gestureSamples.current = [];
      action("view", { ...viewRef.current, samples }, allowHistorical).catch(() => {});
    }
    const id = operationId || crypto.randomUUID(),
      workspaceId = workRef.current?.id,
      originatingRevision = workRef.current?.revision,
      originatingStart = workRef.current?.state.start,
      capturedPayload = structuredClone(payload);
    const presentationGeneration = type === "view" ? loadGeneration.current : null;
    const releaseSubmittedAction=submittedActions.current.register(id);
    if(type==='edit')recordDiagnosticTrigger(globalThis.window,'action-pending-increment');
    setPendingActions(count => count + 1);
    const promise = queue.current
      .catch(() => {})
      .then(async () => {
        if(type==='edit')recordDiagnosticTrigger(globalThis.window,'action-dispatch');
        if(statusIdentity.current?.userId!==originatingActor)throw new Error('Account switched. Retry the action from its original account.');
        if (navigationGeneration !== null && navigationGeneration !== loadGeneration.current ||
            presentationGeneration !== null && presentationGeneration !== loadGeneration.current) return;
        if (!workRef.current || workspaceId !== workRef.current.id)
          throw new Error("Workspace switched. Retry the action.");
        if(user&&workRef.current.owner!==user.id&&workRef.current.roles?.[user.id]==='viewer')return action(type,capturedPayload,allowHistorical,navigationGeneration,id);
        let recoveryRequest,dispatched=false;
        try {
          const later = workRef.current.events.slice(originatingRevision);
          // Coordinate edits retain their original revision: the server transforms
          // them through both our queued edits and collaborator edits exactly once.
          // Metadata actions can advance over our own harmless queued view events.
          const revision = !["edit", "annotation", "selection"].includes(type) &&
            later.every((event) => submittedActions.current.has(event.id) &&
              (navigationGeneration !== null || !["edit", "load", "restore"].includes(event.type)))
            ? workRef.current.revision : originatingRevision;
          let outgoingPayload = capturedPayload;
          if (type === "selection" && later.length) {
            if (capturedPayload.kind === "interval-set") {
              outgoingPayload = { ...capturedPayload, intervals: capturedPayload.intervals.map(interval => {
                const mapped = transformEdit({ ...interval, sequence: "" }, later);
                return { start: mapped.start, end: mapped.end };
              }) };
            } else {
            const transformed = transformEdit({
              start: capturedPayload.kind ? capturedPayload.start : capturedPayload.start - originatingStart,
              end: capturedPayload.kind ? capturedPayload.end : capturedPayload.end - originatingStart,
              sequence: "",
            }, later);
            outgoingPayload = { ...capturedPayload,
              start: transformed.start + (capturedPayload.kind ? 0 : workRef.current.state.start),
              end: transformed.end + (capturedPayload.kind ? 0 : workRef.current.state.start),
              ...(capturedPayload.kind === "boundary" ? { boundary: transformed.start } : {}) };
            }
          }
          const request = {
            revision,
            type,
            payload: JSON.parse(JSON.stringify(outgoingPayload)),
            id,
            compact: true,
          };
          if (["edit", "annotation", "updateAnnotation", "removeAnnotation", "restoreAnnotation", "freeformAnnotation", "removeFreeformAnnotation", "rename"].includes(type) && user?.id) {
            recoveryRequest = { ...request, workspaceId, userId: user.id };
            if(type==='edit')recordDiagnosticTrigger(globalThis.window,'action-journal-begin');
            const retained=recoveryJournal.enqueue(recoveryRequest,{reuseOriginalRequest:type==='edit'&&operationId!==null});
            // History/panel events can advance the document after a failed edit.
            // Its stable ID still denotes the exact original parent and payload.
            request.revision=retained.request.revision;recoveryRequest=retained.request;
            setRecoveryCount(recoveryJournal.list({ workspaceId, userId: user.id }).length,{workspaceId,userId:user.id});
            if(type==='edit')recordDiagnosticTrigger(globalThis.window,'action-journal-end');
          }
          if(recoveryRequest&&isSyncPaused({workspaceId,userId:user.id}))throw Object.assign(new Error('Syncing paused. The operation is retained locally; resume syncing to send it.'),{syncPaused:true});
          dispatched=true;
          const r = await api("/workspaces/" + workspaceId + "/events", request);
          if (recoveryRequest) {
            if(type==='edit')recordDiagnosticTrigger(globalThis.window,'ack-recovery-begin');
            recoveryJournal.remove(recoveryRequest); setRecoveryCount(recoveryJournal.list({ workspaceId, userId: user.id }).length,{workspaceId,userId:user.id});
            if(type==='edit')recordDiagnosticTrigger(globalThis.window,'ack-recovery-end');
          }
          if (workRef.current?.id === workspaceId&&statusIdentity.current?.userId===originatingActor) {
            if (r.workspace) {
              if(type==='edit')recordDiagnosticTrigger(globalThis.window,'ack-workspace-begin');
              accept(r.workspace);
              if(type==='edit')recordDiagnosticTrigger(globalThis.window,'ack-workspace-end');
            }
            else {
              const current = workRef.current;
              if (r.revision > current.revision) {
                if (r.event?.revision === current.revision + 1 && r.revision === r.event.revision) {
                  if(type==='edit')recordDiagnosticTrigger(globalThis.window,'ack-apply-begin');
                  accept({ ...current, state: applyAction(current.state, r.event), events: [...current.events, r.event], revision: r.revision, updatedAt: r.event.time });
                  if(type==='edit')recordDiagnosticTrigger(globalThis.window,'ack-apply-end');
                } else {
                  const refreshed=await api(`/workspaces/${workspaceId}`);
                  if(workRef.current?.id===workspaceId&&statusIdentity.current?.userId===originatingActor)accept(refreshed);
                }
              }
            }
          }
          return r.event;
        } catch (e) {
          if (recoveryRequest) {
            if (e.status === 409) recoveryJournal.update(recoveryRequest, { status: "conflict", error: e.message, ...(e.conflict ? { conflict: e.conflict } : {}) });
            else if (e.status && e.status < 500 && !retryableRecoveryError(e)) recoveryJournal.update(recoveryRequest,{status:'rejected',error:e.message});
          }
          const currentOwner=workRef.current?.id===workspaceId&&statusIdentity.current?.userId===originatingActor;
          const currentPresentation=(type!=='view'||presentationGeneration===loadGeneration.current)&&(type!=='browse'||navigationGeneration===null||navigationGeneration===loadGeneration.current);
          if (e.workspace && currentOwner) accept(e.workspace);
          if (e.conflict && currentOwner && currentPresentation) setModal("conflicts");
          const retryOwner=recoveryRetry.current;
          if(dispatched&&recoveryRequest&&retryOwner?.workspaceId===workspaceId&&retryOwner.userId===user?.id)retryOwner.controller.notifyFailure(e);
          if(currentOwner&&currentPresentation)fail(e.message);
          throw e;
        }
      }).finally(() => {releaseSubmittedAction();if(type==='edit')recordDiagnosticTrigger(globalThis.window,'action-pending-decrement');setPendingActions(count => Math.max(0, count - 1));});
    queue.current = promise;
    return promise;
  }
  function previewNavigation(generation, payload, type='load', preserveSelection=false) {
    if(type==='browse'&&!state.browsingReference)workingTargets.current.set(workRef.current.id,captureWorkingTarget(workRef.current,user?.id,selected,range));
    const preview = { generation, workspaceId: workRef.current.id,
      state: applyAction(workRef.current.state, { type, payload }) };
    navigationPreviewRef.current = preview;
    setNavigationPreview(preview);
    viewRef.current = preview.state.view;
    setView(preview.state.view);
    setStream(null);
    if(!preserveSelection)setSelected(null);
    setHover(null);
    setLensOpen(false);
    if(type!=='browse')setRange({ start: 0, end: 0 });
  }
  function finishNavigation(generation, failed = false, localState=null,preserveSelection=false) {
    if (generation !== loadGeneration.current) return;
    navigationPreviewRef.current = null;
    setNavigationPreview(null);
    if (failed) viewDirty.current = false;
    const destination=localState||workRef.current.state;
    if(!failed)setLocalBrowse({workspaceId:workRef.current.id,location:destination.browseLocation||null});
    const priorTarget=workingTargets.current.get(workRef.current.id);
    if(!preserveSelection&&priorTarget&&!browsingState(destination).browsingReference)restoreWorkingTarget();
    if (failed || !viewDirty.current) {
      viewRef.current = destination.view;
      setView(destination.view);
    } else action("view", viewRef.current).catch(() => {});
    setBusy("");
  }
  function restoreWorkingTarget(){
    const current=workRef.current;
    // Deferred navigation may still hold a live-era closure after the user
    // enters replay or changes account. Existing committed owner context wins.
    if(!current||committedDraftAcceptance.current?.historyIndex!==null||statusIdentity.current?.workspaceId!==current.id)return;
    const resolved=resolveWorkingTarget(workingTargets.current.get(current.id),current,statusIdentity.current?.userId);
    if(resolved.status==='absent')return;
    workingTargets.current.set(current.id,resolved);
    if(resolved.status!=='available'){setRange({start:0,end:0});setSelected(null);setLensOpen(false);setNotice(resolved.reason);return;}
    setRange(resolved.range);setSelected(resolved.selected);
  }
  async function loadRegion(genome, chrom, start, end, span = end - start) {
    if(historyIndex!==null){setNotice('Return to the current revision before opening a sequence.');return;}
    if(committedDraftAcceptance.current?.historyIndex!==null||statusIdentity.current?.userId!==user?.id)return;
    const actor=user?.id;let owner=workRef.current?.id,generation=++loadGeneration.current;
    const active=()=>generation===loadGeneration.current&&workRef.current?.id===owner&&statusIdentity.current?.userId===actor&&committedDraftAcceptance.current?.historyIndex===null;
    try{
    // Opening an editable reference is deliberate, but must not replace another construct.
    if(workRef.current?.state.sequence.length||workRef.current?.owner!==actor&&workRef.current?.roles?.[actor]==='viewer'){
      const created=await api('/workspaces',{name:`${chrom}:${Math.round(start)+1}–${Math.round(end)} working construct`});
      if(!active())return;
      accept(created);
      // This accepted, owned workspace handoff intentionally advances the same
      // navigation intent once. No asynchronous gap may claim a newer intent.
      owner=created.id;generation=loadGeneration.current;
      await refreshList();if(!active())return;
    }
    clearTimeout(viewTimer.current);
    gestureSamples.current = [];
    viewDirty.current = false;
    const destinationView = { center: (start + end) / 2, span, sceneLevel: span >= 5e6 ? "chromosome" : "sequence", camera: null };
    previewNavigation(generation, { genome, chrom, start: Math.max(0, Math.round(start)), sequence: "", tracks: [], source: "UCSC", view: destinationView });
    setBusy("Streaming UCSC region");
      const r = await api(
        "/region?" +
          new URLSearchParams({
            genome,
            chrom,
            start: Math.max(0, Math.round(start)),
            end: Math.max(Math.round(start) + 1, Math.round(end)),
            tracks: "false",
          }),
      );
      if (!active()) return;
      await action("load", { ...r, view: destinationView }, false, generation);
      if (!active()) return;
      finishNavigation(generation);
      setStream(null);
      setSelected(null);
      setRange({ start: 0, end: 1 });
      const workspaceId = workRef.current?.id, loadedSequence = r.sequence;
      // Optional tracks must never delay the first usable scene or overwrite edits.
      api("/region?" + new URLSearchParams({ genome, chrom, start: r.start, end: r.end, tracks: "true" }))
        .then(async enriched => {
          for (const track of enriched.tracks) {
            const current = workRef.current;
            if (!active() || current?.id !== workspaceId || current.state.genome !== genome || current.state.chrom !== chrom || current.state.start !== r.start || current.state.sequence !== loadedSequence) return;
            await action("track", track);
          }
          if (active() && enriched.warnings?.length) setNotice("Some tracks unavailable: " + enriched.warnings.join(" · "));
        }).catch(e => { if (active()) fail(e.message); });
      if (r.warnings?.length)
        setNotice("Some tracks unavailable: " + r.warnings.join(" · "));
      return true;
    } catch (e) {
      if(active()){finishNavigation(generation, true);fail(e.message);}
    } finally {
      if (active()) setBusy("");
    }
  }
  function retireAuthWorkspace(handle,kind){
    if(!authController.current.isCurrent(handle))return null;
    if(handle.joined&&authFlight.current?.handle.token===handle.token)return authFlight.current;
    const current=workRef.current,previous=authFlight.current;
    const continuity=current?{workspace:current,actor:authIdentity.current.userId}:previous?.continuity;
    const modalWorkspaceId=current?.id??authIdentity.current.modalWorkspaceId;
    authIdentity.current={phase:'pending',userId:null,modalWorkspaceId};
    ++loadGeneration.current;workspaceListRequest.current=null;
    clearTimeout(viewTimer.current);gestureSamples.current=[];
    navigationPreviewRef.current=null;setNavigationPreview(null);
    socket.current?.close();recoveryRetry.current?.controller.stop();
    workRef.current=null;statusIdentity.current={workspaceId:null,userId:null};
    setWork(null);setWorkspaces([]);setPeers([]);setOnline(false);setPlaying(false);
    setModal(value=>value);
    const context={handle,kind,continuity,generation:loadGeneration.current,session:captureModalSession(),join:kind==='bootstrap'?new URLSearchParams(location.search).get('invite'):null};
    authFlight.current=context;setAuthPhase('pending');setAuthSessionError('');setAuthDocumentError('');setBusy('Verifying browser session');
    return context;
  }
  async function loadAuthenticatedWorkspace(me,context){
    const actorCurrent=()=>authController.current.isCurrent(context.handle)&&authIdentity.current.phase==='verified'&&statusIdentity.current?.userId===me.id;
    const owns=()=>actorCurrent()&&context.generation===loadGeneration.current&&isCurrentModalSession(context.session);
    let list;
    try{
      list=await fetchWorkspaceList(me.id);
      if(!actorCurrent())return;
      if(!context.allowFocus||!owns()){if(context.generation===loadGeneration.current)setBusy('');return;}
      if(!list){setAuthDocumentError('Choose a verified workspace or retry workspace loading.');setBusy('');return;}
      let prepared,restoreContinuity=false;
      if(context.join){
        prepared=await api('/join',{invite:context.join});
        if(!owns())return;
        history.replaceState(null,'',location.pathname);
        // Successful membership is not contingent on a second list fetch.
        fetchWorkspaceList(me.id).catch(()=>{});
      }else if(context.continuity?.actor===me.id&&list.some(item=>item.id===context.continuity.workspace.id)){
        const id=context.continuity.workspace.id;prepared=await api('/workspaces/'+id);
        if(prepared?.id!==id)throw new Error('The recovered workspace identity does not match the verified account.');
        restoreContinuity=true;
      }else if(list.length){
        const resume=readLocal(`biolens:resume:${me.id}`),id=list.some(item=>item.id===resume?.workspaceId)?resume.workspaceId:list[0].id;
        prepared=await api('/workspaces/'+id);
        if(prepared?.id!==id)throw new Error('The workspace identity does not match the verified account.');
      }else{
        if(!owns())return;
        prepared=await api('/workspaces',{name:'HBB · Human reference demonstration'});
        if(actorCurrent())fetchWorkspaceList(me.id).catch(()=>{});
      }
      if(!owns())return;
      if(prepared.owner===me.id&&!prepared.state.sequence&&!prepared.events.length){
        const loaded=await api(`/workspaces/${prepared.id}/events`,{id:crypto.randomUUID(),revision:prepared.revision,type:'load',payload:{demonstration:true}});
        if(!owns())return;
        prepared=loaded.workspace||await api('/workspaces/'+prepared.id);
        if(!owns())return;
        const demo=prepared.state,gene=demo.tracks.find(track=>track.kind==='genes')?.features[0],exon=gene&&geneExons(gene)[0];
        const viewed=await api(`/workspaces/${prepared.id}/events`,{id:crypto.randomUUID(),revision:prepared.revision,type:'view',payload:{center:exon?exon.start+Math.min(36,(exon.end-exon.start)/2):demo.start+demo.sequence.length/2,span:72,sceneLevel:'sequence'}});
        if(!owns())return;
        prepared=viewed.workspace||await api('/workspaces/'+prepared.id);
        if(!owns())return;
      }
      if(!owns())return;
      if(restoreContinuity){
        // Fresh server head includes pre-gate issued edits whose ACK was ignored.
        // Same-owner accept reconciles it without resetting scoped draft/context.
        workRef.current=context.continuity.workspace;
      }else setHistoryIndex(null);
      accept(prepared);authIdentity.current.modalWorkspaceId=null;
      setAuthDocumentError('');setBusy('');
    }catch(error){if(owns()){setAuthDocumentError(error.message);setBusy('');}}
  }
  async function finishAuthSession(handle,context,alive=()=>true){
    const result=await handle.promise;
    if(!alive()||!context||!authController.current.isCurrent(handle))return;
    if(result.status==='unknown'){
      authIdentity.current={...authIdentity.current,phase:'unknown',userId:null};statusIdentity.current={workspaceId:null,userId:null};
      setAuthPhase('unknown');setAuthSessionError(result.error.message);setBusy('');return;
    }
    const owned=isCurrentModalSession(context.session)&&context.generation===loadGeneration.current,me=result.user;
    authIdentity.current={...authIdentity.current,phase:'verified',userId:me?.id||null,user:me};
    statusIdentity.current={workspaceId:null,userId:me?.id||null};
    invalidateModalOwner(me?.id,authIdentity.current.modalWorkspaceId);
    setUser(me?{...me,newSession:result.createdGuest}:null);setAuthPhase('verified');setAuthSessionError(result.mutationError?.message||'');
    if(!me){setBusy('');return;}
    if(owned&&!result.mutationError&&['login','register','logout'].includes(context.kind)){
      setModal(null);
      if(['login','register'].includes(context.kind))setAuth({name:'',email:'',password:''});
    }
    const loading={...context,session:captureModalSession(),allowFocus:owned};authFlight.current=loading;
    setBusy('Opening verified workspace');await loadAuthenticatedWorkspace(me,loading);
  }
  async function runAccountMutation(kind,input){
    const handle=authController.current.mutate(kind,input);
    if(!handle.accepted){setAuthSessionError(handle.reason);return;}
    const context=retireAuthWorkspace(handle,kind);await finishAuthSession(handle,context);
  }
  async function retrySessionCheck(){
    const handle=authController.current.reconcile();
    if(!handle.accepted){setAuthSessionError(handle.reason);return;}
    const context=retireAuthWorkspace(handle,'reconcile');await finishAuthSession(handle,context);
  }
  async function retryWorkspaceLoading(){
    const me=authIdentity.current.user,previous=authFlight.current;
    if(!me||authIdentity.current.phase!=='verified'||!previous||!authController.current.isCurrent(previous.handle))return;
    const context={...previous,generation:++loadGeneration.current,session:captureModalSession(),allowFocus:true};authFlight.current=context;
    setAuthDocumentError('');setBusy('Opening verified workspace');await loadAuthenticatedWorkspace(me,context);
  }
  useEffect(() => {
    let dead = false;
    (async () => {
      const handle=authController.current.bootstrap();
      if(!handle.accepted)return;
      const context=retireAuthWorkspace(handle,'bootstrap');
      await finishAuthSession(handle,context,()=>!dead);
    })();
    api('/organisms').then(value=>{if(!dead)setOrganisms(value);}).catch(error=>{if(!dead)fail(error.message);});
    return () => {
      dead = true;
    };
  }, []);
  useEffect(() => {
    if (!work?.id || !user) return;
    let stopped = false,
      retry;
    function connect() {
      const ws = new WebSocket(
        `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/socket?workspace=${work.id}`,
      );
      socket.current = ws;
      ws.onopen = () => setOnline(true);
      ws.onmessage = (e) => {
        if (stopped || workRef.current?.id !== work.id) return;
        try {
          const m = JSON.parse(e.data);
          if (m.type === "sync") accept(m.workspace);
          if (m.type === "presence") setPeers(m.peers);
          if (m.type === "members")
            setWork((w) => ({ ...w, members: m.members }));
          if (m.type === "event") {
            const w = workRef.current;
            if (!w || w.id !== work.id) return;
            if (m.revision === w.revision + 1) {
              const next = {
                ...w,
                state: applyAction(w.state, m.event),
                events: [...w.events, m.event],
                revision: m.revision,
                updatedAt: m.event.time,
              };
              accept(next);
              if(m.event.userId===followingRef.current){
                if(m.event.type==='browse')setLocalBrowse({workspaceId:work.id,location:m.event.payload});
                const remote=m.event.type==='view'?m.event.payload:m.event.type==='browse'?m.event.payload.view:null;
                if(remote){const cameraPatch=Object.fromEntries(Object.entries(remote).filter(([key])=>['center','span','camera','rotation','sceneLevel','geneView','strand'].includes(key)));viewRef.current={...viewRef.current,...cameraPatch};setView(viewRef.current);}
              }
            } else if (m.revision > w.revision)
              api("/workspaces/" + work.id)
                .then(accept)
                .catch((e) => fail(e.message));
          }
        } catch (err) {
          fail(err.message);
        }
      };
      ws.onclose = () => {
        setOnline(false);
        if (!stopped) retry = setTimeout(connect, 1500);
      };
    }
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      socket.current?.close();
      setPeers([]);
    };
  }, [work?.id, user?.id]);
  useEffect(() => {
    if (!state.genome || state.genome === "custom") {
      setChromosomeAssembly(state.genome);
      setChromosomes([
        { name: "sequence", size: Math.max(1, state.sequence.length) },
      ]);
      return;
    }
    let dead = false;
    api("/genome/" + state.genome + "/chromosomes")
      .then((cs) => {
        if (!Array.isArray(cs)) throw new Error("Chromosome metadata must be a list.");
        if (!dead) {setChromosomes(cs);setChromosomeAssembly(state.genome);}
      })
      .catch((e) => {
        if (!dead) fail(e.message);
      });
    return () => {
      dead = true;
    };
  }, [state.genome]);
  const tilePlan = useMemo(() => {
    if (view.span > 100000 || sceneLevel !== "sequence") return null;
    const chr = chromosomes.find(c => c.name === state.chrom);
    const { start, end } = referenceTile(view.center, view.span, chr?.size);
    return { start, end, key: `${state.genome}:${state.chrom}:${start}:${end}` };
  }, [view.center, view.span, sceneLevel, state.genome, state.chrom, chromosomes]);
  const viewportInsideLoaded = !!state.sequence &&
    Math.max(0, Math.floor(view.center - view.span)) >= state.start &&
    Math.ceil(view.center + view.span) <= state.end;
  useEffect(() => {
    if (!work || historyIndex !== null || state.genome === "custom") return;
    if (
      !tilePlan ||
      viewportInsideLoaded
    ) {
      setStream(null);
      setLoadingTiles(false);
      return;
    }
    let dead = false;
    const cacheTile = (key, value) => {
      if (!tileCache.current.has(key) && tileCache.current.size >= 6)
        tileCache.current.delete(tileCache.current.keys().next().value);
      tileCache.current.set(key, value);
    };
    const cached = tileCache.current.get(tilePlan.key);
    if (cached) { startTransition(() => setStream(cached)); setLoadingTiles(false); return; }
    const timer = setTimeout(async () => {
      setLoadingTiles(true);
      try {
        const { start, end, key } = tilePlan;
        const r = await api(
          "/region?" +
            new URLSearchParams({
              genome: state.genome,
              chrom: state.chrom,
              start,
              end,
              tracks: "false",
            }),
        );
        if (!dead) {
          cacheTile(key, r);
          startTransition(() => setStream(r));
          setLoadingTiles(false);
          // Sequence arrives before optional overlay requests; late responses
          // remain scoped to this tile by the effect's cancellation flag.
          api("/region?" + new URLSearchParams({
            genome: state.genome, chrom: state.chrom, start, end, tracks: "true",
          })).then((withTracks) => {
            const enriched = { ...r, tracks: withTracks.tracks, warnings: withTracks.warnings };
            cacheTile(key, enriched);
            if (!dead) startTransition(() => setStream(enriched));
          }).catch((e) => { if (!dead) fail(e.message); });
        }
      } catch (e) {
        if (!dead) fail(e.message);
      } finally {
        if (!dead) setLoadingTiles(false);
      }
    }, 80);
    return () => {
      dead = true;
      clearTimeout(timer);
    };
  }, [
    tilePlan?.key,
    viewportInsideLoaded,
    state.genome,
    state.chrom,
    state.start,
    state.end,
    historyIndex,
  ]);
  useEffect(() => setReplayView(null), [historyIndex]);
  useEffect(() => {
    if (!playing || !work) return;
    const index = historyIndex ?? 0;
    if (index >= work.events.length) {
      setPlaying(false);
      return;
    }
    const delay =
      index === 0
        ? 0
        : Math.max(
            1,
            (work.events[index].time - work.events[index - 1].time) / speed,
          );
    const nextEvent = work.events[index];
    const samples = nextEvent.type === "view" ? nextEvent.payload.samples : null;
    const gestureDuration = samples?.length ? samples.at(-1).time - samples[0].time : 0;
    const visibleDuration = Math.min(gestureDuration / speed, delay);
    const started = performance.now();
    const resumedElapsed = replayClock.current.index === index ? replayClock.current.elapsed / speed : 0;
    replayClock.current = { index, elapsed: resumedElapsed * speed };
    let frame;
    if (samples?.length) {
      const animate = () => {
        const elapsed = performance.now() - started + resumedElapsed;
        if (elapsed >= delay - visibleDuration)
          setReplayView(gestureView(samples,
            visibleDuration > 0 ? Math.min(1,(elapsed - delay + visibleDuration)/visibleDuration)*gestureDuration : gestureDuration,
            state.view));
        if (elapsed < delay) frame = requestAnimationFrame(animate);
      };
      frame = requestAnimationFrame(animate);
    }
    playTimer.current = setTimeout(() => {
      setReplayView(null);
      setHistoryIndex(index + 1);
    }, Math.max(0, delay - resumedElapsed));
    return () => {
      replayClock.current = { index, elapsed: Math.min(delay, performance.now() - started + resumedElapsed) * speed };
      clearTimeout(playTimer.current); cancelAnimationFrame(frame);
    };
  }, [playing, historyIndex, speed, work?.events.length]);
  useEffect(() => () => { clearTimeout(viewTimer.current); cancelAnimationFrame(viewFrame.current); }, []);
  zoomHandler.current = (factor,anchor) => zoom(factor,anchor);
  useEffect(() => {
    const element = sceneElement.current;
    if (!element) return;
    const wheel = event => {
      event.preventDefault();
      event.stopPropagation();
      // The atlas wheel pick already opened the chromosome under the pointer.
      if (event.biolensChromosomeZoom) return;
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1);
      zoomHandler.current(Math.exp(Math.max(-250, Math.min(250, delta)) * 0.0018),event.biolensZoomCoordinate);
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [work?.id]);
  const sourceData = historyIndex !== null ? state : stream?.genome === state.genome && stream?.chrom === state.chrom ? stream : state;
  const transcriptSource = automaticResult?.source;
  const compatibleTranscript = work && !draftPending && historyIndex === null && automaticResult?.owner === work.id && transcriptSource?.domain === 'project' && transcriptSource.sequence === work.state.sequence && transcriptSource.revision === (work.state.sequenceRevision?.id || 'initial') && transcriptSource.start === work.state.start && transcriptSource.genome === work.state.genome && transcriptSource.chrom === work.state.chrom ? automaticResult.transcript : null;
  const evidenceProjection=useMemo(()=>({sourceData,state,historyIndex,draftPending,workspaceId:work?.id,analyses:sceneState.analyses,evidenceTracks:evidence.tracks,hasEvidenceIntent:evidence.hasIntent}),[sourceData,state,historyIndex,draftPending,work?.id,sceneState.analyses,evidence.tracks,evidence.hasIntent]);
  const [readAutomaticProjection]=useState(()=>createAutomaticProjectionReader(automaticPublisher));
  const committedDraftAcceptance=useRef(null);
  useLayoutEffect(()=>{committedDraftAcceptance.current={origin:editorDraftOrigin(work),historyIndex};},[work,historyIndex]);
  useLayoutEffect(()=>()=>{committedDraftAcceptance.current=null;},[]);
  const onEditorDraft=useMemo(()=>{
    const origin=editorDraftOrigin(work);
    return draft=>acceptEditorDraft({origin,committed:committedDraftAcceptance.current,currentWork:workRef.current,draft,publisher:automaticPublisher,setDraft:setLocalDraft});
  },[work?.id,work?.state.genome,work?.state.chrom,work?.state.start,automaticPublisher]);
  const automaticData=useMemo(()=>readAutomaticProjection(evidenceProjection,automaticResult),[evidenceProjection,automaticResult,readAutomaticProjection]);
  const data=useMemo(()=>{
    const tracks=selectedPrimerTracks(primerPairSelection,automaticResult,{publisher:automaticPublisher,workspaceId:work?.id,historyIndex,draftPending});
    return tracks.length?{...automaticData,tracks:[...tracks,...automaticData.tracks]}:automaticData;
  },[automaticData,primerPairSelection,automaticResult,automaticPublisher,work?.id,historyIndex,draftPending]);
  const browsingOutsideProject = historyIndex === null && state.genome !== 'custom' &&
    (!state.sequence.length || shownView.center < state.start ||
      shownView.center >= state.start + state.sequence.length);
  useLayoutEffect(()=>{
    const expected=browsingOutsideProject?sourceData:draftPending?{...work.state,sequence:localDraft.sequence,sequenceRevision:localDraft.sequenceRevision}:work?.state;
    automaticPublicationContext.current={owner:work?.id,historyIndex,domain:browsingOutsideProject?'reference':'project',sequence:expected?.sequence,genome:expected?.genome,chrom:expected?.chrom,start:expected?.start,revision:browsingOutsideProject?'initial':expected?.sequenceRevision?.id||'initial',sourceVersion:expected?declaredSourceVersion(expected):null};
    automaticPublisher.reconcileContext();
  },[work,historyIndex,browsingOutsideProject,sourceData,draftPending,localDraft]);
  const canOpenStream = historyIndex===null && !!stream && stream.genome===state.genome && stream.chrom===state.chrom && shownView.center>=stream.start && shownView.center<stream.end;
  const visibleReference=canOpenStream?referenceExcerpt(stream,shownView):null;
  const matchingOverview = historyIndex === null && chromosomeOverview?.genome === state.genome && chromosomeOverview?.chrom === state.chrom ? chromosomeOverview : null;
  const trackData=useMemo(()=>projectOverviewTracks(data,{wideTrackView,matchingOverview,state}),[wideTrackView,matchingOverview,data,state.end]);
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
      catch(error){if(workRef.current?.id===owner&&statusIdentity.current?.userId===actor&&loadGeneration.current===generation)fail(error.message);}
    }else updateView(patch);
  }
  function updateView(p) {
    if (historyIndex !== null) return;
    const [local,shared] = splitPresentation(p);
    if (Object.keys(local).length) setPresentation(local);
    p = shared;
    if (!Object.keys(p).length) return;
    const v = { ...viewRef.current, ...p };
    if (readOnlyProject) {
      if (navigationPreviewRef.current) viewDirty.current = true;
      viewRef.current = v; setView(v); return;
    }
    if (p.sceneLevel && p.sceneLevel !== viewRef.current.sceneLevel) v.camera = null;
    const chr = chromosomes.find((c) => c.name === state.chrom);
    v.span = Math.max(12, Math.min(4e9, v.span));
    v.center = Math.max(
      v.span / 2,
      Math.min(
        chr?.size ? Math.max(v.span / 2, chr.size - v.span / 2) : 1e12,
        v.center,
      ),
    );
    const sampleTime=Date.now();
    if(!gestureSamples.current.length)gestureSamples.current.push({time:sampleTime-1,center:viewRef.current.center,span:viewRef.current.span,rotation:viewRef.current.rotation});
    viewRef.current = v;
    viewDirty.current = true;
    if (!viewFrame.current) viewFrame.current = requestAnimationFrame(() => { viewFrame.current = null; setView(viewRef.current); });
    gestureSamples.current.push({ time: sampleTime, center: v.center, span: v.span, rotation: v.rotation });
    clearTimeout(viewTimer.current);
    const flush = () => {
      const samples = gestureSamples.current;
      gestureSamples.current = [];
      if (samples.length) action("view", { ...v, samples }).catch(() => {});
    };
    // Flush full chunks instead of dropping any samples during long wheel gestures.
    if (gestureSamples.current.length === 256) flush();
    else viewTimer.current = setTimeout(flush, 350);
  }
  function zoom(factor, anchorCoordinate) {
    if(!Number.isFinite(anchorCoordinate))anchorCoordinate=localSelectionZoomAnchor(state,range,selected);
    const span = viewRef.current.span * factor;
    const center = Number.isFinite(anchorCoordinate)
      ? anchorCoordinate + (viewRef.current.center - anchorCoordinate) * factor
      : viewRef.current.center;
    const size = chromosomes.find(c => c.name === state.chrom)?.size;
    updateView({ span, center, sceneLevel: span >= 5e6 ? size && span > size * 1.05 ? "genome" : "chromosome" : "sequence" });
  }
  function selectFeature(f) {
    if (historyIndex !== null) return;
    setSelected(f);
    setPropertiesOpen(true);
    if ((!f.chrom||f.chrom===state.chrom) && (!f.anchor?.contig||f.anchor.contig===state.chrom) && f.start >= state.start && f.end <= state.end) {
      const r = {
        start: Math.max(0, f.start - state.start),
        end: Math.min(state.sequence.length, f.end - state.start),
      };
      setRange(r);
      setEditSequence(state.sequence.slice(r.start, r.end));
      socket.current?.readyState === 1 &&
        socket.current.send(
          JSON.stringify({ type: "cursor", position: r.start }),
        );
    }
    action("selection", {
      start: f.start,
      end: f.end,
      name: f.name || f.label,
    }).catch(() => {});
  }
  function sceneSelectFeature(feature) {
    selectFeature(feature);
    setPropertiesOpen(false);
  }
  async function focusSceneRecord(feature) {
    const genome=feature.anchor?.assembly||feature.genome||state.genome;
    const chrom=feature.anchor?.contig||feature.chrom||state.chrom;
    if(genome!==state.genome)return fail("Switch to the record's assembly before opening its region.");
    const start=feature.anchor?.domain==='reference'?feature.anchor.start:feature.start;
    const end=feature.anchor?.domain==='reference'?feature.anchor.end:feature.end;
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)return fail("This record has no navigable genomic interval.");
    try{
      if(chrom!==state.chrom||feature.kind==='Chromosome')await navigate({chrom,start,end:Math.max(start+1,end)});
      else updateView({center:(start+end)/2,span:Math.max(24,(end-start)*1.2),sceneLevel:end-start>=5e6?'chromosome':'sequence',geneView:false,camera:null});
    }catch(error){fail(error.message);}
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
  async function undo(redo = false) {
    if(historyIndex!==null||readOnlyProject){setNotice('Return to an editable live project before undoing or redoing a change.');return;}
    const workspaceId=workRef.current?.id,actor=user?.id,generation=loadGeneration.current;
    const owns=()=>!!workspaceId&&workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor&&loadGeneration.current===generation&&committedDraftAcceptance.current?.historyIndex===null;
    const editable=()=>!navigationPreviewRef.current&&!(workRef.current?.owner!==actor&&workRef.current?.roles?.[actor]==='viewer');
    try {
      if(!owns()||!editable())return;
      await queue.current.catch(() => {});
      if(!owns()||!editable())return;
      const result = await api(`/workspaces/${workspaceId}/undo`, { redo });
      if(!owns())return;
      accept(result.workspace); setNotice(redo ? "Your change was redone." : "Your change was undone.");
    } catch (error) { if(owns()){if (error.workspace) accept(error.workspace); fail(error.message);} }
  }
  function previewRestore() {
    if (historyIndex === null || readOnlyProject) return;
    const current=workRef.current;
    if(current?.id!==work.id||statusIdentity.current?.userId!==user?.id)return;
    setPlaying(false);
    setModal("restore-preview");
    setRestorePreview({workspaceId:current.id,userId:user.id,workspaceName:current.state.name,session:captureModalSession(),revision:historyIndex,parentRevision:current.revision,target:state,
      source:{genome:current.state.genome,chrom:current.state.chrom,length:current.state.sequence.length,annotations:current.state.annotations.length,sketches:current.state.freeformAnnotations?.length||0,sequenceUnchanged:current.state.sequence===state.sequence}});
  }
  function restorePreviewCurrent(preview=restorePreview){
    const current=workRef.current;
    return !!preview&&isCurrentModalSession(preview.session)&&current?.id===preview.workspaceId&&statusIdentity.current?.userId===preview.userId&&current.revision===preview.parentRevision&&!(current.owner!==preview.userId&&current.roles?.[preview.userId]==='viewer');
  }
  async function confirmVersionRestore(){
    const preview=restorePreview;
    if(!restorePreviewCurrent(preview)||preview.submitting)return;
    // Consume the current confirmation synchronously. A second click from the
    // old render cannot enqueue another restore, even before React commits.
    setModal(value=>value);
    const session=captureModalSession();
    setRestorePreview({...preview,session,submitting:true});
    const ownsCompletion=()=>isCurrentModalSession(session)&&workRef.current?.id===preview.workspaceId&&statusIdentity.current?.userId===preview.userId;
    try{
      await action('restore',{revision:preview.revision});
      if(!ownsCompletion())return;
      setHistoryIndex(null);setPlaying(false);setModal(null);setRestorePreview(null);setNotice('Version restored as a new revision.');
    }catch{
      if(ownsCompletion())setRestorePreview({...preview,session,submitting:false});
    }
  }
  async function resolvePreservedConflict(conflict,resolution){
    const workspaceId=work.id,actor=user?.id;
    const owns=()=>workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor;
    if(!owns())return;
    try{
      const current=workRef.current;
      if(historyIndex!==null||committedDraftAcceptance.current?.historyIndex!==null||navigationPreviewRef.current||current.owner!==actor&&current.roles?.[actor]==='viewer')throw new Error('Return to an editable live project to resolve conflicts.');
      if(current.revision!==work.revision)throw new Error('The project changed. Review the proposal and selected interval again before resolving it.');
      const canonical=(current.conflicts||[]).find(item=>item.id===conflict.id&&item.status==='open');
      if(!canonical)throw new Error('This proposal is no longer open in the reviewed workspace.');
      if(!['keep-current','apply-reviewed'].includes(resolution))throw new Error('Choose a supported proposal resolution.');
      const result=await api(`/workspaces/${workspaceId}/conflicts/${canonical.id}/resolve`,{revision:current.revision,resolution,payload:{start:range.start,end:range.end,sequence:canonical.payload.sequence}});
      if(owns()&&result.workspace?.id===workspaceId)accept(result.workspace);
    }catch(error){
      if(!owns())return;
      if(error.workspace?.id===workspaceId)accept(error.workspace);
      fail(error.message);
    }
  }
  async function saveNamedVersion() {
    try { await action("bookmark", { label: bookmarkName.trim(), revision: historyIndex ?? work.revision }, true); setBookmarkName(""); setNotice("Named version saved."); } catch {}
  }
  function selectNamedVersion(revision) {setPlaying(false);setHistoryIndex(revision);}
  function editDNA(payload, { expectedSequence, operationId, retry = false }) {
    if (state.selection?.kind === "interval-set") return Promise.reject(new Error("Choose one contiguous interval before editing DNA."));
    if (workRef.current?.id !== work.id) return Promise.reject(new Error("Workspace switched. Your draft is retained locally."));
    if (workRef.current.state.sequence !== expectedSequence) return Promise.reject(new Error("DNA changed while typing. Your draft is retained for conflict review."));
    if(retry&&recoveryRetry.current?.workspaceId===work.id&&recoveryRetry.current.userId===user?.id&&!['permanent','conflict'].includes(recoveryRetry.current.controller.state().status))recoveryRetry.current.controller.start({status:'saved'});
    return action("edit", payload, false, null, operationId);
  }
  async function applySequenceProposal(proposal) {
    const current=workRef.current;
    if(historyIndex!==null||readOnlyProject||draftPending||actionStatus.getSnapshot().pending||!current||current.id!==work.id||proposal.workspaceId&&proposal.workspaceId!==current.id)throw new Error('Finish the active draft and return to the original live working construct before applying a proposal.');
    const applicability=proposalApplicability({source:proposal.source},current.state);
    if(!proposal.canApply||!applicability.applicable||proposal.original!==current.state.sequence)throw new Error(applicability.reason||'Proposal input no longer matches the working construct.');
    const difference=proposal.difference;
    if(!difference||proposal.original.slice(0,difference.start)+difference.inserted+proposal.original.slice(difference.end)!==proposal.candidate)throw new Error('Proposal difference does not reconstruct its candidate.');
    if(proposal.candidate===proposal.original){setNotice('The candidate already matches the working DNA.');return;}
    const actor=user?.id,owner=current.id,generation=loadGeneration.current;
    await editDNA({start:difference.start,end:difference.end,sequence:difference.inserted},{expectedSequence:proposal.original});
    if(statusIdentity.current?.userId===actor&&workRef.current?.id===owner&&loadGeneration.current===generation)setNotice('Reviewed sequence proposal applied as one undoable edit.');
  }
  function beginDocumentSubmission(label){
    const previous=documentSubmissionRef.current;
    if(previous&&previous.actor===statusIdentity.current?.userId&&previous.workspaceId===workRef.current?.id&&previous.generation===loadGeneration.current&&isCurrentModalSession(previous.session)){
      setNotice(`${previous.label} is already in progress. Closing this panel does not cancel saved records.`);return null;
    }
    // Claim before captureDocumentIntent consumes the canonical modal token.
    const claim={label,actor:statusIdentity.current?.userId,workspaceId:workRef.current?.id,generation:loadGeneration.current,session:captureModalSession()};
    documentSubmissionRef.current=claim;setDocumentSubmission(claim);
    try{const intent=captureDocumentIntent();Object.assign(claim,intent);intent.submission=claim;return intent;}
    catch(error){releaseDocumentSubmission({submission:claim});throw error;}
  }
  function releaseDocumentSubmission(intent){
    if(intent?.submission&&documentSubmissionRef.current===intent.submission){documentSubmissionRef.current=null;setDocumentSubmission(null);}
  }
  function documentInputIntent(){
    const claim=documentSubmissionRef.current,owned=claim&&claim.actor===statusIdentity.current?.userId&&claim.workspaceId===workRef.current?.id&&claim.generation===loadGeneration.current&&isCurrentModalSession(claim.session);
    setModal(value=>value);
    // Keep the current surface blocked, but do not rebase the captured workflow:
    // older success must not close/clear/focus newer controlled input.
    if(owned){claim.session=captureModalSession();setDocumentSubmission({...claim});}
    return captureModalSession();
  }
  function scientificToolError(message,session){
    if(statusIdentity.current?.userId===user?.id&&workRef.current?.id===work?.id&&(!session||isCurrentModalSession(session)))fail(message);
  }
  function captureDocumentIntent(){
    const current=workRef.current,actor=user?.id;
    if(!current||current.id!==work.id||!actor||statusIdentity.current?.userId!==actor)throw new Error('The account or workspace changed. Review this document action again.');
    const preview=navigationPreviewRef.current;
    if(preview?.workspaceId===current.id&&preview.generation===loadGeneration.current)finishNavigation(preview.generation,true);
    ++loadGeneration.current;
    clearTimeout(viewTimer.current);gestureSamples.current=[];
    setModal(value=>value);
    return {actor,workspaceId:current.id,generation:loadGeneration.current,session:captureModalSession()};
  }
  function documentActorCurrent(intent){return statusIdentity.current?.userId===intent.actor;}
  function documentIntentCurrent(intent){return documentActorCurrent(intent)&&workRef.current?.id===intent.workspaceId&&loadGeneration.current===intent.generation&&isCurrentModalSession(intent.session);}
  async function documentRequest(intent,url,payload){
    // Issued writes remain durable. Never dispatch the next phase under a new
    // browser account merely because an old creation workflow is still running.
    if(!documentActorCurrent(intent))return null;
    const result=await api(url,payload);
    return documentActorCurrent(intent)?result:null;
  }
  async function refreshDocumentList(intent){
    return fetchWorkspaceList(intent.actor);
  }
  async function prepareCreatedDocument(intent,{name,load,view,analysis}){
    const created=await documentRequest(intent,'/workspaces',{name});
    if(!created)return null;
    if(typeof created.id!=='string')throw new Error('The created workspace has no valid identity.');
    let prepared=created;
    for(const [type,payload] of [['load',load],['view',view],['analysis',analysis]]){
      if(!payload)continue;
      const result=await documentRequest(intent,`/workspaces/${created.id}/events`,{id:crypto.randomUUID(),revision:prepared.revision,type,payload});
      if(!result)return null;
      prepared=result.workspace||await documentRequest(intent,`/workspaces/${created.id}`);
      if(!prepared)return null;
      if(prepared.id!==created.id)throw new Error('The prepared document does not match the created workspace.');
    }
    return prepared;
  }
  async function finishDocumentCreation(intent,prepared,notice,{closeModal=true}={}){
    // Keep completed background records discoverable even after focus changed.
    let listUnavailable=false;
    try{await refreshDocumentList(intent);}catch{listUnavailable=true;}
    if(!prepared||!documentIntentCurrent(intent))return false;
    setHistoryIndex(null);setPlaying(false);accept(prepared);
    // accept's deliberate workspace handoff invalidates navigation/modal owners.
    // Rebase only synchronously after this owned accept, never after an await.
    intent.workspaceId=prepared.id;intent.generation=loadGeneration.current;intent.session=captureModalSession();
    if(!documentIntentCurrent(intent))return false;
    setActiveAnalysis(null);
    if(closeModal)setModal(null);
    setNotice(notice+(listUnavailable?' Workspace list refresh failed; the saved document is retained.':''));return true;
  }
  async function copyDocument(){
    let intent;
    try{intent=beginDocumentSubmission('Copying document');if(!intent)return;const prepared=await documentRequest(intent,`/workspaces/${intent.workspaceId}/copy`,{});await finishDocumentCreation(intent,prepared,'Copy saved in your workspaces.',{closeModal:false});}
    catch(error){if(intent)await refreshDocumentList(intent).catch(()=>{});if(!intent||documentIntentCurrent(intent))fail(error.message);}
    finally{releaseDocumentSubmission(intent);}
  }
  async function publishSimulation(payload){
    let intent;
    try{
      if(historyIndex!==null)throw new Error('Return to live before creating a construct.');
      const captured=structuredClone(payload);intent=beginDocumentSubmission('Creating simulation');if(!intent)return;
      const prepared=await prepareCreatedDocument(intent,{name:captured.name,load:captured,view:captured.focus?{center:(captured.focus.start0+captured.focus.end0)/2,span:Math.max(72,captured.focus.end0-captured.focus.start0),sceneLevel:'sequence'}:null});
      if(await finishDocumentCreation(intent,prepared,'Simulation saved in a separate construct.',{closeModal:false}))activatePanel('explore');
    }catch(error){if(intent)await refreshDocumentList(intent).catch(()=>{});if(!intent||documentIntentCurrent(intent))fail(error.message);}
    finally{releaseDocumentSubmission(intent);}
  }
  async function openSequenceProposal(sequence,name,manifest) {
    if(historyIndex!==null)throw new Error('Return to live before creating a construct.');
    const captured=structuredClone({sequence,name,manifest});
    applyAction(initialState(),{id:'validate-proposal',type:'load',payload:{genome:'custom',chrom:'candidate',start:0,sequence}});
    const intent=beginDocumentSubmission('Creating proposal');if(!intent)return;
    try{
      const prepared=await prepareCreatedDocument(intent,{name:captured.name,load:{genome:'custom',chrom:'candidate',start:0,sequence:captured.sequence,source:`Sequence proposal from run ${captured.manifest?.id||'unknown'}`},analysis:{kind:'sequence-proposal',input:{originWorkspace:captured.manifest?.workspaceId,runId:captured.manifest?.id},result:{sequence:captured.sequence},manifest:captured.manifest}});
      if(await finishDocumentCreation(intent,prepared,'Candidate opened in a separate construct; the original DNA is unchanged.',{closeModal:false}))activatePanel('explore');
    }catch(error){await refreshDocumentList(intent).catch(()=>{});if(documentIntentCurrent(intent))throw error;}
    finally{releaseDocumentSubmission(intent);}
  }
  async function placePin({ offset, strand = activeStrand, label, color: pinColor, presentation, openEditor = true }) {
    if (historyIndex !== null) return;
    const workspaceId=workRef.current?.id,actor=user?.id;
    if(!workspaceId||workspaceId!==work.id||!actor||statusIdentity.current?.userId!==actor||committedDraftAcceptance.current.historyIndex!==null)return;
    const selection=selectionIntent.capture(),generation=loadGeneration.current,session=captureModalSession(),focus=document.activeElement;
    const ownsPresentation=()=>workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor&&loadGeneration.current===generation&&isCurrentModalSession(session)&&selectionIntent.isCurrent(selection)&&committedDraftAcceptance.current.historyIndex===null;
    let event;
    try{
      event = await action("annotation", { kind: interactionMode === "text" ? "text" : "pin", anchor: { kind: "boundary", boundary: offset }, start: offset, end: offset, boundary: offset, strand,
        label: preparedAnnotationLabel(label,preparedNote,offset), color: pinColor || color, presentation });
    }catch(error){if(ownsPresentation())throw error;return;}
    // The original annotation stays durable; a newer selection/tool/modal or
    // connected focus destination owns presentation, even before React commits.
    if(!ownsPresentation()||document.activeElement!==focus)return event;
    // Numeric placements already have an editable note field. A late save must
    // not open an autofocus editor and steal the user's next boundary entry.
    if (openEditor) setNoteEditor(event.id);
    setRange({ start: offset, end: offset }); setNotice(`Pin saved at boundary ${offset}.`);
    return event;
  }
  function chooseTool(mode) {
    setNumericPinBoundary(null);
    setInteractionMode(mode); setContextMenu(null);
  }
  async function importData(input) {
    const {format,text,name,preview,context}=structuredClone(input),intent=beginDocumentSubmission('Importing data');if(!intent)return;let prepared;
    try{
    if (format === "project") { await verifyProjectArchive(preview.project); prepared=await documentRequest(intent,"/workspaces/import", preview.project); }
    else if (format === "fasta") {
      for (const item of preview.sequences) {
        prepared=await prepareCreatedDocument(intent,{name:item.id||name,load:{genome:'custom',chrom:item.id,start:0,sequence:item.sequence,source:'FASTA import',tracks:[]}});
        if(!prepared)return;
      }
    } else {
      if(user&&workRef.current?.owner!==user.id&&workRef.current?.roles?.[user.id]==='viewer')throw new Error('This project is read-only. Import intervals into your own copy.');
      if(!context||context.workspaceId!==workRef.current?.id||context.revision!==workRef.current.revision)throw new Error('Workspace changed. Preview this import again.');
      const result = await documentRequest(intent,`/workspaces/${context.workspaceId}/import-tracks`, { format, text, name, revision:context.revision, context });
      if(!result)return;
      if(documentActorCurrent(intent)&&workRef.current?.id===context.workspaceId)accept(result.workspace);
      await refreshDocumentList(intent);
      if(documentIntentCurrent(intent)){setModal(null);setNotice('Import saved with its coordinate convention and source.');}return;
    }
    await finishDocumentCreation(intent,prepared,'Import saved with its coordinate convention and source.');
    }catch(error){await refreshDocumentList(intent).catch(()=>{});if(documentIntentCurrent(intent))throw error;}
    finally{releaseDocumentSubmission(intent);}
  }
  async function exportWorkspaceArchive() {
    try {
      const capturedAutomatic=captureAutomaticEvidence(automaticPublisher,work.id,evidenceProjection,{wideTrackView,matchingOverview,state});
      const capturedWork=structuredClone(work),capturedOptions=structuredClone({ ...capturedAutomatic, viewedState: state, historyIndex, draft: localDraft?.owner === work.id ? localDraft : null });
      const documentCapturedAt=new Date().toISOString();
      try{const structures=await api(`/workspaces/${capturedWork.id}/structure-evidence`);if(!Array.isArray(structures))throw new Error('Invalid structure evidence response.');capturedWork.structureEvidence=structures;capturedWork.structureEvidenceFetch={status:'retrieved',documentCapturedAt,observedAt:new Date().toISOString(),documentRevision:capturedWork.revision,note:'Evidence fetched after document capture; each snapshot retains its own original identity, not an atomic document/evidence snapshot.'};}
      catch(error){capturedWork.structureEvidenceFetch={status:'unavailable',documentCapturedAt,observedAt:new Date().toISOString(),documentRevision:capturedWork.revision,error:error.message,lastKnownSnapshot:Array.isArray(capturedWork.structureEvidence),note:'Export retains last-known evidence when available. Missing evidence is unknown, not an assertion that no structures exist.'};}
      const bundle = await createProjectArchive(capturedWork, capturedOptions);
      download("biolens-workspace.json", serializeProjectArchive(bundle));
      setNotice("Archive exported with recorded inputs/results, coverage snapshots and checksums. External files are listed, not downloaded; unsaved drafts remain unapplied.");
    } catch (error) { fail(error.message); }
  }
  function selectRange(r, persist = true) {
    if (historyIndex !== null) return;
    const target={
      name: "Selected sequence",
      kind: "Selection",
      start: r.start + state.start,
      end: r.end + state.start,
    };
    const apply=()=>{
      setRange(persist?r:previous=>retainExactSelectionState(previous,r));
      setEditSequence(state.sequence.slice(r.start, r.end));
      setSelected(persist?target:previous=>retainExactSelectionState(previous,target));
    };
    if (!persist) {
      selectionIntent.submit(r,{owner:work?.id,user:user?.id,state,genome:state.genome,chrom:state.chrom,start:state.start,sequence:state.sequence,revision:state.sequenceRevision?.id,sourceVersion:declaredSourceVersion(state),strand:activeStrand,historyIndex},apply);
      return;
    }
    apply();
    if (shownView.span <= 180 && interactionMode !== "highlight") setLensOpen(true);
    setFocusToken(value => value + 1);
    if (interactionMode === "highlight" && r.end > r.start) action("annotation", { kind: "highlight", start: r.start, end: r.end, label: "Highlight", strand: activeStrand, color }).catch(() => {});
    socket.current?.readyState === 1 &&
      socket.current.send(
        JSON.stringify({ type: "cursor", position: r.start }),
      );
    action("selection", {
      kind: r.start === r.end ? "boundary" : r.end - r.start === 1 ? "base" : "interval",
      start: r.start, end: r.end, boundary: r.start, strand: activeStrand,
      name: "Sequence range",
    }).catch(() => {});
  }
  async function searchGenome(e) {
    e?.preventDefault();
    if(searchComposition.current||e?.nativeEvent?.isComposing)return;
    if(suggestionIndex>=0&&matches[suggestionIndex]){navigate(matches[suggestionIndex]);return;}
    const epoch=++searchEpoch.current;
    const preview=locationPreview(search,chromosomeAssembly===state.genome?chromosomes:[]);
    if(preview){setMatches(preview);setSearching(false);return;}
    setSearching(true);
    try {
      const results=await api(
          "/genome/" + state.genome + "/search?q=" + encodeURIComponent(search),
        );
      if(epoch===searchEpoch.current)setMatches(results);
    } catch (e) {
      if(epoch===searchEpoch.current)fail(e.message);
    } finally {
      if(epoch===searchEpoch.current)setSearching(false);
    }
  }
  async function focusAnalysisResult(target,run,result){
    const plan=resolveResultNavigation({target,run,state:historyIndex===null?work.state:state,workspaceId:work.id,historyIndex,draftPending});
    if(plan.kind==='unavailable')return fail(plan.reason);
    if(plan.kind==='source-snapshot'){
      const inspection=createRunSnapshotInspection({manifest:run,result},target,work.id);
      if(inspection.status!=='available')return fail(inspection.reason);
      setRunSnapshotInspection({workspaceId:work.id,inspection});return;
    }
    if(plan.kind==='local-frame'){
      if(historyIndex!==null)setReplayView(previous=>({...state.view,...previous,...plan.view}));else{
        frameWorkingDNA({...plan.view,panel:'explore'});
        setPanel('explore');setMenuOpen(false);setContextMenu(null);return;
      }
    }else{
      const originWorkspace=work.id,navigationGeneration=loadGeneration.current+1;
      try{await navigate({genome:plan.assembly,chrom:plan.contig,start:plan.start,end:plan.end,name:'Result source context',details:{runId:run?.id,intervals:plan.intervals,unmappedBases:plan.unmappedBases,interpretation:plan.reason||'Explicit supplied reference anchor'}});}catch(error){return fail(error.message);}
      if(workRef.current?.id!==originWorkspace||loadGeneration.current!==navigationGeneration)return;
      if(plan.reason)setNotice(`${plan.reason} ${plan.intervals.length} mapped intervals; ${plan.unmappedBases} unmapped bases omitted.`);
    }
    if(historyIndex===null)activatePanel('explore');
  }
  async function navigate(m,{preserveSelection=false,viewPatch={}}={}) {
    if(historyIndex!==null){setNotice('Return to the current revision before navigating.');return;}
    let destinationState=null;
    setMatches([]);
    setSearch("");
    // A deliberate destination supersedes pending camera saves and older loads.
    clearTimeout(viewTimer.current);
    gestureSamples.current = [];
    viewDirty.current = false;
    {
      // Chromosome navigation needs metadata only, not a blocking DNA fetch.
      const generation = ++loadGeneration.current;
      const payload = { genome: m.genome||state.genome, chrom: m.chrom, start: Math.max(0, Math.floor(m.start)), end:Math.max(Math.floor(m.start)+1,Math.ceil(m.end)),
        view: { center: (m.start + m.end) / 2, span: Math.max(72,m.end - m.start), sceneLevel: m.end - m.start >= 5e6 ? "chromosome" : "sequence", camera: null,...viewPatch } };
      previewNavigation(generation, payload,'browse',preserveSelection);
      try {
        await action("browse", payload, false, generation);
        if (generation !== loadGeneration.current) return;
        const current=workRef.current,viewer=!!user&&current.owner!==user.id&&current.roles?.[user.id]==='viewer';
        destinationState=viewer?applyAction(current.state,{type:'browse',payload}):current.state;
        finishNavigation(generation,false,viewer?destinationState:null,preserveSelection);
      } catch (error) {
        finishNavigation(generation, true,null,preserveSelection);
        throw error;
      }
    }
    const current=workRef.current;
    if(!preserveSelection&&(browsingState(destinationState||current.state).browsingReference||!workingTargets.current.has(current.id)))setSelected({ ...m, kind: "Search result" });
  }
  async function organismChange(id) {
    const o = organisms.find((o) => o.id === id);
    await navigate({genome:id,chrom:o.defaultChrom,start:o.start,end:o.start+300});
  }
  async function applyEdit(mode) {
    if (state.selection?.kind === "interval-set") return fail("Choose one contiguous interval before editing DNA.");
    try {
      await action("edit", {
        start: range.start,
        end: mode === "insert" ? range.start : range.end,
        sequence: mode === "delete" ? "" : editSequence.replace(/\s/g, ""),
      });
      setNotice("Sequence edit saved to version history.");
    } catch {}
  }
  async function annotate(p) {
    try {
      await action("annotation", p || { ...range, label: annotation, color });
      setAnnotation("");
    } catch {}
  }
  async function newDocument() {
    let intent;
    try {
      if(newSequencePreview.error)throw new Error(newSequencePreview.error);
      const captured=structuredClone({preview:newSequencePreview,name:newName});intent=beginDocumentSubmission('Creating sequences');if(!intent)return;let prepared;
      for(const record of captured.preview.records){
        prepared=await prepareCreatedDocument(intent,{name:captured.preview.fasta?record.id:captured.name,load:{sequence:record.sequence,genome:'custom',chrom:record.id,start:0,source:captured.preview.fasta?'FASTA import':'Custom sequence'},view:{center:Math.max(36,record.sequence.length/2),span:Math.max(12,Math.min(72,record.sequence.length))}});
        if(!prepared)return;
      }
      await finishDocumentCreation(intent,prepared,'Created sequences saved in your workspaces.');
    } catch (e) {
      if(intent)await refreshDocumentList(intent).catch(()=>{});
      if(!intent||documentIntentCurrent(intent))fail(e.message);
    }
    finally{releaseDocumentSubmission(intent);}
  }
  async function signIn(e) {
    e.preventDefault();
    await runAccountMutation(authMode,auth);
  }
  async function signOut(){await runAccountMutation('logout',{});}
  function changeAuthField(field,value){
    setModal(previous=>previous);
    setAuth(previous=>({...previous,[field]:value}));
  }
  function changeAuthMode(mode){
    setModal(previous=>previous);setAuthMode(mode);
  }
  async function changeWorkspace(event){
    const target=event.target.value,actor=user?.id;
    if(!actor||statusIdentity.current?.userId!==actor)return;
    const generation=++loadGeneration.current;
    // Invalidate invitation/modal completions at intent, not after the GET.
    invalidateModalOwner(actor,target);
    setHistoryIndex(null);
    try{
      const next=await api('/workspaces/'+target);
      if(generation!==loadGeneration.current||statusIdentity.current?.userId!==actor)return;
      if(next?.id!==target)throw new Error('The returned workspace does not match the requested workspace.');
      accept(next);setStream(null);
    }catch(error){if(generation===loadGeneration.current&&statusIdentity.current?.userId===actor)fail(error.message);}
  }
  async function share(replace=false) {
    const current=workRef.current,actor=user?.id,generation=loadGeneration.current;
    // The canonical modal intent invalidates an older invitation request even
    // when neither request has opened a dialog yet.
    setModal(value=>value);
    const session=captureModalSession();
    const isCurrent=()=>isCurrentModalSession(session)&&loadGeneration.current===generation&&workRef.current?.id===current?.id&&statusIdentity.current?.userId===actor;
    try {
      if(current?.owner!==actor)throw new Error('Only the project owner can change invitations.');
      const r = await api("/workspaces/" + current.id + "/invite", { role: inviteRole });
      if(!isCurrent())return;
      setInvite(location.origin + "/?invite=" + r.invite);
      if(replace!==true)setModal("share");
    } catch (e) {
      if(isCurrent())fail(e.message);
    }
  }
  async function browseTracks() {
    setModal("tracks");
  }
  async function openStream() {
    if (!canOpenStream || navigationPreview || historyIndex!==null) return;
    try { await loadRegion(stream.genome,stream.chrom,stream.start,stream.end,shownView.span); setStream(null); }
    catch(error) { fail(error.message); }
  }
  const nav = [
    ["explore", BookOpen, "Genome browser"],
    ["edit", Scissors, "Sequence editor"],
    ["analysis", FlaskConical, "Optimization studio"],
    ["training", BrainCircuit, "Inverse design lab"],
    ["alphafold", Dna, "AlphaFold"],
    ["research", LineChart, "Research prototypes"],
    ["history", History, "Version history"],
  ];
  function activatePanel(id) {
    if(documentSubmissionRef.current)setModal(value=>value);
    setPanel(id);
    setMenuOpen(false);
    setContextMenu(null);
    if (id === "edit") setDockOpen(true);
    if (id !== "history") {
      setHistoryIndex(null);
      setPlaying(false);
    }
    if (historyIndex === null || id !== "history")
      action("view", { panel: id }, true).catch(() => {});
  }
  function frameWorkingDNA(patch,{restoreTarget=true}={}){
    const current=workRef.current;
    if(historyIndex!==null||current?.id!==work.id||statusIdentity.current?.userId!==user?.id)return;
    const generation=++loadGeneration.current,actor=user?.id;clearTimeout(viewTimer.current);gestureSamples.current=[];
    navigationPreviewRef.current=null;setNavigationPreview(null);setBusy('');setStream(null);
    if(restoreTarget&&state.browsingReference)restoreWorkingTarget();
    setLocalBrowse({workspaceId:current.id,location:null});
    const next={...current.state.view,...patch};
    viewRef.current=next;viewDirty.current=true;setView(next);
    action('view',next).catch(error=>{if(workRef.current?.id===current.id&&loadGeneration.current===generation&&statusIdentity.current?.userId===actor)fail(error.message);});
  }
  function frameOpenedDNA() {
    const working=historyIndex===null?workRef.current.state:inspectionDocument;
    const patch={center:working.start+working.sequence.length/2,span:72,rotation:0,sceneLevel:'sequence',geneView:false,camera:null};
    if(historyIndex!==null){setReplayView(previous=>({...working.view,...previous,...patch}));return;}
    frameWorkingDNA(patch);
  }
  function resetHeadOn() {
    updateView({camera:null,rotation:0});
  }
  useEffect(() => {
    const closePopups = event => {
      if (!event.target.closest(".viewport-context-menu")) setContextMenu(null);
      document.querySelectorAll(".studio-menu[open]").forEach(menu => {
        if (!menu.contains(event.target)) menu.open = false;
      });
    };
    const shortcuts = event => {
      if(runSnapshotInspection?.workspaceId===work?.id)return;
      if(event.isComposing||event.keyCode===229||event.defaultPrevented)return;
      // Shared modal owns keyboard interaction, even if focus was still on the
      // background during its opening commit. Native text undo remains native.
      if(modal){if(event.key==='Escape'){event.preventDefault();setModal(null);}return;}
      if(!work||authIdentity.current.phase!=='verified')return;
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();setModal('commands');return;}
      if (event.key === "Escape") {
        setAutomationOpen(false);
        setContextMenu(null); setMenuOpen(false); setPropertiesOpen(false); setModal(null); setAdvancedEditing(false);
        setLensOpen(false); setInteractionMode("orbit"); setNoteEditor(null);
        document.querySelectorAll(".studio-menu[open]").forEach(menu => { menu.open = false; });
        if (toolOpen) activatePanel("explore");
        return;
      }
      if (keyboardTextOwnsEvent(event.target)) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && historyIndex === null && !readOnlyProject) { event.preventDefault(); undo(event.shiftKey); return; }
      if (keyboardControlOwnsEvent(event.target)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "F3") { event.preventDefault(); document.querySelector('[aria-label="Search genome"]')?.focus(); }
      if (event.key.toLowerCase() === "n") { event.preventDefault(); setPropertiesOpen(open => !open); }
      if (event.key === "Home" && historyIndex === null) { event.preventDefault(); frameOpenedDNA(); }
      if (event.key.toLowerCase() === "f" && historyIndex === null) { event.preventDefault(); updateView({ center: state.start + (range.start + range.end) / 2, span: Math.max(36, (range.end - range.start) * 1.4), sceneLevel: "sequence" }); }
    };
    window.addEventListener("pointerdown", closePopups);
    window.addEventListener("keydown", shortcuts);
    return () => { window.removeEventListener("pointerdown", closePopups); window.removeEventListener("keydown", shortcuts); };
  }, [toolOpen, historyIndex, work?.id, user?.id, readOnlyProject, state.genome, state.chrom, state.browsingReference, state.start, state.sequence.length, range.start, range.end,runSnapshotInspection,modal]);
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
    pending={authPhase==='pending'} sessionUnknown={authPhase==='unknown'} sessionMessage={authPhase==='pending'?'Verifying browser session. Other account changes are paused.':authPhase==='unknown'?`Browser session unknown. Editing is paused. ${authSessionError}`:authSessionError}
    onRetrySession={retrySessionCheck} onClose={()=>setModal(null)} onSignOut={signOut} onModeChange={changeAuthMode} onSubmit={signIn}
    onNameChange={e=>changeAuthField('name',e.target.value)} onEmailChange={e=>changeAuthField('email',e.target.value)} onPasswordChange={e=>changeAuthField('password',e.target.value)}/>;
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
        {authPhase==='verified'&&user&&<>
          <label>Verified workspace<select aria-label="Select verified workspace" value="" onChange={changeWorkspace}><option value="" disabled>Choose a workspace</option>{workspaces.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <button disabled={!!busy} onClick={retryWorkspaceLoading}>Retry workspace loading</button>
        </>}
        {accountDialog}
      </div>
    ));
  return endPhaseRender(phaseRender,(
    <WindowArrangementContext.Provider value={windowArrangement}><div className={`app studio-app spec2-app layout-${layout}${propertiesOpen ? " has-properties" : ""}`} style={{'--inspector-width':`${presentation.panelWidths?.inspector||290}px`,'--tools-width':`${presentation.panelWidths?.tools||650}px`}} data-layout={layout} onPointerDownCapture={pauseFollow} onWheelCapture={pauseFollow} onKeyDownCapture={event=>{if(!['Shift','Control','Alt','Meta'].includes(event.key))pauseFollow(event);}} data-theme={shownView.theme || "dark"} data-reduced-motion={shownView.reducedMotion || systemReducedMotion}>
      <header className="topbar">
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
        <WorkspaceMenubar replaying={historyIndex!==null} conflictCount={(work.conflicts||[]).filter(c=>c.status==="open").length} peers={peers} userId={user.id}
          activeStrand={activeStrand} theme={shownView.theme} reducedMotion={shownView.reducedMotion} nav={nav} busy={busy}
          onNew={() => { setNewSequence(""); setModal("new"); }}
          onOpenControls={() => setMenuOpen(true)}
          onImport={() => setModal("import")}
          onCopy={copyDocument}
          onExportWorkspace={exportWorkspaceArchive}
          onExportFasta={() => download("sequence.fasta", projectFastaExport(work, historyIndex))}
          onExportAnnotations={() => { try { download("annotations.bed", exportAnnotationBed(projectExportState(work,historyIndex),work.id)); } catch(error) { fail(error.message); } }}
          onExportVcf={()=>{try{download('working-copy-difference.vcf',exportVariantVcf(projectExportState(work,historyIndex)),'text/plain');}catch(error){fail(error.message);}}}
          onEditDNA={openLens}
          onUndo={undo}
          onConflicts={() => setModal("conflicts")}
          onAdvancedEditor={() => { activatePanel("edit"); setAdvancedEditing(true); }}
          onActivatePanel={activatePanel}
          onFollow={setFollowing}
          onRequestLayout={requestLayout}
          onCommands={() => setModal('commands')}
          onArrange={()=>setModal('layout-arrangement')}
          onFrame={frameOpenedDNA}
          onResetHeadOn={resetHeadOn}
          onToggleProperties={() => setPropertiesOpen(open => !open)}
          onToggleDock={() => setDockOpen(open => !open)}
          onToggleCollection={() => setMenuOpen(open => !open)}
          onReverseComplement={() => updateView({ strand: activeStrand === "+" ? "-" : "+" })}
          onToggleTheme={() => updateView({ theme: shownView.theme === "light" ? "dark" : "light" })}
          onToggleMotion={() => updateView({ reducedMotion: !shownView.reducedMotion })}
          onConventional={() => { setDockOpen(true); setPresentation({tracksOpen:true}); updateView({ layout: "conventional", dockOpen: true }); }}
          onImmersive={() => { setDockOpen(false); setPresentation({tracksOpen:false}); updateView({ layout: "immersive", dockOpen: false, dockHeight: 28 }); }}
          onFeatures={() => setModal("features")}
          onToggleAutomatic={()=>setAutomationOpen(value=>!value)}
          onSelect={() => setInteractionMode("select")}
          onChooseTool={chooseTool}
          onAnnotations={() => setModal("annotations")}
          onTutorial={openTutorial}
          onHints={() => setHintOpen(true)}/>
        <WorkspaceLayoutSwitch layout={layout} pendingLayout={pendingLayout} layoutError={layoutError} onRequestLayout={requestLayout}/>
        <GenomeSearch value={search} matches={matches} suggestionIndex={suggestionIndex} searching={searching} onSubmit={searchGenome} decode={decode}
          onKeyDown={event=>{
            if(searchComposition.current||event.nativeEvent.isComposing||event.nativeEvent.keyCode===229){event.stopPropagation();return;}
            if(event.key==='Escape'){event.stopPropagation();searchEpoch.current++;setMatches([]);setSearching(false);setSuggestionIndex(-1);}
            if(['ArrowDown','ArrowUp'].includes(event.key)&&matches.length){event.preventDefault();setSuggestionIndex(index=>(index+(event.key==='ArrowDown'?1:-1)+matches.length)%matches.length);}
          }}
          onCompositionStart={()=>{searchComposition.current=true;setSearchComposing(true);}}
          onCompositionEnd={event=>{searchComposition.current=false;setSearchComposing(false);setSearch(event.currentTarget.value);}}
          onBlur={()=>{searchComposition.current=false;setSearchComposing(false);}}
          onChange={(e)=>setSearch(e.target.value)} onNavigate={navigate}/>
        <WorkspaceHeaderActions user={user} peers={peers} onShare={share} onAccount={()=>{setModal("auth");setAuthMode(user.guest?"register":"login");}}/>
      </header>
      <WorkspaceModebar nav={nav} shownPanel={shownPanel} projectName={state.name} onActivatePanel={activatePanel}/>
      <div className="app-body">
        {following&&<div className="follow-status" role="status">Following {peers.find(peer=>peer.user.id===following)?.user.name||'collaborator'} · local interaction pauses follow <button data-follow-command onClick={()=>setFollowing(null)}>Stop following</button></div>}
        <section className="automation-panel" hidden={!automationOpen} aria-label="Automatic context controls">
          <WindowResize label="automatic context" anchoredRight resetKey={layout}/>
          <header><strong>Automatic context</strong><button aria-label="Close automatic context" onClick={()=>setAutomationOpen(false)}>×</button></header>
          <AutomaticAnalysis layout={layout} enabled={historyIndex===null} presentationVisible={automationOpen} state={historyIndex===null?work.state:state} selected={selected} selectedPrimerPair={data!==automaticData?primerPairSelection:null} selectedPrimerGate={data!==automaticData?data.tracks[0][AUTOMATIC_PRESENTATION_GATE]:null} onSelectPrimerPair={setPrimerPairSelection} tracks={automaticData.tracks||[]} range={range} owner={work.id} reference={sourceData} browsingReference={browsingOutsideProject} draft={localDraft}
            onResults={automaticPublisher.publish} onSelect={feature=>{if(feature.genome===work.state.genome&&feature.chrom===work.state.chrom&&feature.domain!=='reference')setLocalBrowse({workspaceId:work.id,location:null});setSelected(feature);updateView({center:(feature.start+feature.end)/2,span:Math.max(36,feature.end-feature.start),sceneLevel:'sequence'});}}
            onAnnotate={historyIndex===null&&!readOnlyProject?hit=>action('annotation',{kind:'highlight',start:hit.start,end:hit.end,label:hit.name||hit.id,color,provenance:hit.provenance,...(hit.domain==='reference'?{anchor:{domain:'reference',kind:'interval',assembly:hit.assembly,contig:hit.contig,start:hit.start,end:hit.end}}:{})}).catch(()=>{}):undefined}/>
        </section>
        <WorkspaceCollectionSidebar open={menuOpen} layout={layout} workspaceId={work.id} workspaceName={work.state.name} workspaces={workspaces}
          onRefreshList={refreshList} onWorkspaceChange={changeWorkspace}
          online={online} actionStatus={actionStatus} statusIdentity={statusIdentity.current} draftPending={draftPending} busy={busy} viewDirty={viewDirty} syncPaused={syncPause.paused}
          onClose={()=>setMenuOpen(false)} assembly={state.genome} organisms={organisms} onOrganismChange={organismChange}
          referenceSequences={chromosomeAssembly===state.genome?chromosomes:[]} referenceDisabled={historyIndex!==null || state.genome==='custom'}
          onReferenceOpen={async sequence => {try {await navigate({chrom:sequence.name,start:0,end:sequence.size});} catch(error) {fail(error.message);}}}
          overlays={state.overlays} tracks={state.tracks} onBrowseTracks={browseTracks} onToggleOverlay={(key,enabled)=>action("overlay",{key,enabled:!enabled}).catch(()=>{})}
          evidenceKey={`${work.id}:${historyIndex??'live'}`} evidenceReadOnly={viewerProject||historyIndex!==null} evidenceTracks={trackData.tracks||[]} onEvidenceRetry={evidence.retry} onEvidenceCancel={evidence.cancel}
          onScale={historyIndex===null&&!viewerProject?(track,scaleLock)=>action('track',{...(work.state.tracks.find(item=>item.id===track.id)||{...track,features:[]}),scaleLock}):undefined} onSharedScale={historyIndex===null&&!viewerProject?(tracks,scaleLock)=>Promise.all(tracks.map(track=>action('track',{...(work.state.tracks.find(item=>item.id===track.id)||{...track,features:[]}),scaleLock}))):undefined}
          onNew={()=>setModal("new")} onExport={exportWorkspaceArchive}/>
        <main className="main">
          <WorkspaceHeaderNotices organisms={organisms} assembly={state.genome} chrom={state.chrom} workspaceName={state.name} onRename={()=>{setNewName(state.name);setModal("rename");}}
            replaying={historyIndex!==null} center={shownView.center} span={shownView.span} source={state.source} openSpan={formatSpan(state.sequence.length)} revision={historyIndex??work.revision}
            error={error} notice={notice} unresolvedResume={unresolvedResume?.workspaceId===work?.id?unresolvedResume:null}
            onDismissError={()=>setError("")} onDismissNotice={()=>setNotice("")} onDismissResume={()=>setUnresolvedResume(null)}/>
          {documentCreationPending&&<div className="toast notice" role="status" aria-label="Document creation status">{documentSubmission.label} in progress. Closing or changing views does not cancel records already being saved.</div>}
          {historyIndex !== null && <HistoricalPlaybackControls shownPanel={shownPanel} historyIndex={historyIndex} headRevision={work.revision} playing={playing} speed={speed} readOnly={readOnlyProject}
            onTogglePlaying={()=>setPlaying(value=>!value)} onRevisionChange={e=>{setPlaying(false);setHistoryIndex(Number(e.target.value));}} onSpeedChange={e=>setSpeed(Number(e.target.value))}
            onRestore={previewRestore} onReturnLive={()=>{setPlaying(false);setHistoryIndex(null);}} bookmarkName={bookmarkName} bookmarks={work.state.versionBookmarks||[]}
            onBookmarkNameChange={event=>setBookmarkName(event.target.value)} onSaveBookmark={saveNamedVersion} onSelectBookmark={selectNamedVersion}/>}
          <ScientificToolDrawer open={toolOpen} toolsWidth={presentation.panelWidths?.tools} shownPanel={shownPanel}
            onClose={() => { setPanel("explore"); action("view", { panel: "explore" }).catch(() => {}); }}
            keyedPanelIdentity={historyIndex===null?'live-'+work.id:historyPosition(work,historyIndex).key} replaySnapshot={historyPosition(work,historyIndex)}
            mutationsAllowed={!viewerProject} readOnly={historyIndex!==null} panelWorkspace={{...work,state:historyIndex===null?work.state:state}} panelState={historyIndex===null?work.state:state}
            workspaceId={work.id} workspaceRevision={work.revision} replayRevision={historyIndex} historyToken={{eventCount:work.events.length,headEventId:work.events.at(-1)?.id??null}}
            selection={range} importedSourceTracks={(historyIndex===null?work.state:state).tracks||[]} transcript={compatibleTranscript}
            onError={scientificToolError} onCreateSequence={(sequence,name)=>{setNewSequence(sequence);setNewName(name);setModal("new");}} onRecord={recordAnalysis}
            onInspectRun={(manifest,result)=>{if(manifest?.workspaceId===workRef.current?.id)setActiveAnalysis({manifest,result});}}
            onPublishSimulation={publishSimulation} onInputIntent={documentInputIntent}
            onFocus={focusAnalysisResult} onApplyProposal={applySequenceProposal} onCreateProposal={openSequenceProposal} onAnnotate={annotate}
            onShowGuides={async (guides) => {
                  const g =
                    guides.find(
                      (g) =>
                        Number.isFinite(g.position) &&
                        (!g.chrom || g.chrom === state.chrom),
                    ) || guides[0];
                  if (!g || !Number.isFinite(g.position))
                    return fail(
                      "Selected guides need genomic positions to display them.",
                    );
                  if (
                    (g.chrom && g.chrom !== state.chrom) ||
                    g.position < state.start ||
                    g.position + 23 > state.end
                  ) {
                    if (state.genome === "custom")
                      return fail("This guide is outside the custom sequence.");
                    await loadRegion(
                      state.genome,
                      g.chrom || state.chrom,
                      Math.max(0, g.position - 30),
                      g.position + 100,
                      72,
                    );
                  }
                  await action("view", {
                    center: g.position + 11,
                    span: 72,
                    rotation: 0,
                    sceneLevel: "sequence",
                    camera: null,
                  });
                  await action("overlay", { key: "crispr", enabled: true });
                  setPanel("explore");
                }}/>
            <div className="browser-layout">
              <div className="browser-main">
                <section className="browser-card">
                  <WorkspaceViewportToolbar shelfOrder={presentation.shelfOrder} shelfDensity={presentation.shelfDensity} busy={!!busy||readOnlyProject} mode={interactionMode} onMode={chooseTool}
                    onDock={() => setDockOpen(open => !open)} dockOpen={editorDockOpen} onLayers={()=>setMenuOpen(open=>!open)} onProperties={()=>setPropertiesOpen(open=>!open)} propertiesOpen={propertiesOpen}
                    onHistory={()=>activatePanel("history")} onFrame={frameOpenedDNA} tracksVisible={tracksVisible} graphicsLost={graphicsLost} onToggleTracks={toggleTracks} navigationDisabled={historyIndex!==null}
                    onPanLeft={()=>updateView({center:view.center-view.span*.3})} onPanRight={()=>updateView({center:view.center+view.span*.3})} onZoom={zoom} spanLabel={formatSpan(shownView.span)} onResetHeadOn={resetHeadOn}/>
                  <div
                    className={`scene${dockOpen ? " scene-with-dock" : ""}`}
                    ref={sceneElement}
                    tabIndex={0}
                    aria-label="3D genome viewport"
                    onPointerMoveCapture={event => { scenePointer.current = { x: event.clientX, y: event.clientY }; }}
                    onContextMenu={event => event.preventDefault()}
                    onPointerDown={event => { if (event.button === 2) contextGesture.current = { x: event.clientX, y: event.clientY }; }}
                    onPointerUp={event => {
                      const start = contextGesture.current;
                      if (event.button === 2 && start && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 5)
                        setContextMenu({ x: event.clientX, y: event.clientY });
                      contextGesture.current = null;
                    }}
                    onKeyDown={event => {
                      if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
                        event.preventDefault();
                        const bounds = event.currentTarget.getBoundingClientRect();
                        setContextMenu({ x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 });
                      }
                    }}
                  >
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
                        <GenomeScene
                          onKeepConventional={()=>setDockOpen(true)}
                          workspaceId={work.id}
                          userId={user.id}
                          isLive={historyIndex===null}
                          onCardPlacementChange={(key,position)=>setPresentation(old=>{const cardPositions={...old.cardPositions};if(position)cardPositions[key]=position;else delete cardPositions[key];return {cardPositions};})}
                          state={sceneState}
                          view={{ ...shownView, dockOpen }}
                          data={trackData}
                          chromosomeOverview={matchingOverview}
                          geneView={!!shownView.geneView}
                          chromosomes={chromosomes}
                          sceneLevel={sceneLevel}
                          interactionMode={interactionMode}
                          strand={activeStrand}
                          readOnly={historyIndex !== null || !!busy || readOnlyProject}
                          selectedFeature={selected}
                          onDismissSelected={() => {}}
                          onInspect={feature => { setSelected(feature); setPropertiesOpen(true); }}
                          onBoundary={offset => selectRange({ start: offset, end: offset }, true)}
                          onReferenceRange={({genome,chrom,start,end}) => {setLensOpen(false);setSelected({kind:"Reference selection",name:"Selected reference region",genome,chrom,start,end,
                            anchor:{domain:"reference",kind:"interval",assembly:genome,contig:chrom,start,end}});}}
                          onEditAnchor={publishLensAnchor}
                          onPinPreview={preview => setPinPreview(preview ? { ...preview, observedAt: performance.now() } : null)}
                          previewBoundary={numericPinBoundary}
                          onPinnedCardsChange={cards => updateView({ pinnedCards: JSON.parse(JSON.stringify(cards)) })}
                          onAnnotationPresentation={(id, presentation) => action("updateAnnotation", { id, presentation }).catch(() => {})}
                          onUpdateAnnotation={payload=>action('updateAnnotation',payload)}
                          onAnnotationError={fail}
                          onRemoveAnnotation={id => action("removeAnnotation", { id }).catch(() => {})}
                          onPinPlace={payload => placePin(payload).catch(error => fail(error.message))}
                          onSketchCreate={payload => action("annotation", { kind: "locus-sketch", start: payload.anchor.start, end: payload.anchor.end,
                            label: "Locus sketch", strand: activeStrand, color: payload.style.color, points: payload.points, plane: payload.plane,
                            style: payload.style, shape: payload.shape }).catch(() => {})}
                          sketchShape={sketchShape}
                          annotationColor={color}
                          onContextLost={() => { setGraphicsLost(true);window.dispatchEvent(new Event('biolens-renderer-failed')); }}
                          onContextRestored={() => {if(activeDockDraft()||localDraft?.owner===work?.id&&localDraft.sequence!==work?.state.sequence)setKeepDraftDock(true);setGraphicsLost(false);}}
                          onRequestExact={coordinate => { updateView({ center: coordinate, span: 36, sceneLevel: "sequence", geneView: false }); setLensOpen(coordinate>=state.start&&coordinate<state.start+state.sequence.length); }}
                          onReferenceHighlight={({genome,chrom,start,end}) => action("annotation", {
                            kind:"highlight", label:"Highlight", color, strand:activeStrand,
                            anchor:{domain:"reference",kind:"interval",assembly:genome,contig:chrom,start,end},
                          }).catch(() => {})}
                          selectedRange={range}
                          onRange={(r, final) => selectRange(r, final)}
                          onCameraChange={camera => updateView({ camera })}
                          onGenomicPan={(delta, camera) => {
                            const current = viewRef.current;
                            const center = state.genome === "custom"
                              ? Math.max(state.start + Math.min(current.span, state.sequence.length) / 2,
                                Math.min(state.start + state.sequence.length - Math.min(current.span, state.sequence.length) / 2, current.center + delta))
                              : current.center + delta;
                            updateView({ center, camera });
                          }}
                          layout={layout}
                          onPinchView={({span,center})=>{
                            const size=chromosomes.find(c=>c.name===state.chrom)?.size;
                            const bounded=boundGenomicPinchView({span,center},{start:state.genome==='custom'?state.start:0,end:size||(state.genome==='custom'?state.start+state.sequence.length:1e12)});if(!bounded)return;
                            const next={...bounded,sceneLevel:bounded.span>=5e6?size&&bounded.span>size*1.05?'genome':'chromosome':'sequence'};
                            if(historyIndex!==null)setReplayView({...shownView,...next});else updateView(next);
                          }}
                          onPinchChromosome={async(c,center)=>{
                            const span=Math.min(c.size,100000),start=Math.max(0,Math.min(c.size-span,Math.floor(center-span/2)));
                            if(historyIndex!==null){if(c.name===state.chrom)setReplayView({...shownView,center:start+span/2,span,sceneLevel:'sequence'});return;}
                            try{await navigate({chrom:c.name,start,end:start+span});}catch(error){fail(error.message);}
                          }}
                          onNavigate={(center, span) => updateView({ center, span, sceneLevel: "sequence", geneView: false })}
                          onFocusRecord={focusSceneRecord}
                          onSelect={sceneSelectFeature}
                          onHover={setHover}
                          peers={shownPeers}
                          onChromosome={async c => { try { await navigate({ chrom: c.name, start: 0, end: c.size }); } catch(error) { fail(error.message); } }}
                        />
                      </Suspense>
                    </SceneBoundary>
                    <AnnotationOverlay key={work.id} color={color} annotations={state.freeformAnnotations || []}
                      active={interactionMode === "view-sketch" && historyIndex === null && !busy && !readOnlyProject} anchor={annotationAnchor}
                      onCreate={payload => {
                        if (workRef.current?.id !== work.id) return Promise.reject(new Error("Workspace switched. Retry the annotation."));
                        return action("freeformAnnotation", payload);
                      }} onRemove={id => action("removeFreeformAnnotation", { id })} onError={fail} />
                    {(historyIndex===null&&bulkEditPreview||lensOpen && state.selection?.kind !== "interval-set" && !editorDockOpen && sceneLevel === "sequence") && <AnchoredSequenceLens store={lensAnchors} scope={lensAnchorScope} sceneRef={sceneElement}>
                      <header><strong>Sequence lens · {activeStrand} strand</strong><button onClick={() => updateView({ strand: activeStrand === "+" ? "-" : "+" })}>Reverse complement</button><button aria-label="Close sequence lens" disabled={!!bulkEditPreview} title={bulkEditPreview?'Apply or explicitly cancel the retained edit preview before closing.':undefined} onClick={() => setLensOpen(false)}>×</button></header>
                      <InlineSequenceEditor key={`${work.id}-lens-${activeStrand}`} state={state} range={range} readOnly={historyIndex !== null || readOnlyProject || state.browsingReference}
                        syncPaused={syncPause.paused} canSync={canSyncDraft} annotationColor={color} bulkPreview={bulkEditPreview} onBulkPreviewChange={setBulkEditPreview}
                        onDraft={onEditorDraft}
                        strand={activeStrand} focusToken={focusToken} recoveryKey={work.id} compact
                        acknowledgedEvents={work.events} acknowledgedRevision={work.revision} onRange={r=>selectRange(r,false)} onEdit={editDNA} onAnnotate={payload => action("annotation", payload)} onUndo={() => undo(false)} onRedo={() => undo(true)} onError={fail}/>
                    </AnchoredSequenceLens>}
                    {hintOpen && <aside className="first-use-hints"><strong>Schematic genome workspace</strong><p>Drag empty space to rotate. Drag on readable sequence to select. Scroll to zoom.</p><p>Click a base or boundary to type. Pin places a note between bases. F frames the selection.</p><button onClick={() => { setHintOpen(false); localStorage.setItem("biolens:hints-dismissed", "1"); }}>Got it</button></aside>}
                    {hover && <SceneTooltip feature={hover} chrom={state.chrom} sceneRef={sceneElement} pointerRef={scenePointer}/>}
                    <div className="scene-bottom">
                      <div className="base-legend">
                        {Object.entries(BASE_COLORS)
                          .filter(([b]) => b !== "N")
                          .map(([b, c]) => (
                            <span key={b}>
                              <i style={{ background: c }} />
                              {b}
                            </span>
                          ))}
                        <span className="legend-detail">
                          Watson–Crick pairing
                        </span>
                      </div>
                      <span>Wheel: zoom · Ctrl-click: zoom to target · Drag: select DNA / orbit background · Right-drag: pan</span>
                    </div>
                  </div>
                  {noteEditor && state.annotations.find(a => a.id === noteEditor) && <AnchoredNoteEditor key={`${work.id}:${noteEditor}`} workspaceId={work.id} userId={user.id} readOnly={historyIndex!==null||readOnlyProject} annotation={state.annotations.find(a => a.id === noteEditor)} onSave={payload => action("updateAnnotation", payload)} onClose={() => setNoteEditor(null)} onError={fail}/>}
                  <GenomeContext state={state} view={shownView} data={trackData}
                    level={sceneLevel} overview={matchingOverview} loadingOverview={loadingOverview}
                    onTracks={() => setPresentation({tracksOpen:true})} />
                  {(state.deletedAnnotations || []).filter(a => a.mappingStatus === "deleted-target").length > 0 && <button className="deleted-target-marker" onClick={() => setModal("annotations")}>{state.deletedAnnotations.filter(a => a.mappingStatus === "deleted-target").length} annotations have deleted targets</button>}
                  {["pin", "select", "highlight", "text"].includes(interactionMode) && <ExactTools state={state} range={range} strand={activeStrand} mode={interactionMode} preview={pinPreview}
                    key={`${preparedNoteOwner}:${preparedNotePanel}`} noteText={preparedNote} onNoteTextChange={setPreparedNote} onDiscardNote={()=>setPreparedNote('')} draftStatus={preparedNoteStatus}
                    color={color} onColor={setColor}
                    previewBoundary={numericPinBoundary} onPreviewBoundary={setNumericPinBoundary}
                    onSelectIntervals={intervals => { setLensOpen(false); action("selection", { kind: "interval-set", intervals, strand: activeStrand }).catch(() => {}); }}
                    onRange={selectRange} onPin={placePin} onAnnotation={payload => action("annotation", payload)} onClose={() => chooseTool("orbit")} onError={error => fail(error.message || error)}/>}
                  {interactionMode === "draw" && <div className="annotation-help"><strong>LOCUS SKETCH</strong><span>Plane stays fixed while drawing; vector strokes follow this locus after release.</span>
                    <select aria-label="Sketch shape" value={sketchShape} onChange={e => setSketchShape(e.target.value)}>{["pen", "arrow", "rectangle", "ellipse"].map(shape => <option key={shape}>{shape}</option>)}</select>
                    <label>Color <input aria-label="Locus sketch color" type="color" value={color} onChange={e => setColor(e.target.value)}/></label>
                    <NumericSketchTools state={state} view={shownView} range={range} strand={activeStrand} shape={sketchShape} color={color} readOnly={historyIndex!==null||readOnlyProject||!!busy} onCreate={payload=>action('annotation',{kind:'locus-sketch',start:payload.anchor.start,end:payload.anchor.end,label:'Locus sketch',strand:activeStrand,color:payload.style.color,points:payload.points,plane:payload.plane,style:payload.style})} onError={fail}/>
                    <button onClick={() => setModal("annotations")}>Erase or manage strokes</button><button onClick={() => chooseTool("orbit")}>Done</button></div>}
                  {interactionMode === "view-sketch" && <div className="annotation-help">
                    <strong>FREE-FORM PEN</strong><span>Draw anywhere · double-click to type a note · no base snapping</span>
                    <small>Viewport notes, not genomic coordinates. Bound to this region and zoom.</small>
                    <label>Color <input aria-label="Free-form annotation color" type="color" value={color} onChange={e => setColor(e.target.value)}/></label>
                    <button onClick={() => setInteractionMode("orbit")}>Done</button>
                    {(state.freeformAnnotations || []).slice(-6).map(ink => <button key={ink.id} aria-label={`Remove freeform annotation ${ink.id}`}
                      onClick={() => action("removeFreeformAnnotation", { id: ink.id }).catch(() => {})}>Remove {ink.label || "ink stroke"}</button>)}
                  </div>}
                  <WorkspaceViewFooter chromosomeSpan={chromosomes.find(c=>c.name===state.chrom)?.size||Math.max(12,state.sequence.length)} sceneLevel={sceneLevel} geneView={shownView.geneView} span={shownView.span} rotation={shownView.rotation}
                    onDetail={(label,span)=>label==="Gene"?frameGene():updateView({span,geneView:false,
                      ...(sceneLevel!=="sequence"&&!["Chromosome","Genome"].includes(label)&&state.sequence.length?{center:state.start+state.sequence.length/2}:{}),
                      ...(label==="Chromosome"?{center:span/2,sceneLevel:"chromosome"}:{sceneLevel:label==="Genome"?"genome":"sequence"}),
                    })} onRotationChange={e=>updateView({rotation:Number(e.target.value)})}/>
                  <div className="studio-bottom-dock" hidden={!dockOpen} style={{ height: `${shownView.dockHeight || 28}%`, maxHeight: "50%" }}>
                    <div className="dock-header"><span><Scissors size={13} /> {editorDockOpen?(browsingOutsideProject?"REFERENCE BROWSER":"SEQUENCE EDITOR"):"2D TRACKS"}</span>
                      <label>Height <input aria-label="Conventional browser height" type="range" min="20" max="50" value={shownView.dockHeight || 28} onChange={e => updateView({ dockHeight: Number(e.target.value) })}/></label>
                      <button hidden={!editorDockOpen} onClick={() => updateView({ strand: activeStrand === "+" ? "-" : "+" })}>{activeStrand} strand</button>
                      <button hidden={!editorDockOpen} aria-pressed={advancedEditing} onClick={() => { setAdvancedEditing(open => !open); setPanel("edit"); }}>Advanced range editor</button>
                      <button hidden={!editorDockOpen} aria-label="Close sequence dock" onClick={() => { setDockOpen(false); setAdvancedEditing(false); }}><X size={14} /></button>
                      <button hidden={!tracksVisible} disabled={graphicsLost} onClick={()=>setPresentation({tracksOpen:false})}>Hide 2D tracks</button>
                    </div>
                  {stream&&<div className="stream-note">Reference browsing · your working construct is preserved. <button disabled={!canOpenStream||!!navigationPreview} onClick={openStream}>Open this region for editing</button></div>}
                  <div className="sequence-editor-surface" hidden={!editorDockOpen}>
                  {sceneLevel === "sequence" && browsingOutsideProject && <section className="dock-reference-preview" aria-label="Visible reference preview">
                    <div role="status">Reference browsing only. Open this region as a new construct before editing its DNA. {work.state.sequence.length>0&&<button onClick={frameOpenedDNA}>Return to opened DNA</button>}</div>
                    {visibleReference?<><label htmlFor="visible-reference-dna">{state.genome} {state.chrom}:{(visibleReference.start+1).toLocaleString()}–{visibleReference.end.toLocaleString()} · {activeStrand} strand · Read-only{visibleReference.excerpt?' · 200 bp excerpt centered on view':''}</label>
                      <textarea id="visible-reference-dna" aria-label="Visible reference DNA" readOnly rows={2} value={activeStrand==='-'?reverseComplement(visibleReference.sequence):visibleReference.sequence}/></>:<small>Waiting for reference sequence at the current locus.</small>}
                  </section>}
                  {sceneLevel === "sequence" && !browsingOutsideProject && <InlineSequenceEditor key={`${work.id}-dock-${activeStrand}`}
                    syncPaused={syncPause.paused} canSync={canSyncDraft}
                    annotationColor={color}
                    bulkPreview={bulkEditPreview} onBulkPreviewChange={setBulkEditPreview} showBulkPreview={false}
                    onDraft={onEditorDraft}
                    state={state} range={range} readOnly={historyIndex !== null || readOnlyProject || state.selection?.kind === "interval-set"}
                    viewport={shownView}
                    strand={activeStrand} focusToken={focusToken} recoveryKey={work.id} onUndo={() => undo(false)} onRedo={() => undo(true)}
                    acknowledgedEvents={work.events} acknowledgedRevision={work.revision} onRange={r => selectRange(r,false)} onEdit={editDNA}
                    onAnnotate={payload => action("annotation", payload)} onError={fail} />}
                  </div>
                  {tracksVisible && <SequenceTracks
                    workspaceId={work.id} state={state} view={shownView} data={trackData} onSelect={selectFeature}
                    onHover={setHover} onRange={selectRange} onZoom={zoom} selectedRange={range} peers={shownPeers} />}
                  </div>
                  {stream && !dockOpen && (
                    <div className="stream-note">
                      Browsing a streamed reference region.{" "}
                      <button disabled={!canOpenStream||!!navigationPreview} onClick={openStream}>
                        Open this region for editing
                      </button>
                    </div>
                  )}
                </section>
                {shownPanel === "history" && historyIndex === null ? (
                  <WorkspaceHistoryPanel layout={layout} headRevision={work.revision} historyIndex={historyIndex} playing={playing} speed={speed} readOnly={readOnlyProject}
                    diffFrom={diffFrom} diff={diff} historyTargetIsDraft={historyTarget.isDraft} events={work.events} bookmarkName={bookmarkName} bookmarks={work.state.versionBookmarks||[]}
                    onBookmarkNameChange={event=>setBookmarkName(event.target.value)} onSaveBookmark={saveNamedVersion} onSelectBookmark={selectNamedVersion}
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
                ) : shownPanel === "edit" && advancedEditing ? (
                  <AdvancedRangeEditor layout={layout} shownPanel={shownPanel} sequence={state.sequence} start={state.start} range={range}
                    replacementDNA={editSequence} annotationLabel={annotation} color={color} annotations={state.annotations} mutationDisabled={historyIndex!==null||readOnlyProject}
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
                    onSelectRange={selectRange} onApplyEdit={applyEdit} onAnnotate={() => annotate()}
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
                            setEditSequence(e.target.value.toUpperCase())} onAnnotationChange={(e) => setAnnotation(e.target.value)} onColorChange={(e) => setColor(e.target.value)}/>
                ) : null}
              </div>
              <WorkspaceInspector open={propertiesOpen} width={presentation.panelWidths?.inspector} selected={selected} annotationInspection={annotationInspection} isLive={historyIndex===null}
                onClose={() => setPropertiesOpen(false)} onShowProject={showInspectedProject} onBrowseReference={browseInspectedReference}
                onOpenFeature={openInspectedFeature} onHistory={() => setPanel("history")} decode={decode}
                assembly={state.genome} chrom={state.chrom} annotationLibrary={state.annotationLibrary} sequenceLength={state.sequence.length} gcContent={sequenceGCContent}
                annotationCount={state.annotations.length} source={state.source} user={user} peers={peers}/>
            </div>
        </main>
      </div>
          <WorkspaceStatusbar actionStatus={actionStatus} statusIdentity={statusIdentity.current} draftPending={draftPending} busy={busy} viewDirty={viewDirty} online={online}
            syncPaused={syncPause.paused} syncError={syncPause.error} canToggleSync={!!syncIdentity} onToggleSync={()=>setSyncPaused(syncIdentity,!syncPause.paused)}
            retryState={recoveryRetryStatus?.workspaceId===work.id&&recoveryRetryStatus?.userId===user.id?recoveryRetryStatus.status:null} retryAttempt={recoveryRetryStatus?.attempt} retryNextDelay={recoveryRetryStatus?.nextDelay}
            onRetry={()=>recoveryRetry.current?.controller.start()} onReviewRejected={()=>setModal('conflicts')}
            source={state.source} unknownSequence={state.syntheticReference?.unknownSequence} genome={state.genome} chrom={state.chrom} sequenceLength={state.sequence.length}/>
      <StudioContextMenu position={contextMenu} onClose={() => setContextMenu(null)}
        onFrame={frameOpenedDNA} onSelect={() => setInteractionMode("select")}
        onEdit={() => activatePanel("edit")}
        onAnnotate={() => { setDockOpen(true); setTimeout(() => document.querySelector('[aria-label="Name highlighted DNA annotation"]')?.focus(), 0); }}
        onProperties={() => setPropertiesOpen(true)}
        onSearch={() => document.querySelector('[aria-label="Search genome"]')?.focus()} />
      {tutorialOpen&&user?.id&&work&&<TutorialWindow userId={user.id} currentLayout={layout} collapsed={tutorialCollapsed} modalOpen={modal} onToggle={()=>setTutorialCollapsed(value=>!value)} onClose={()=>setTutorialOpen(false)} onApply={applyTutorialSetup}/>}
      {modal === 'commands' && <CommandPaletteDialog onClose={()=>setModal(null)} onTutorial={()=>{setModal(null);openTutorial();}}
        onLayout={name=>{requestLayout(name);setModal(null);}} onSearch={()=>{setModal(null);document.querySelector('[aria-label="Search genome"]')?.focus();}}
        onBrowser={()=>{setDockOpen(true);setModal(null);}} onAnnotations={()=>setModal('annotations')}/>}
      {modal === "new" && <NewWorkspaceDialog name={newName} sequence={newSequence} preview={newSequencePreview} pending={documentCreationPending} pendingLabel={documentSubmission?.label} onNameChange={e=>{documentInputIntent();setNewName(e.target.value);}}
        onSequenceChange={e=>{documentInputIntent();setNewSequence(e.target.value);}} onCreate={newDocument} onClose={()=>setModal(null)}/>}
      {modal === "rename" && <RenameWorkspaceDialog name={newName} onNameChange={e=>setNewName(e.target.value)} onClose={()=>setModal(null)} onSave={async () => {
              const session=captureModalSession();
              await action("rename", { name: newName });
              if(isCurrentModalSession(session))setModal(null);
              refreshList();
            }}/>}
      {modal === "share" && <WorkspaceShareDialog invite={invite} role={inviteRole} replaceAllowed={work.owner===user?.id} onClose={()=>setModal(null)}
        onRoleChange={e=>setInviteRole(e.target.value)} onReplace={()=>share(true)} onCopy={async () => {
              try {
                await navigator.clipboard.writeText(invite);
                setNotice("Invitation copied.");
              } catch {
                setNotice("Select and copy the invitation link above.");
              }
            }}/>}
      {accountDialog}
      {modal === "tracks" && <SourceCatalogDialog workspaceId={work.id} genome={state.genome} enabledTracks={work.state.tracks} onClose={()=>setModal(null)} onAdd={payload=>{
            if(workRef.current?.id!==work.id || browsingState(workRef.current.state).genome!==state.genome)return Promise.reject(new Error('The workspace or assembly changed. Reopen the source catalog for the intended context.'));
            return action('track',payload);
          }}/>}
      {modal === "restore-preview" && restorePreview && <VersionRestoreDialog preview={restorePreview} current={restorePreviewCurrent()} readOnly={readOnlyProject} onClose={()=>setModal(null)} onConfirm={confirmVersionRestore}/>}
      {modal === "import" && <WorkspaceImportDialog state={state} referenceState={work.state} chromosomes={chromosomes} workspaceId={work.id} revision={work.revision} pending={documentCreationPending} onInputIntent={documentInputIntent} onImport={importData} onError={fail} onClose={()=>setModal(null)}/>}
      {runSnapshotInspection?.workspaceId===work.id&&<RunSnapshotInspection key={`${runSnapshotInspection.inspection.identity.runId}:${runSnapshotInspection.inspection.target.start0}:${runSnapshotInspection.inspection.target.end0}`} inspection={runSnapshotInspection.inspection} onClose={()=>setRunSnapshotInspection(null)}/>}
      {modal === "annotations" && <AnnotationManagerDialog onClose={() => setModal(null)} workspaceId={work.id} userId={user.id} isLive={historyIndex===null} state={state} range={range} chromosomes={chromosomes} readOnly={historyIndex!==null||readOnlyProject} onAction={action} onEditNote={id=>{setNoteEditor(id);setModal(null);}} onError={error => fail(error.message || error)} onFocus={(a,{zoom=false}={}) => {
        const reference=a.anchor?.domain==='reference',start=reference?a.anchor.start:state.start+a.start,end=reference?a.anchor.end:state.start+a.end;
        setSelected({...markAnnotationInspection(a,work.id),start,end,kind:"Annotation"});setPropertiesOpen(true);
        if(!reference){const target=resolveAnnotationInspection(markAnnotationInspection(a,work.id),{workspaceId:work.id,documentState:inspectionDocument});if(target?.status==='active'&&(target.boundary||target.fragments.length===1))setRange(target.boundary?{start:target.start,end:target.end}:target.fragments[0]);}
        if(zoom){
          if(reference&&(a.anchor.assembly!==state.genome||a.anchor.contig!==state.chrom)){
            if(a.anchor.assembly!==state.genome)fail("Switch to the annotation's assembly before focusing it.");
            else navigate({chrom:a.anchor.contig,start,end});
          }else updateView({center:(start+end)/2,span:Math.max(36,(end-start)*1.3),sceneLevel:end-start>=5e6?"chromosome":"sequence"});
        }
        setModal(null);
      }}/>}
      {modal === 'layout-arrangement' && <LayoutArrangementDialog layout={layout} presentation={presentation} onChange={setPresentation} onClose={()=>setModal(null)}/>}
      {modal === "features" && <FeatureListDialog data={trackData} view={shownView} onSelect={feature => { selectFeature(feature); setModal(null); }} onClose={()=>setModal(null)}/>}
      {modal === "conflicts" && <RecoveryConflictDialog store={actionStatus} identity={statusIdentity.current} readLocalEntries={()=>recoveryJournal.list({workspaceId:work.id,userId:user.id})}
        conflicts={work.conflicts||[]} range={range} readOnly={readOnlyProject||historyIndex!==null} onClose={()=>setModal(null)}
        onExportAll={()=>download("biolens-pending-operations.json",JSON.stringify(recoveryJournal.list({workspaceId:work.id,userId:user.id}),null,2))}
        onExportEntry={entry=>download("biolens-unapplied-proposal.json",JSON.stringify(entry,null,2))}
        onArchive={entry=>{try{recoveryJournal.archive(entry.request);setRecoveryCount(recoveryJournal.list({workspaceId:work.id,userId:user.id}).length,{workspaceId:work.id,userId:user.id});window.dispatchEvent(new Event("online"));}catch(error){fail(error.message);}}}
        onResolve={resolvePreservedConflict}/>}
    </div></WindowArrangementContext.Provider>
  ));
}
