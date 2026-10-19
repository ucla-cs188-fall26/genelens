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
import {ActionStatusText,RecoveryInventory} from './ActionStatus.js';
import ReferenceSequencePicker from './ReferenceSequencePicker.jsx';
import GraphicsRecoveryNotice from './GraphicsRecoveryNotice.jsx';
import {historyPosition} from '../shared/history-position.js';
import {
  Dna,
  BrainCircuit,
  LineChart,
  Search,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Minus,
  Layers,
  MousePointer2,
  GitBranch,
  History,
  Users,
  FlaskConical,
  ArrowUpRight,
  Download,
  Share2,
  Settings2,
  RotateCcw,
  Play,
  Pause,
  Square,
  Check,
  X,
  Eye,
  EyeOff,
  BookOpen,
  Menu,
  Loader2,
  Wifi,
  WifiOff,
  FilePlus,
  LogIn,
  Save,
  Scissors,
  Tag,
  Maximize2,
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
import SequenceTracks, { TRACK_COLORS } from "./SequenceTracks.jsx";
import InlineSequenceEditor from "./InlineSequenceEditor.jsx";
import {useWorkspaceField,useToolDraftStatus} from './use-workspace-field.js';
import { StudioMenu, StudioToolShelf, StudioContextMenu } from "./StudioChrome.jsx";
import LayoutArrangement from './LayoutArrangement.jsx';
import AdaptiveTutorial from './AdaptiveTutorial.jsx';
import './tutorial.css';
import {keyboardControlOwnsEvent,keyboardTextOwnsEvent} from '../shared/keyboard-ownership.js';
import {preparedAnnotationScope,preparedAnnotationLabel} from '../shared/prepared-annotation.js';
import WindowResize, {WindowArrangementContext} from './PersistedWindowResize.jsx';
import NumericSketchTools from './NumericSketchTools.jsx';
import AnnotationOverlay from "./AnnotationOverlay.jsx";
import SceneTooltip from "./SceneTooltip.jsx";
import GenomeContext from "./GenomeContext.jsx";
import { ExactTools, AnnotationManager, ImportPreview, FeatureList, AnchoredNoteEditor } from "./WorkspaceTools.jsx";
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
import {createRecoveryRetryController,retryableRecoveryError} from '../shared/recovery-retry-controller.js';
import { useLayoutPreferences } from './use-layout-preferences.js';
import { readLocal, splitPresentation } from '../shared/layout-preferences.js';
import './v4.css';
import { browsingState } from '../shared/browsing.js';
import TrackCatalog from './TrackCatalog.jsx';
import { useEvidenceTracks } from './useEvidenceTracks.js';
import {useSequenceGC} from './use-sequence-gc.js';
import { useWorkspaceJobLifecycle } from './use-workspace-jobs.js';
import AutomaticAnalysis from './AutomaticAnalysis.jsx';
import EvidenceStatus from './EvidenceStatus.jsx';
import { analysisCurrency } from '../shared/analysis-run.js';
import { locationPreview } from '../shared/location-preview.js';
import { proposalApplicability } from '../shared/analysis-binding.js';
import { resumePresentationPolicy, recoverResumeTarget } from '../shared/session-resume.js';
import {retainExactSelectionState,localSelectionZoomAnchor} from '../shared/selection-state.js';
import {boundGenomicPinchView} from '../shared/genomic-pinch.js';
import {searchSuggestionSource} from '../shared/search-suggestion-source.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {useLensAnchor} from './use-lens-anchor.js';
import AnchoredSequenceLens from './AnchoredSequenceLens.jsx';
import { withJoinedWorkspace } from '../shared/workspace-entry.js';
const GenomeScene = lazy(() => import("./GenomeScene.jsx")),
  OptimizationPanel = lazy(() => import("./OptimizationPanel.jsx")),
  TrainingPanel = lazy(() => import("./TrainingPanel.jsx")),
  ResearchPanel = lazy(() => import("./ResearchPanel.jsx")),
  AlphaFoldPanel = lazy(() => import("./AlphaFoldPanel.jsx"));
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
function Modal({ title, onClose, children }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="panel-header">
          <h2>{title}</h2>
          <button aria-label="Close dialog" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {children}
        <WindowResize label={title} minWidth={280} horizontalAnchor="center" verticalAnchor="center"/>
      </section>
    </div>
  );
}
class SceneBoundary extends React.Component {
  constructor(p) {
    super(p);
    this.state = { error: false };
  }
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidCatch() { this.props.onFailure?.(); }
  render() {
    return this.state.error ? (
      <div className="scene-fallback">
        3D rendering failed. The 2D sequence browser remains available.
        <GraphicsRecoveryNotice onKeep={this.props.onKeep}/>
        <button onClick={()=>{this.setState({error:false});this.props.onRetry?.();}}>Retry 3D renderer</button>
      </div>
    ) : (
      this.props.children
    );
  }
}
export default function App() {
  const phaseRender=beginPhaseRender(globalThis.window,'App');
  useCommitDiagnostic('App');
  const systemReducedMotion = useReducedMotion();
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
    [modal, setModal] = useState(null),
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
    [interactionMode, setInteractionMode] = useState("orbit"),
    [advancedEditing, setAdvancedEditing] = useState(false),
    [contextMenu, setContextMenu] = useState(null),
    [chromosomeOverview, setChromosomeOverview] = useState(null),
    [loadingOverview, setLoadingOverview] = useState(false),
    [lensOpen, setLensOpen] = useState(false),
    [focusToken, setFocusToken] = useState(0),
    [pinPreview, setPinPreview] = useState(null),
    [numericPinBoundary, setNumericPinBoundary] = useState(null),
    [noteEditor, setNoteEditor] = useState(null),
    [graphicsLost, setGraphicsLost] = useState(false),
    [bookmarkName, setBookmarkName] = useState(""),
    [restorePreview, setRestorePreview] = useState(null),
    [sketchShape, setSketchShape] = useState("pen"),
    [hintOpen, setHintOpen] = useState(() => !localStorage.getItem("biolens:hints-dismissed"));
  const [selectionIntent]=useState(()=>{
    const intent=createSelectionIntent();
    return {...intent,setRange:intent.wrap(rawSetRange),setSelected:intent.wrap(rawSetSelected),setEditSequence:intent.wrap(rawSetEditSequence)};
  });
  const {setRange,setSelected,setEditSequence}=selectionIntent;
  const statusIdentity=useRef(null);
  const automaticPublicationContext=useRef(null);
  // Ready result rendering is interruptible; source invalidation stays urgent.
  // Matched priority comparisons improved frame budgets, not typing latency.
  const [automaticPublisher]=useState(()=>createAutomaticPublisher({setPresentation:setAutomaticResult,transition:startTransition,readContext:()=>automaticPublicationContext.current}));
  useLayoutEffect(()=>{if(globalThis.window?.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled===true)recordPhasePublication(globalThis.window,{stage:'commit',publisher:automaticPublisher,result:automaticResult});},[automaticPublisher,automaticResult]);
  statusIdentity.current={workspaceId:work?.id,userId:user?.id};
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
  const dockOpen = !!presentation.dockOpen || graphicsLost || keepDraftDock;
  const propertiesOpen = !!presentation.propertiesOpen;
  const menuOpen = !!presentation.menuOpen;
  const setMenuOpen = value => setPresentation(old => ({menuOpen:typeof value==='function'?value(old.menuOpen):value}));
  const setDockOpen = value => {setKeepDraftDock(false);setPresentation(old => ({dockOpen: typeof value === 'function' ? value(old.dockOpen) : value}));};
  const setPropertiesOpen = value => setPresentation(old => ({propertiesOpen: typeof value === 'function' ? value(old.propertiesOpen) : value}));
  function activeDockDraft(){return document.activeElement?.matches('textarea,input[type="text"],input:not([type])')&&document.activeElement.closest('.inline-sequence-editor');}
  function requestLayout(name){if(activeDockDraft()||dockOpen&&localDraft&&work&&localDraft.owner===work.id&&localDraft.sequence!==work.state.sequence)setKeepDraftDock(true);changeLayout(name);}
  function openTutorial(){setTutorialCollapsed(false);setTutorialOpen(true);requestAnimationFrame(()=>document.querySelector('.tutorial-window > header button')?.focus());}
  function applyTutorialSetup(setup){
    return runLocalPresentation(()=>{
      const targetLayout=setup.layout||layout;
      if(activeDockDraft()||dockOpen&&localDraft?.owner===work?.id&&localDraft.sequence!==work?.state.sequence)setKeepDraftDock(true);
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
    navigationPreviewRef = useRef(null);
  workRef.current = work;
  const state = useMemo(
    () =>
      work
        ? historyIndex === null
          ? browsingState(navigationPreview?.workspaceId === work.id ? navigationPreview.state : {...work.state,browseLocation:localBrowse?.workspaceId===work.id?localBrowse.location:work.state.browseLocation})
          : replay(work.initial, work.events, historyIndex)
        : initialState(),
    [work, historyIndex, navigationPreview, localBrowse],
  );
  const sequenceGCContent=useSequenceGC(state.sequence,{owner:work?.id,genome:state.genome,chrom:state.chrom,start:state.start,sourceVersion:declaredSourceVersion(state),reference:state.reference,historyIndex,domain:state.browsingReference?'reference':'project',revision:state.sequenceRevision});
  const shownView = {...(historyIndex === null ? view : replayView || state.view),...presentation};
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
  const readOnlyProject = !!navigationPreview || viewerProject;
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
  useEffect(() => {
    if (!work?.id || !user?.id) {setRecoveryCount(0,statusIdentity.current);return;}
    const identity = { workspaceId: work.id, userId: user.id };
    let cancelled = false;
    const canRun=()=>!cancelled&&historyIndex===null&&!readOnlyProject&&navigator.onLine&&!isSyncPaused(identity)&&workRef.current?.id===identity.workspaceId&&statusIdentity.current?.userId===identity.userId;
    const recover = async () => {
      try {
        setRecoveryCount(recoveryJournal.list(identity).length,identity);
        if (!canRun()) return {status:'paused'};
        const replayOptions={ ...identity, shouldContinue:canRun, send: async request => {
          const response = await api(`/workspaces/${request.workspaceId}/events`, { id: request.id, revision: request.revision, type: request.type, payload: request.payload });
          // Pausing cancels future dispatch, not an already-sent acknowledgment.
          if (workRef.current?.id === request.workspaceId && statusIdentity.current?.userId === identity.userId && response.workspace?.revision >= workRef.current.revision) accept(response.workspace);
          return response;
        }};
        let result=await recoveryJournal.replay(replayOptions);
        // A previous effect may have stopped the shared in-flight drain. Its
        // successful acknowledgments stand; a new live owner can drain the rest.
        if(result.status==='paused'&&canRun())result=await recoveryJournal.replay(replayOptions);
        if (!cancelled) {
          setRecoveryCount(recoveryJournal.list(identity).length,identity);
          if (result.status === "conflict") {
            // A 409 records an authoritative conflict but carries no successful
            // edit acknowledgment. Refresh that workspace's review inventory.
            const refreshed=await api(`/workspaces/${identity.workspaceId}`);
            if(!cancelled&&workRef.current?.id===identity.workspaceId&&refreshed.revision>=workRef.current.revision)accept(refreshed);
            if(!cancelled&&workRef.current?.id===identity.workspaceId)setNotice("Recovered operations need conflict review. The original proposals remain saved locally.");
          }
        }
        return result;
      } catch(error) { if (!cancelled) fail(error.message);return {status:'pending',retryable:false,error:error.message}; }
    };
    const controller=createRecoveryRetryController({run:recover,canRun,onState:state=>{if(!cancelled)setRecoveryRetryStatus({...identity,...state});}});
    recoveryRetry.current={...identity,controller};
    setRecoveryRetryStatus({...identity,...controller.state()});
    const activate=()=>{controller.stop();const checkpoint=controller.state();recover().then(result=>{if(!cancelled&&controller.state()===checkpoint)controller.start(result);});};
    const suspend=()=>controller.stop();
    activate();window.addEventListener('online',activate);window.addEventListener('offline',suspend);
    return()=>{cancelled=true;controller.dispose();if(recoveryRetry.current?.controller===controller)recoveryRetry.current=null;window.removeEventListener('online',activate);window.removeEventListener('offline',suspend);};
  // Collaboration socket churn is not a network reconnection and must not
  // replenish the bounded HTTP-save retry budget. Window online/offline events
  // above handle actual connectivity transitions independently.
  }, [work?.id, user?.id, syncPause.paused, historyIndex===null, readOnlyProject]);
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
  async function refreshList() {
    try {
      setWorkspaces(await api("/workspaces"));
    } catch (e) {
      fail(e.message);
    }
  }
  async function recordAnalysis(type,payload,originId=work.id) {
    if(historyIndex!==null)throw new Error('Replay cannot submit or record scientific computation.');
    if(originId===workRef.current?.id)return action(type,payload);
    const original=await api(`/workspaces/${originId}`);
    if(user&&original.owner!==user.id&&original.roles?.[user.id]==='viewer')throw new Error('This project is read-only. The completed result remains available for inspection.');
    return api(`/workspaces/${originId}/events`,{id:crypto.randomUUID(),revision:original.revision,type,payload});
  }
  function action(type, payload, allowHistorical = false, navigationGeneration = null, operationId = null) {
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
          if (workRef.current?.id === workspaceId) {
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
                } else accept(await api(`/workspaces/${workspaceId}`));
              }
            }
          }
          return r.event;
        } catch (e) {
          if (recoveryRequest) {
            if (e.status === 409) recoveryJournal.update(recoveryRequest, { status: "conflict", error: e.message, ...(e.conflict ? { conflict: e.conflict } : {}) });
            else if (e.status && e.status < 500 && !retryableRecoveryError(e)) recoveryJournal.update(recoveryRequest,{status:'rejected',error:e.message});
          }
          if (e.workspace && workRef.current?.id === workspaceId) accept(e.workspace);
          if (e.conflict) setModal("conflicts");
          const retryOwner=recoveryRetry.current;
          if(dispatched&&recoveryRequest&&retryOwner?.workspaceId===workspaceId&&retryOwner.userId===user?.id)retryOwner.controller.notifyFailure(e);
          fail(e.message);
          throw e;
        }
      }).finally(() => {releaseSubmittedAction();if(type==='edit')recordDiagnosticTrigger(globalThis.window,'action-pending-decrement');setPendingActions(count => Math.max(0, count - 1));});
    queue.current = promise;
    return promise;
  }
  function previewNavigation(generation, payload, type='load') {
    if(type==='browse'&&!state.browsingReference)workingTargets.current.set(workRef.current.id,{selected,range});
    const preview = { generation, workspaceId: workRef.current.id,
      state: applyAction(workRef.current.state, { type, payload }) };
    navigationPreviewRef.current = preview;
    setNavigationPreview(preview);
    viewRef.current = preview.state.view;
    setView(preview.state.view);
    setStream(null);
    setSelected(null);
    setHover(null);
    setLensOpen(false);
    if(type!=='browse')setRange({ start: 0, end: 0 });
  }
  function finishNavigation(generation, failed = false, localState=null) {
    if (generation !== loadGeneration.current) return;
    navigationPreviewRef.current = null;
    setNavigationPreview(null);
    if (failed) viewDirty.current = false;
    const destination=localState||workRef.current.state;
    if(!failed)setLocalBrowse({workspaceId:workRef.current.id,location:destination.browseLocation||null});
    const priorTarget=workingTargets.current.get(workRef.current.id);
    if(priorTarget&&!browsingState(destination).browsingReference){setRange(priorTarget.range);setSelected(priorTarget.selected);}
    if (failed || !viewDirty.current) {
      viewRef.current = destination.view;
      setView(destination.view);
    } else action("view", viewRef.current).catch(() => {});
    setBusy("");
  }
  async function loadRegion(genome, chrom, start, end, span = end - start) {
    // Opening an editable reference is deliberate, but must not replace another construct.
    if(workRef.current?.state.sequence.length){
      const created=await api('/workspaces',{name:`${chrom}:${Math.round(start)+1}–${Math.round(end)} working construct`});
      accept(created);await refreshList();
    }
    clearTimeout(viewTimer.current);
    gestureSamples.current = [];
    viewDirty.current = false;
    const generation = ++loadGeneration.current;
    const destinationView = { center: (start + end) / 2, span, sceneLevel: span >= 5e6 ? "chromosome" : "sequence", camera: null };
    previewNavigation(generation, { genome, chrom, start: Math.max(0, Math.round(start)), sequence: "", tracks: [], source: "UCSC", view: destinationView });
    setBusy("Streaming UCSC region");
    try {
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
      if (generation !== loadGeneration.current) return;
      await action("load", { ...r, view: destinationView }, false, generation);
      if (generation !== loadGeneration.current) return;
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
            if (generation !== loadGeneration.current || current?.id !== workspaceId || current.state.genome !== genome || current.state.chrom !== chrom || current.state.start !== r.start || current.state.sequence !== loadedSequence) return;
            await action("track", track);
          }
          if (generation === loadGeneration.current && enriched.warnings?.length) setNotice("Some tracks unavailable: " + enriched.warnings.join(" · "));
        }).catch(e => { if (generation === loadGeneration.current) fail(e.message); });
      if (r.warnings.length)
        setNotice("Some tracks unavailable: " + r.warnings.join(" · "));
      return true;
    } catch (e) {
      finishNavigation(generation, true);
      fail(e.message);
    } finally {
      if (generation === loadGeneration.current) setBusy("");
    }
  }
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const [{ user: u }, os] = await Promise.all([
          api("/auth/me"),
          api("/organisms"),
        ]);
        if (dead) return;
        setOrganisms(os);
        const me = u || (await api("/auth/guest", {})).user;
        if (dead) return;
        setUser({...me,newSession:!u});
        let ws = await api("/workspaces"),
          w;
        const join = new URLSearchParams(location.search).get("invite");
        if (join) {
          w = await api("/join", { invite: join });
          // The pre-join list cannot contain a newly granted workspace. Use the
          // successful join response directly; a second list request must not
          // turn successful entry into an apparent failure when offline.
          ws = withJoinedWorkspace(ws,w);
          history.replaceState(null, "", location.pathname);
        } else if (ws.length) {
          const last = readLocal(`biolens:resume:${me.id}`);
          w = await api("/workspaces/" + (ws.some(item=>item.id===last?.workspaceId) ? last.workspaceId : ws[0].id));
        }
        else w = await api("/workspaces", { name: "HBB · Human reference demonstration" });
        if (dead) return;
        accept(w);
        setWorkspaces(ws);
        if (!w.state.sequence && !w.events.length) {
          await action("load", { demonstration: true });
          const demo = workRef.current.state;
          const demoGene = demo.tracks.find(track => track.kind === "genes")?.features[0];
          const firstExon = demoGene && geneExons(demoGene)[0];
          await action("view", { center: firstExon ? firstExon.start + Math.min(36, (firstExon.end - firstExon.start) / 2) : demo.start + demo.sequence.length / 2, span: 72, sceneLevel: "sequence" });
          await refreshList();
        }
        setBusy("");
      } catch (e) {
        fail(e.message);
        setBusy("");
      }
    })();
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
  function frameGene() {
    const candidates = (trackData.tracks || []).filter(track => track.kind === "genes").flatMap(track => track.features || []);
    const chosen = selected?.kind?.toLowerCase().includes("gene") ? selected : candidates.find(gene => gene.start <= shownView.center && gene.end >= shownView.center) ||
      candidates.slice().sort((a, b) => Math.abs((a.start + a.end) / 2 - shownView.center) - Math.abs((b.start + b.end) / 2 - shownView.center))[0];
    if (!chosen) { setNotice("No annotated gene is loaded here. Search for a gene or open a gene annotation track first."); return; }
    updateView({ center: (chosen.start + chosen.end) / 2, span: Math.max(72, (chosen.end - chosen.start) * 1.2), sceneLevel: "sequence", geneView: true, camera: null });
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
  function openLens() {
    setLensOpen(true); setFocusToken(value => value + 1);
    if (shownView.span > 180) updateView({ center: state.start + (range.start + range.end) / 2, span: 36, sceneLevel: "sequence", geneView: false, camera: null });
  }
  async function undo(redo = false) {
    try {
      await queue.current.catch(() => {});
      const result = await api(`/workspaces/${work.id}/undo`, { redo });
      accept(result.workspace); setNotice(redo ? "Your change was redone." : "Your change was undone.");
    } catch (error) { if (error.workspace) accept(error.workspace); fail(error.message); }
  }
  function previewRestore() {
    if (historyIndex === null || readOnlyProject) return;
    setPlaying(false);
    setRestorePreview({ revision: historyIndex, parentRevision: workRef.current.revision, target: state });
    setModal("restore-preview");
  }
  function namedVersions() {
    return <div className="named-versions" aria-label="Named versions">
      <input aria-label="Version bookmark name" placeholder="Name this version" maxLength={120} value={bookmarkName} onChange={event => setBookmarkName(event.target.value)}/>
      <button disabled={readOnlyProject || !bookmarkName.trim()} onClick={async () => {
        try { await action("bookmark", { label: bookmarkName.trim(), revision: historyIndex ?? work.revision }, true); setBookmarkName(""); setNotice("Named version saved."); } catch {}
      }}>Save named version</button>
      {(work.state.versionBookmarks || []).map(bookmark => <button key={bookmark.id} onClick={() => { setPlaying(false); setHistoryIndex(bookmark.revision); }}>{bookmark.label} · r{bookmark.revision}</button>)}
    </div>;
  }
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
    await editDNA({start:difference.start,end:difference.end,sequence:difference.inserted},{expectedSequence:proposal.original});
    setNotice('Reviewed sequence proposal applied as one undoable edit.');
  }
  async function openSequenceProposal(sequence,name,manifest) {
    if(historyIndex!==null)throw new Error('Return to live before creating a construct.');
    const originWorkspace=workRef.current?.id;
    applyAction(initialState(),{id:'validate-proposal',type:'load',payload:{genome:'custom',chrom:'candidate',start:0,sequence}});
    const created=await api('/workspaces',{name});
    const loaded=await api(`/workspaces/${created.id}/events`,{id:crypto.randomUUID(),revision:created.revision,type:'load',payload:{genome:'custom',chrom:'candidate',start:0,sequence,source:`Sequence proposal from run ${manifest?.id||'unknown'}`}});
    const prepared=loaded.workspace||await api(`/workspaces/${created.id}`);
    const recorded=await api(`/workspaces/${created.id}/events`,{id:crypto.randomUUID(),revision:prepared.revision,type:'analysis',payload:{kind:'sequence-proposal',input:{originWorkspace:manifest?.workspaceId,runId:manifest?.id},result:{sequence},manifest}});
    if(workRef.current?.id!==originWorkspace){await refreshList();setNotice(`Candidate saved as ${name}; your current workspace was not changed.`);return;}
    accept(recorded.workspace||await api(`/workspaces/${created.id}`));
    setLocalBrowse({workspaceId:created.id,location:null});setActiveAnalysis(null);activatePanel('explore');
    await refreshList();setNotice('Candidate opened in a separate construct; the original DNA is unchanged.');
  }
  async function placePin({ offset, strand = activeStrand, label, color: pinColor, presentation, openEditor = true }) {
    if (historyIndex !== null) return;
    const event = await action("annotation", { kind: interactionMode === "text" ? "text" : "pin", anchor: { kind: "boundary", boundary: offset }, start: offset, end: offset, boundary: offset, strand,
      label: preparedAnnotationLabel(label,preparedNote,offset), color: pinColor || color, presentation });
    // Numeric placements already have an editable note field. A late save must
    // not open an autofocus editor and steal the user's next boundary entry.
    if (openEditor) setNoteEditor(event.id);
    setRange({ start: offset, end: offset }); setNotice(`Pin saved at boundary ${offset}.`);
  }
  function chooseTool(mode) {
    setNumericPinBoundary(null);
    setInteractionMode(mode); setContextMenu(null);
  }
  async function importData({ format, text, name, preview, context }) {
    if (format === "project") { await verifyProjectArchive(preview.project); const result = await api("/workspaces/import", preview.project); accept(result); }
    else if (format === "fasta") {
      for (const item of preview.sequences) {
        const result = await api("/workspaces", { name: item.id || name }); accept(result);
        await action("load", { genome: "custom", chrom: item.id, start: 0, sequence: item.sequence, source: "FASTA import", tracks: [] });
      }
    } else {
      if(user&&workRef.current?.owner!==user.id&&workRef.current?.roles?.[user.id]==='viewer')throw new Error('This project is read-only. Import intervals into your own copy.');
      if(!context||context.workspaceId!==workRef.current?.id||context.revision!==workRef.current.revision)throw new Error('Workspace changed. Preview this import again.');
      const result = await api(`/workspaces/${context.workspaceId}/import-tracks`, { format, text, name, revision:context.revision, context });
      if(workRef.current?.id===context.workspaceId)accept(result.workspace);
      else {await refreshList();return;}
    }
    await refreshList(); if(context&&format!=='project'&&format!=='fasta'&&workRef.current?.id!==context.workspaceId)return; setModal(null); setNotice("Import saved with its coordinate convention and source.");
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
        // Returning from reference browsing is presentation only. Supersede
        // queued browse/view destinations without loading or editing DNA.
        ++loadGeneration.current;clearTimeout(viewTimer.current);gestureSamples.current=[];
        navigationPreviewRef.current=null;setNavigationPreview(null);
        setLocalBrowse({workspaceId:work.id,location:null});
        const priorTarget=workingTargets.current.get(work.id);if(priorTarget){setRange(priorTarget.range);setSelected(priorTarget.selected);}
        const next={...work.state.view,...plan.view,panel:'explore'};viewRef.current=next;viewDirty.current=true;setView(next);
        action('view',next).catch(error=>fail(error.message));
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
  async function navigate(m) {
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
        view: { center: (m.start + m.end) / 2, span: Math.max(72,m.end - m.start), sceneLevel: m.end - m.start >= 5e6 ? "chromosome" : "sequence", camera: null } };
      previewNavigation(generation, payload,'browse');
      try {
        await action("browse", payload, false, generation);
        if (generation !== loadGeneration.current) return;
        const current=workRef.current,viewer=!!user&&current.owner!==user.id&&current.roles?.[user.id]==='viewer';
        destinationState=viewer?applyAction(current.state,{type:'browse',payload}):current.state;
        finishNavigation(generation,false,viewer?destinationState:null);
      } catch (error) {
        finishNavigation(generation, true);
        throw error;
      }
    }
    const current=workRef.current;
    if(browsingState(destinationState||current.state).browsingReference||!workingTargets.current.has(current.id))setSelected({ ...m, kind: "Search result" });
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
    try {
      if(newSequencePreview.error)throw new Error(newSequencePreview.error);
      for(const record of newSequencePreview.records){
        const w = await api("/workspaces", { name: newSequencePreview.fasta?record.id:newName });
        accept(w);
        await action("load", {sequence:record.sequence,genome:'custom',chrom:record.id,start:0,source:newSequencePreview.fasta?'FASTA import':'Custom sequence'});
        await action("view", {center:Math.max(36,record.sequence.length/2),span:Math.max(12,Math.min(72,record.sequence.length))});
      }
      setModal(null);
      await refreshList();
    } catch (e) {
      fail(e.message);
    }
  }
  async function signIn(e) {
    e.preventDefault();
    try {
      const r = await api("/auth/" + authMode, auth);
      setUser(r.user);
      setModal(null);
      setAuth({ name: "", email: "", password: "" });
      const ws = await api("/workspaces");
      setWorkspaces(ws);
      if (authMode === "login") {
        if (ws.length) accept(await api("/workspaces/" + ws[0].id));
        else accept(await api("/workspaces", { name: "My genome workspace" }));
      }
      setNotice(
        "Account saved. Your workspaces are available when you sign in.",
      );
    } catch (e) {
      fail(e.message);
    }
  }
  async function share() {
    try {
      if(workRef.current?.owner!==user?.id)throw new Error('Only the project owner can change invitations.');
      const r = await api("/workspaces/" + work.id + "/invite", { role: inviteRole });
      setInvite(location.origin + "/?invite=" + r.invite);
      setModal("share");
    } catch (e) {
      fail(e.message);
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
  function frameOpenedDNA() {
    const working=workRef.current.state;
    setLocalBrowse({workspaceId:work.id,location:null});
    updateView({ center: working.start + working.sequence.length / 2, span: 72,
      rotation: 0, sceneLevel: "sequence", geneView: false, camera: null });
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
  }, [toolOpen, historyIndex, work?.id, readOnlyProject, state.start, state.sequence.length, range.start, range.end,runSnapshotInspection]);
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
  if (!work)
    return endPhaseRender(phaseRender,(
      <div className="boot">
        <Dna size={42} />
        <h1>BioLens</h1>
        <p>{busy || error || "Opening genome workspace…"}</p>
        {error && (
          <button onClick={() => location.reload()}>Retry connection</button>
        )}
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
        <div className="studio-menubar">
          <StudioMenu label="File">
            <button onClick={() => { setNewSequence(""); setModal("new"); }}><FilePlus size={14} />New DNA workspace</button>
            <button onClick={() => setMenuOpen(true)}><Layers size={14} />Open workspace controls</button>
            <button onClick={() => setModal("import")}><FilePlus size={14} />Import sequence, tracks or project</button>
            <button onClick={async () => { try { accept(await api(`/workspaces/${work.id}/copy`, {})); await refreshList(); } catch(error) { fail(error.message); } }}>Create my copy</button>
            <button onClick={exportWorkspaceArchive}><Download size={14} />Export workspace</button>
            <button title={historyIndex === null ? 'Export the saved working construct; excludes reference browsing and unsaved editor drafts.' : 'Export the working construct at the selected historical snapshot.'} onClick={() => download("sequence.fasta", projectFastaExport(work, historyIndex))}><Dna size={14} />Export DNA FASTA</button>
            <button title="Export saved project and reference interval annotations at the current document or selected historical snapshot, independent of reference browsing." onClick={() => { try { download("annotations.bed", exportAnnotationBed(projectExportState(work,historyIndex),work.id)); } catch(error) { fail(error.message); } }}><Download size={14} />Export interval annotations (mapped BED)</button>
            <button title="Saved working construct or selected historical snapshot: one complex allele for a verified linear reference window; no inferred genotype. Unmapped/rearranged or ambiguous DNA is rejected." onClick={()=>{try{download('working-copy-difference.vcf',exportVariantVcf(projectExportState(work,historyIndex)),'text/plain');}catch(error){fail(error.message);}}}>Export compatible difference (VCF)</button>
          </StudioMenu>
          <StudioMenu label="Edit">
            <button onClick={openLens}><Scissors size={14} />Edit DNA directly</button>
            <button onClick={() => undo(false)}>Undo my last change <kbd>Ctrl Z</kbd></button>
            <button onClick={() => undo(true)}>Redo my change <kbd>Ctrl Shift Z</kbd></button>
            <button onClick={() => setModal("conflicts")}>Review edit conflicts ({(work.conflicts || []).filter(c => c.status === "open").length})</button>
            <button onClick={() => { activatePanel("edit"); setAdvancedEditing(true); }}><Settings2 size={14} />Advanced range editor</button>
            <button onClick={() => activatePanel("history")}><History size={14} />History & replay</button>
          </StudioMenu>
          <StudioMenu label="View">
            {peers.filter(peer=>peer.user.id!==user.id).map(peer=><button key={peer.connectionId||peer.user.id} data-follow-command onClick={()=>setFollowing(peer.user.id)}>Follow {peer.user.name}</button>)}
            <button onClick={() => requestLayout('studio')}>Studio layout</button>
            <button onClick={() => requestLayout('immersive')}>Immersive layout</button>
            <button onClick={() => setModal('commands')}>Command palette <kbd>Ctrl K</kbd></button>
            <button onClick={()=>setModal('layout-arrangement')}>Arrange this layout</button>
            <button onClick={frameOpenedDNA}><Maximize2 size={14} />Frame opened DNA</button>
            <button onClick={resetHeadOn}><RotateCcw size={14} />Reset to head-on view</button>
            <button onClick={() => setPropertiesOpen(open => !open)}><Settings2 size={14} />Properties panel <kbd>N</kbd></button>
            <button onClick={() => setDockOpen(open => !open)}><Scissors size={14} />Sequence dock</button>
            <button onClick={() => setMenuOpen(open => !open)}><Layers size={14} />Scene collection</button>
            <button onClick={() => updateView({ strand: activeStrand === "+" ? "-" : "+" })}>Reverse-complement display · {activeStrand}</button>
            <button onClick={() => updateView({ theme: shownView.theme === "light" ? "dark" : "light" })}>{shownView.theme === "light" ? "Dark" : "Light"} theme</button>
            <button onClick={() => updateView({ reducedMotion: !shownView.reducedMotion })}>{shownView.reducedMotion ? "Allow" : "Reduce"} motion</button>
            <button onClick={() => { setDockOpen(true); updateView({ layout: "conventional", dockOpen: true }); }}>Conventional preset</button>
            <button onClick={() => { setDockOpen(false); updateView({ layout: "immersive", dockOpen: false, dockHeight: 28 }); }}>Reset immersive layout</button>
            <button onClick={() => setModal("features")}>Accessible feature list</button>
          </StudioMenu>
          <StudioMenu label="Tools">
            <button onClick={()=>setAutomationOpen(value=>!value)}>Automatic local context</button>
            {nav.filter(([id]) => ["analysis", "training", "alphafold", "research"].includes(id)).map(([id, Icon, label]) =>
              <button key={id} onClick={() => activatePanel(id)}><Icon size={14} />{label}</button>)}
          </StudioMenu>
          <StudioMenu label="Annotate">
            <button disabled={!!busy} onClick={() => setInteractionMode("select")}><MousePointer2 size={14} />Base-snapped range</button>
            <button disabled={!!busy} onClick={() => chooseTool("pin")}>Pin between bases</button>
            <button disabled={!!busy} onClick={() => chooseTool("highlight")}>Highlight interval</button>
            <button disabled={!!busy} onClick={() => chooseTool("text")}>Anchored text</button>
            <button disabled={!!busy} onClick={() => chooseTool("draw")}><Tag size={14} />Locus sketch</button>
            <button disabled={!!busy} onClick={() => chooseTool("view-sketch")}>View sketch (camera attached)</button>
            <button onClick={() => setModal("annotations")}>Search and manage annotations</button>
          </StudioMenu>
          <StudioMenu label="Help"><button onClick={openTutorial}>Personalized tutorial</button><button onClick={() => setHintOpen(true)}>Navigation and editing hints</button></StudioMenu>
        </div>
        <div className="layout-switch" role="group" aria-label="Workspace layout">
          {['studio','immersive'].map(name=><button key={name} aria-pressed={layout===name} onMouseDown={e=>e.preventDefault()} onClick={()=>requestLayout(name)}>{name==='studio'?'Studio':'Immersive'}</button>)}
        </div>
        {pendingLayout && <span className="layout-pending" role="status">Finish the active gesture or composition to switch to {pendingLayout}.</span>}
        {layoutError && <span role="alert">{layoutError}</span>}
        <form className="search-form" onSubmit={searchGenome}>
          <Search size={17} />
          <input
            aria-label="Search genome"
            role="combobox" aria-expanded={matches.length>0} aria-controls="genome-suggestions" aria-autocomplete="list"
            aria-activedescendant={suggestionIndex>=0?`genome-suggestion-${suggestionIndex}`:undefined}
            onKeyDown={event=>{
              if(searchComposition.current||event.nativeEvent.isComposing||event.nativeEvent.keyCode===229){event.stopPropagation();return;}
              if(event.key==='Escape'){event.stopPropagation();searchEpoch.current++;setMatches([]);setSearching(false);setSuggestionIndex(-1);}
              if(['ArrowDown','ArrowUp'].includes(event.key)&&matches.length){event.preventDefault();setSuggestionIndex(index=>(index+(event.key==='ArrowDown'?1:-1)+matches.length)%matches.length);}
            }}
            placeholder="Search a gene, chromosome or location…"
            value={search}
            onCompositionStart={()=>{searchComposition.current=true;setSearchComposing(true);}}
            onCompositionEnd={event=>{searchComposition.current=false;setSearchComposing(false);setSearch(event.currentTarget.value);}}
            onBlur={()=>{searchComposition.current=false;setSearchComposing(false);}}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button aria-label="Search" disabled={searching}>
            {searching ? (
              <Loader2 size={14} className="spin" />
            ) : (
              <span className="keycap">↵</span>
            )}
          </button>
          {matches.length > 0 && (
            <div className="search-results" id="genome-suggestions" role="listbox">
              {matches.map((m, i) => (
                <button type="button" key={i} id={`genome-suggestion-${i}`} role="option" aria-selected={suggestionIndex===i} onClick={() => navigate(m)}>
                  <strong>{decode(m.name)}</strong>
                  <small>
                    {m.chrom}:{(m.start + 1).toLocaleString()}–
                    {m.end.toLocaleString()}
                  </small>
                  <span>{decode(m.description)}</span>
                  <small>Source: {decode(searchSuggestionSource(m))}</small>
                </button>
              ))}
            </div>
          )}
        </form>
        <div className="header-actions">
          <div className="avatars">
            {[
              user,
              ...peers.map((p) => p.user).filter((p) => p.id !== user?.id),
            ]
              .filter((u, i, a) => a.findIndex((x) => x.id === u.id) === i)
              .slice(0, 4)
              .map((u) => (
                <span
                  key={u.id}
                  title={u.name}
                  style={{
                    background: u.color + "25",
                    color: u.color,
                    borderColor: u.color + "50",
                  }}
                >
                  {u.name[0].toUpperCase()}
                </span>
              ))}
          </div>
          <button className="share-button" onClick={share}>
            <Share2 size={14} />
            Share workspace
          </button>
          <button
            className="account-button"
            aria-label="Account"
            onClick={() => {
              setModal("auth");
              setAuthMode(user.guest ? "register" : "login");
            }}
          >
            <span style={{ background: user?.color }}>{user?.name[0]}</span>
          </button>
        </div>
      </header>
      <div className="studio-modebar">
        <span className="studio-session-label"><Dna size={13} /> Genome Studio</span>
        <nav className="studio-workspaces" aria-label="Workspace modes" onFocusCapture={event=>{
          const button=event.target.closest('button'),strip=event.currentTarget.parentElement;
          if(!button)return;
          const target=button.getBoundingClientRect(),bounds=strip.getBoundingClientRect();
          if(target.left<bounds.left)strip.scrollLeft+=target.left-bounds.left;
          else if(target.right>bounds.right)strip.scrollLeft+=target.right-bounds.right;
        }}>
          {nav.map(([id, Icon, label]) => <button key={id} aria-label={label}
            className={shownPanel === id ? "active" : ""} onClick={() => activatePanel(id)}>
            <Icon size={13} /><span>{{ explore: "Layout", edit: "Sequence", analysis: "Design", training: "Training", alphafold: "AlphaFold", research: "Research", history: "History" }[id]}</span>
          </button>)}
        </nav>
        <span className="studio-project-name">{state.name}</span>
      </div>
      <div className="app-body">
        {following&&<div className="follow-status" role="status">Following {peers.find(peer=>peer.user.id===following)?.user.name||'collaborator'} · local interaction pauses follow <button data-follow-command onClick={()=>setFollowing(null)}>Stop following</button></div>}
        <section className="automation-panel" hidden={!automationOpen} aria-label="Automatic context controls">
          <WindowResize label="automatic context" anchoredRight resetKey={layout}/>
          <header><strong>Automatic context</strong><button aria-label="Close automatic context" onClick={()=>setAutomationOpen(false)}>×</button></header>
          <AutomaticAnalysis layout={layout} enabled={historyIndex===null} presentationVisible={automationOpen} state={historyIndex===null?work.state:state} selected={selected} selectedPrimerPair={data!==automaticData?primerPairSelection:null} selectedPrimerGate={data!==automaticData?data.tracks[0][AUTOMATIC_PRESENTATION_GATE]:null} onSelectPrimerPair={setPrimerPairSelection} tracks={automaticData.tracks||[]} range={range} owner={work.id} reference={sourceData} browsingReference={browsingOutsideProject} draft={localDraft}
            onResults={automaticPublisher.publish} onSelect={feature=>{if(feature.genome===work.state.genome&&feature.chrom===work.state.chrom&&feature.domain!=='reference')setLocalBrowse({workspaceId:work.id,location:null});setSelected(feature);updateView({center:(feature.start+feature.end)/2,span:Math.max(36,feature.end-feature.start),sceneLevel:'sequence'});}}
            onAnnotate={historyIndex===null&&!readOnlyProject?hit=>action('annotation',{kind:'highlight',start:hit.start,end:hit.end,label:hit.name||hit.id,color,provenance:hit.provenance,...(hit.domain==='reference'?{anchor:{domain:'reference',kind:'interval',assembly:hit.assembly,contig:hit.contig,start:hit.start,end:hit.end}}:{})}).catch(()=>{}):undefined}/>
        </section>
        <aside className={"sidebar " + (menuOpen ? "open" : "")}>
          <WindowResize label="scene collection" resetKey={layout}/>
          <div className="workspace-picker">
            <span className="eyebrow">WORKSPACE</span>
            <select
              aria-label="Select workspace"
              value={work.id}
              onFocus={refreshList}
              onChange={async (e) => {
                setHistoryIndex(null);
                accept(await api("/workspaces/" + e.target.value));
                setStream(null);
              }}
            >
              {!workspaces.some((w) => w.id === work.id) && (
                <option value={work.id}>{work.state.name}</option>
              )}
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <div className="collection-status">
              <span className={"status-dot " + (!online ? "offline" : "")} />
              <ActionStatusText store={actionStatus} identity={statusIdentity.current} draftPending={draftPending} busy={busy} viewDirtyRef={viewDirty} online={online} syncPaused={syncPause.paused}/>
            </div>
          </div>
          <div className="panel-header"><h3><Layers size={14} /> Scene collection</h3><button aria-label="Close workspace controls" onClick={() => setMenuOpen(false)}><X size={14} /></button></div>
          <div className="sidebar-section">
            <div className="sidebar-heading">
              <span className="eyebrow">ORGANISM</span>
            </div>
            <select
              aria-label="Select organism"
              value={state.genome}
              onChange={(e) => organismChange(e.target.value)}
            >
              {state.genome === "custom" && (
                <option value="custom">Custom DNA</option>
              )}
              {organisms.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} · {o.assembly}
                </option>
              ))}
            </select>
            <small>
              {organisms.find((o) => o.id === state.genome)?.scientific ||
                "User-created sequence"}
            </small>
          </div>
          <ReferenceSequencePicker key={state.genome} assembly={state.genome}
            sequences={chromosomeAssembly===state.genome?chromosomes:[]}
            disabled={historyIndex!==null || state.genome==='custom'}
            onOpen={async sequence => {try {await navigate({chrom:sequence.name,start:0,end:sequence.size});} catch(error) {fail(error.message);}}}/>
          <div className="sidebar-section">
            <div className="sidebar-heading">
              <span className="eyebrow">ANNOTATION LAYERS</span>
              <button aria-label="Add UCSC track" onClick={browseTracks}>
                <Plus size={15} />
              </button>
            </div>
            {Object.entries(state.overlays).map(([key, enabled]) => {
              const track = state.tracks.find((t) => t.id === key),
                label =
                  track?.label ||
                  {
                    genes: "Genes & transcripts",
                    acetylation: "Histone acetylation",
                    methylation: "Methylation probe locations",
                    crispr: "CRISPR guide designs",
                    conservation: "Conservation",
                  }[key] ||
                  key;
              return (
                <button
                  key={key}
                  className="layer-toggle"
                  aria-pressed={enabled}
                  onClick={() =>
                    action("overlay", { key, enabled: !enabled }).catch(
                      () => {},
                    )
                  }
                >
                  <span
                    className="layer-color"
                    style={{
                      background:
                        TRACK_COLORS[track?.kind || key] || TRACK_COLORS.custom,
                    }}
                  />
                  <span>{label}</span>
                  <span className={"toggle " + (enabled ? "on" : "")} />
                </button>
              );
            })}
            <button className="text-button add-track" onClick={browseTracks}>
              <Plus size={13} /> Add UCSC data track
            </button>
            <small>
              Track availability depends on the assembly and selected interval.
            </small>
          </div>
          <div className="sidebar-bottom">
            <EvidenceStatus key={`${work.id}:${historyIndex??'live'}`} readOnly={viewerProject||historyIndex!==null} tracks={trackData.tracks||[]} onRetry={evidence.retry} onCancel={evidence.cancel} onScale={historyIndex===null&&!viewerProject?(track,scaleLock)=>action('track',{...(work.state.tracks.find(item=>item.id===track.id)||{...track,features:[]}),scaleLock}):undefined} onSharedScale={historyIndex===null&&!viewerProject?(tracks,scaleLock)=>Promise.all(tracks.map(track=>action('track',{...(work.state.tracks.find(item=>item.id===track.id)||{...track,features:[]}),scaleLock}))):undefined}/>
            <button onClick={() => setModal("new")}>
              <FilePlus size={17} />
              Create DNA from scratch
            </button>
            <button
              onClick={exportWorkspaceArchive}
            >
              <Download size={17} />
              Export workspace
            </button>
            <div className="source-note">
              <span className="status-dot" />
              Reference data provider: UCSC Genome Browser
              <br />
              <a
                href="https://genome.ucsc.edu/goldenPath/help/api.html"
                target="_blank"
                rel="noreferrer"
              >
                Data & coordinate reference <ArrowUpRight size={11} />
              </a>
            </div>
          </div>
        </aside>
        <main className="main">
          <div className="workspace-top viewport-title">
            <div>
              <div className="breadcrumb">
                {organisms.find((o) => o.id === state.genome)?.name ||
                  "Custom DNA"}{" "}
                <ChevronRight size={12} /> {state.genome}{" "}
                <ChevronRight size={12} /> {state.chrom}
              </div>
              <div className="workspace-title">
                <h1>{state.name}</h1>
                <button
                  title="Rename workspace"
                  onClick={() => {
                    setNewName(state.name);
                    setModal("rename");
                  }}
                >
                  <Settings2 size={15} />
                </button>
                <span className="chip mint">
                  {historyIndex !== null ? "REPLAY" : "LIVE WORKSPACE"}
                </span>
              </div>
            </div>
            <div className="region-summary">
              <strong>
                {state.chrom}:
                {Math.max(
                  1,
                  Math.round(shownView.center - shownView.span / 2) + 1,
                ).toLocaleString()}
                –
                {Math.round(
                  shownView.center + shownView.span / 2,
                ).toLocaleString()}
              </strong>
              <span>
                {state.source} · {formatSpan(state.sequence.length)} open ·
                revision {historyIndex ?? work.revision}
              </span>
            </div>
          </div>
          {error && (
            <div className="toast error" role="alert">
              <X size={15} />
              {error}
              <button aria-label="Dismiss error" onClick={() => setError("")}>
                <X size={14} />
              </button>
            </div>
          )}
          {notice && (
            <div className="toast notice" role="status">
              <Check size={15} />
              {notice}
              <button aria-label="Dismiss notice" onClick={() => setNotice("")}>
                <X size={14} />
              </button>
            </div>
          )}
          {unresolvedResume?.workspaceId===work?.id && (
            <div className="toast notice resume-notice" role="status" aria-label="Unresolved previous target">
              <details><summary>Previous target unresolved: {unresolvedResume.reason}</summary>
                <p>Prior context is retained below. No old coordinates were applied. Draft recovery is separate.</p>
                <pre style={{maxHeight:200,overflow:'auto',whiteSpace:'pre-wrap'}}>{JSON.stringify(unresolvedResume.priorContext,null,2)}</pre>
              </details>
              <button aria-label="Dismiss unresolved previous target" onClick={()=>setUnresolvedResume(null)}><X size={14}/></button>
            </div>
          )}
          {historyIndex !== null && (
            <div className="replay-controls" role="region" aria-label="Historical playback">
              <span>Recorded {shownPanel} panel · Revision {historyIndex} of {work.revision}</span>
              <button onClick={() => setPlaying((value) => !value)}>
                {playing ? <Pause size={15} /> : <Play size={15} />}
                {playing ? "Pause" : "Continue replay"}
              </button>
              <input aria-label="History revision" type="range" min="0" max={work.revision}
                value={historyIndex} onChange={(e) => { setPlaying(false); setHistoryIndex(Number(e.target.value)); }} />
              <select aria-label="Replay speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                {[1,5,20,100].map((value) => <option key={value} value={value}>{value}×</option>)}
              </select>
              <button disabled={readOnlyProject} onClick={previewRestore}>Restore this version</button>
              <button onClick={() => { setPlaying(false); setHistoryIndex(null); }}>Return to live</button>
              {namedVersions()}
            </div>
          )}
          <div className="tool-drawer" hidden={!toolOpen}>
            <WindowResize label="tool panel" minWidth={320} maxWidth={1000} anchoredRight persistedWidth={presentation.panelWidths?.tools}/>
            <button className="tool-drawer-close" aria-label="Close tool panel" onClick={() => { setPanel("explore"); action("view", { panel: "explore" }).catch(() => {}); }}><X size={18} /> Return to 3D</button>
          {shownPanel === "alphafold" ? (
            <Suspense fallback={<div className="loading-panel">Loading AlphaFold…</div>}>
              <AlphaFoldPanel key={historyIndex === null ? 'live-'+work.id : historyPosition(work,historyIndex).key}
                replaySnapshot={historyPosition(work,historyIndex)} mutationsAllowed={!viewerProject}
                proteinContext={compatibleTranscript} structureEnabled
                work={{ ...work, state:historyIndex===null?work.state:state }} readOnly={historyIndex !== null} onError={fail}
                onCreate={(sequence, name) => { setNewSequence(sequence); setNewName(name); setModal("new"); }} />
            </Suspense>
          ) : shownPanel === "research" ? (
            <Suspense
              fallback={
                <div className="loading-panel">
                  Loading research prototypes…
                </div>
              }
            >
              <ResearchPanel mutationsAllowed={!viewerProject} replayRevision={historyIndex} workspaceId={work.id} state={historyIndex===null?work.state:state} onRecord={recordAnalysis} onError={fail} readOnly={historyIndex!==null}
                onInspectRun={(manifest,result)=>{if(manifest?.workspaceId===workRef.current?.id)setActiveAnalysis({manifest,result});}}
                onPublishSimulation={async payload => { const copy = await api("/workspaces", { name: payload.name }); accept(copy); await action("load", payload); if (payload.focus) await action("view", { center: (payload.focus.start0 + payload.focus.end0) / 2, span: Math.max(72, payload.focus.end0 - payload.focus.start0), sceneLevel: "sequence" }); await refreshList(); activatePanel("explore"); }}
                onFocus={focusAnalysisResult}/>
            </Suspense>
          ) : shownPanel === "training" ? (
            <Suspense
              fallback={
                <div className="loading-panel">Loading inverse design lab…</div>
              }
            >
              <TrainingPanel
                mutationsAllowed={!viewerProject}
                key={historyIndex === null ? "live-" + work.id : historyPosition(work,historyIndex).key}
                replaySnapshot={historyPosition(work,historyIndex)}
                work={{ ...work, state:historyIndex===null?work.state:state }}
                readOnly={historyIndex !== null}
                onError={fail}
                onCreate={(sequence, name) => {
                  setNewSequence(sequence);
                  setNewName(name);
                  setModal("new");
                }}
              />
            </Suspense>
          ) : shownPanel === "analysis" ? (
            <Suspense
              fallback={
                <div className="loading-panel">
                  Loading optimization studio…
                </div>
              }
            >
              <OptimizationPanel mutationsAllowed={!viewerProject} replayRevision={historyIndex}
                workspaceRevision={work.revision} historyToken={{eventCount:work.events.length,headEventId:work.events.at(-1)?.id??null}}
                state={historyIndex===null?work.state:state} workspaceId={work.id} selection={range} readOnly={historyIndex!==null}
                importedSourceTracks={(historyIndex===null?work.state:state).tracks||[]}
                transcript={compatibleTranscript}
                onApplyProposal={applySequenceProposal} onCreateProposal={openSequenceProposal}
                onInspectRun={(manifest,result)=>{if(manifest?.workspaceId===workRef.current?.id)setActiveAnalysis({manifest,result});}}
                onFocus={focusAnalysisResult}
                onRecord={recordAnalysis}
                onAnnotate={annotate}
                onError={fail}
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
                }}
              />
            </Suspense>
          ) : null}
          </div>
            <div className="browser-layout">
              <div className="browser-main">
                <section className="browser-card">
                  <StudioToolShelf order={presentation.shelfOrder} density={presentation.shelfDensity} busy={!!busy || readOnlyProject} mode={interactionMode} onMode={chooseTool}
                    onDock={() => setDockOpen(open => !open)} dockOpen={dockOpen}
                    onLayers={() => setMenuOpen(open => !open)}
                    onProperties={() => setPropertiesOpen(open => !open)} propertiesOpen={propertiesOpen}
                    onHistory={() => activatePanel("history")} onFrame={frameOpenedDNA} />
                  <div className="viewer-toolbar">
                    <div className="viewer-tabs">
                      <span className="active">
                        <Dna size={16} />
                        3D genome workspace
                      </span>
                      <span className="viewport-interaction-mode">{interactionMode === "select" ? "Selecting DNA · base snap" : interactionMode === "draw" ? "Free-form annotation" : "Object Mode"}</span>
                      <button
                        onClick={() => {
                          setDockOpen(true);
                          if (dockOpen) setDockOpen(false);
                          else if (!state.view.sequence2d) action("view", { sequence2d: true }).catch(() => {});
                        }}
                      >
                        {state.view.sequence2d ? (
                          <Eye size={15} />
                        ) : (
                          <EyeOff size={15} />
                        )}
                        2D tracks
                      </button>
                    </div>
                    <div className="viewer-tools">
                      <button
                        aria-label="Pan left"
                        disabled={historyIndex !== null}
                        onClick={() =>
                          updateView({ center: view.center - view.span * 0.3 })
                        }
                      >
                        <ChevronLeft size={15} />
                      </button>
                      <button
                        aria-label="Pan right"
                        disabled={historyIndex !== null}
                        onClick={() =>
                          updateView({ center: view.center + view.span * 0.3 })
                        }
                      >
                        <ChevronRight size={15} />
                      </button>
                      <span className="divider" />
                      <button
                        aria-label="Zoom out"
                        disabled={historyIndex !== null}
                        onClick={() => zoom(2)}
                      >
                        <Minus size={15} />
                      </button>
                      <span className="zoom-level">
                        {formatSpan(shownView.span)}
                      </span>
                      <button
                        aria-label="Zoom in"
                        disabled={historyIndex !== null}
                        onClick={() => zoom(0.5)}
                      >
                        <Plus size={15} />
                      </button>
                      <button
                        title="Reset to head-on view (keep locus and zoom)"
                        aria-label="Reset to head-on view"
                        onClick={resetHeadOn}
                      >
                        <RotateCcw size={14} />
                      </button>
                    </div>
                  </div>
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
                    {(historyIndex===null&&bulkEditPreview||lensOpen && state.selection?.kind !== "interval-set" && !dockOpen && sceneLevel === "sequence") && <AnchoredSequenceLens store={lensAnchors} scope={lensAnchorScope} sceneRef={sceneElement}>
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
                    onTracks={() => setDockOpen(true)} />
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
                  <div className="view-footer">
                    <div className="lod-switch">
                      {[
                        ["Bases", 72],
                        ["Helix", 500],
                        ["Gene", 20000],
                        ["Chromosome", chromosomes.find(c => c.name === state.chrom)?.size || Math.max(12, state.sequence.length)],
                        ["Genome", 300000000],
                      ].map(([label, span]) => (
                        <button
                          key={label}
                          className={
                            (label === "Genome" && sceneLevel === "genome") ||
                            (label === "Chromosome" && sceneLevel === "chromosome") ||
                            (span === 72 && !shownView.geneView && sceneLevel === "sequence" && shownView.span <= 180) ||
                            (span === 500 && !shownView.geneView && sceneLevel === "sequence" &&
                              shownView.span > 180 &&
                              shownView.span <= 3000) ||
                            (label === "Gene" && !!shownView.geneView)
                              ? "active"
                              : ""
                          }
                          onClick={() => label === "Gene" ? frameGene() : updateView({ span, geneView: false,
                            ...(sceneLevel !== "sequence" && !["Chromosome", "Genome"].includes(label) && state.sequence.length ? { center: state.start + state.sequence.length / 2 } : {}),
                            ...(label === "Chromosome" ? { center: span / 2, sceneLevel: "chromosome" } : { sceneLevel: label === "Genome" ? "genome" : "sequence" }),
                          })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <label className="rotate-control">
                      Rotation{" "}
                      <input
                        aria-label="Rotate DNA"
                        type="range"
                        min="-3.14"
                        max="3.14"
                        step=".03"
                        value={shownView.rotation}
                        onChange={(e) =>
                          updateView({ rotation: Number(e.target.value) })
                        }
                      />
                    </label>
                  </div>
                  <div className="studio-bottom-dock" hidden={!dockOpen} style={{ height: `${shownView.dockHeight || 28}%`, maxHeight: "50%" }}>
                    <div className="dock-header"><span><Scissors size={13} /> {browsingOutsideProject?"REFERENCE BROWSER":"SEQUENCE EDITOR"}</span>
                      <label>Height <input aria-label="Conventional browser height" type="range" min="20" max="50" value={shownView.dockHeight || 28} onChange={e => updateView({ dockHeight: Number(e.target.value) })}/></label>
                      <button onClick={() => updateView({ strand: activeStrand === "+" ? "-" : "+" })}>{activeStrand} strand</button>
                      <button aria-pressed={advancedEditing} onClick={() => { setAdvancedEditing(open => !open); setPanel("edit"); }}>Advanced range editor</button>
                      <button aria-label="Close sequence dock" onClick={() => { setDockOpen(false); setAdvancedEditing(false); }}><X size={14} /></button>
                    </div>
                  {stream&&<div className="stream-note">Reference browsing · your working construct is preserved. <button disabled={!canOpenStream||!!navigationPreview} onClick={openStream}>Open this region for editing</button></div>}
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
                  {(state.view.sequence2d||graphicsLost) && <SequenceTracks
                    state={state} view={shownView} data={trackData} onSelect={selectFeature}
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
                  <section className="history-panel">
                    <WindowResize label="version history" minWidth={320} anchoredBottom resetKey={layout}/>
                    <div className="panel-header">
                      <div>
                        <span className="eyebrow">EVERY CHANGE, CAPTURED</span>
                        <h2>Version history & replay</h2>
                      </div>
                      <button
                        onClick={() => {
                          setHistoryIndex(null);
                          setPlaying(false);
                        }}
                      >
                        Return to live
                      </button>
                      <button aria-label="Close history panel" onClick={() => activatePanel("explore")}><X size={14} /></button>
                    </div>
                    <div className="replay-controls">
                      {namedVersions()}
                      <button
                        className="primary"
                        onClick={() => {
                          if (playing) setPlaying(false);
                          else {
                            if (
                              historyIndex === null ||
                              historyIndex >= work.events.length
                            )
                              setHistoryIndex(0);
                            setPlaying(true);
                          }
                        }}
                      >
                        {playing ? <Pause size={15} /> : <Play size={15} />}{" "}
                        {playing ? "Pause" : "Play replay"}
                      </button>
                      <button
                        aria-label="Stop replay"
                        onClick={() => {
                          setPlaying(false);
                          setHistoryIndex(0);
                        }}
                      >
                        <Square size={14} />
                      </button>
                      <select
                        aria-label="Replay speed"
                        value={speed}
                        onChange={(e) => setSpeed(Number(e.target.value))}
                      >
                        <option value="1">1× real time</option>
                        <option value="5">5×</option>
                        <option value="20">20×</option>
                        <option value="100">100×</option>
                      </select>
                      <span>
                        Revision {historyIndex ?? work.revision} of{" "}
                        {work.revision}
                      </span>
                    </div>
                    <input
                      className="timeline-slider"
                      aria-label="History revision"
                      type="range"
                      min="0"
                      max={work.revision}
                      value={historyIndex ?? work.revision}
                      onChange={(e) => {
                        setHistoryIndex(Number(e.target.value));
                        setPlaying(false);
                      }}
                    />
                    <div className="diff-toolbar">
                      <h3>Sequence changes</h3>
                      <label>
                        Compare against revision{" "}
                        <input
                          aria-label="Diff base revision"
                          type="number"
                          min="0"
                          max={work.revision}
                          value={diffFrom}
                          onChange={(e) => setDiffFrom(Number(e.target.value))}
                        />
                      </label>
                      <button
                        disabled={historyIndex === null || readOnlyProject}
                        onClick={previewRestore}
                      >
                        Restore this version
                      </button>
                    </div>
                    {historyIndex===null&&<p role="status">{historyTarget.isDraft?'Comparing intended local draft (not yet acknowledged)':'Comparing acknowledged working sequence'} against revision {Math.min(diffFrom,work.revision)}. This preview does not change saved history.</p>}
                    <div className="diff-view">
                      {diff.length ? (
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
                      {work.events
                        .slice()
                        .reverse()
                        .map((e) => (
                          <button
                            className={
                              historyIndex === e.revision ? "active" : ""
                            }
                            key={e.id}
                            onClick={() => {
                              setHistoryIndex(e.revision);
                              setPlaying(false);
                            }}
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
                ) : shownPanel === "edit" && advancedEditing ? (
                  <section className="editor-panel">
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
                      <button aria-label="Close advanced editor" onClick={() => setAdvancedEditing(false)}><X size={14} /></button>
                      <button
                        aria-label="Export displayed sequence FASTA"
                        title="Export the recorded sequence displayed in this editor, not an unsaved draft."
                        disabled={!state.sequence.length}
                        onClick={() =>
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
                          )
                        }
                      >
                        <Download size={14} />
                        FASTA
                      </button>
                    </div>
                    <div className="sequence-preview">
                      {state.sequence
                        .slice(
                          Math.max(0, range.start - 20),
                          Math.min(state.sequence.length, range.end + 60),
                        )
                        .split("")
                        .map((b, i) => {
                          const index = Math.max(0, range.start - 20) + i;
                          return (
                            <button
                              title={"Position " + (state.start + index + 1)}
                              key={index}
                              style={{ color: BASE_COLORS[b] }}
                              className={
                                index >= range.start && index < range.end
                                  ? "selected"
                                  : ""
                              }
                              onClick={() =>
                                selectRange({ start: index, end: index + 1 })
                              }
                            >
                              {b}
                            </button>
                          );
                        })}
                      {!state.sequence && (
                        <p>
                          Open a UCSC region or create your own sequence to
                          start editing.
                        </p>
                      )}
                    </div>
                    <div className="editor-grid">
                      <div>
                        <div className="range-fields">
                          <label>
                            Start (local, 0-based)
                            <input
                              aria-label="Edit start"
                              type="number"
                              min="0"
                              max={state.sequence.length}
                              value={range.start}
                              onChange={(e) =>
                                setRange((r) => ({
                                  ...r,
                                  start: Number(e.target.value),
                                }))
                              }
                            />
                          </label>
                          <label>
                            End (exclusive)
                            <input
                              aria-label="Edit end"
                              type="number"
                              min="0"
                              max={state.sequence.length}
                              value={range.end}
                              onChange={(e) =>
                                setRange((r) => ({
                                  ...r,
                                  end: Number(e.target.value),
                                }))
                              }
                            />
                          </label>
                        </div>
                        <label className="field-label">
                          Replacement / inserted sequence
                        </label>
                        <textarea
                          aria-label="Replacement DNA"
                          className="dna-input"
                          placeholder="ACGT… (empty replacement deletes selection)"
                          value={editSequence}
                          onChange={(e) =>
                            setEditSequence(e.target.value.toUpperCase())
                          }
                        />
                        <div className="inline-actions">
                          <button
                            className="primary"
                            onClick={() => applyEdit("replace")}
                            disabled={historyIndex !== null || readOnlyProject}
                          >
                            <Save size={14} />
                            Replace
                          </button>
                          <button
                            onClick={() => applyEdit("insert")}
                            disabled={historyIndex !== null || readOnlyProject}
                          >
                            <Plus size={14} />
                            Insert
                          </button>
                          <button
                            onClick={() => applyEdit("delete")}
                            disabled={historyIndex !== null || readOnlyProject}
                          >
                            <Scissors size={14} />
                            Delete
                          </button>
                        </div>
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
                          value={annotation}
                          onChange={(e) => setAnnotation(e.target.value)}
                        />
                        <div className="inline-actions">
                          <input
                            aria-label="Annotation color"
                            type="color"
                            value={color}
                            onChange={(e) => setColor(e.target.value)}
                          />
                          <button
                            onClick={() => annotate()}
                            disabled={!annotation || historyIndex !== null || readOnlyProject}
                          >
                            <Tag size={14} />
                            Add annotation
                          </button>
                        </div>
                        <div className="annotation-list">
                          {state.annotations.map((a) => (
                            <div key={a.id}>
                              <span
                                className="layer-color"
                                style={{ background: a.color }}
                              />
                              <button
                                onClick={() =>
                                  selectRange({ start: a.start, end: a.end })
                                }
                              >
                                {a.label}{" "}
                                <small>
                                  {a.start}–{a.end}
                                </small>
                              </button>
                              <button
                                title="Remove annotation"
                                disabled={historyIndex !== null || readOnlyProject}
                                onClick={() =>
                                  action("removeAnnotation", {
                                    id: a.id,
                                  }).catch(() => {})
                                }
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ))}
                          {!state.annotations.length && (
                            <p>
                              Your annotations appear in both the 2D and 3D
                              views.
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </section>
                ) : null}
              </div>
              <aside className={"inspector" + (propertiesOpen ? " open" : "") + (selected ? " has-selection" : "")}>
                <WindowResize label="properties" maxWidth={600} anchoredRight persistedWidth={presentation.panelWidths?.inspector}/>
                <div className="panel-header">
                  <h3>
                    <MousePointer2 size={15} />
                    Inspector
                  </h3>
                  <span className="chip">
                    {selected ? "SELECTED" : "EXPLORE"}
                  </span>
                  <button aria-label="Close inspector" onClick={() => setPropertiesOpen(false)}><X size={14} /></button>
                </div>
                {selected ? (
                  <div className="inspection">
                    <span className="eyebrow">{selected.kind}</span>
                    <h2>{decode(selected.name || selected.label)}</h2>
                    <p>
                      {decode(
                        selected.description ||
                          "Genomic feature in the selected interval.",
                      )}
                    </p>
                    <dl>
                      <dt>Assembly</dt>
                      <dd>{state.genome}</dd>
                      <dt>Chromosome</dt>
                      <dd>{state.chrom}</dd>
                      <dt>Start</dt>
                      <dd>{(selected.start + 1).toLocaleString()}</dd>
                      <dt>End</dt>
                      <dd>{selected.end.toLocaleString()}</dd>
                      {selected.strand && (
                        <>
                          <dt>Strand</dt>
                          <dd>{selected.strand}</dd>
                        </>
                      )}
                    </dl>
                    {selected.details && (
                      <details open>
                        <summary>UCSC feature details</summary>
                        <div className="feature-details">
                          {Object.entries(selected.details).map(([k, v]) => (
                            <div key={k}>
                              <span>{k}</span>
                              <code style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:300,overflow:'auto'}}>{v!==null&&typeof v==='object'?JSON.stringify(v,null,2):String(v)}</code>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                    <a
                      className="button ucsc-link"
                      href={
                        selected.url ||
                        `https://genome.ucsc.edu/cgi-bin/hgTracks?db=${state.genome}&position=${state.chrom}:${selected.start + 1}-${selected.end}`
                      }
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open in UCSC
                      <ArrowUpRight size={14} />
                    </a>
                    <button
                      onClick={() => {
                        if (selected.end - selected.start <= 100000)
                          loadRegion(
                            state.genome,
                            state.chrom,
                            selected.start,
                            selected.end,
                            Math.max(12, selected.end - selected.start),
                          );
                      }}
                    >
                      Open feature sequence
                    </button>
                  </div>
                ) : (
                  <div className="inspector-empty">
                    <MousePointer2 size={28} />
                    <h3>Follow your curiosity</h3>
                    <p>
                      Hover over a base or track for a quick look. Click a
                      feature to inspect its coordinates and UCSC metadata.
                    </p>
                  </div>
                )}
                <div className="inspector-section">
                  <span className="eyebrow">OPEN SEQUENCE</span>
                  {(state.annotationLibrary || []).length > 0 && <details>
                    <summary>Saved annotation regions ({state.annotationLibrary.length})</summary>
                    <small>Retained across navigation. Reopening identical DNA at the same locus restores its annotations.</small>
                    {state.annotationLibrary.map((region, index) => <div key={index} className="saved-annotation-region">
                      <strong>{region.genome} · {region.chrom}:{region.start + 1}</strong>
                      <small>{region.annotations.map(item => item.label).join(" · ") || "No active annotations"}</small>
                    </div>)}
                  </details>}
                  <div className="stat-row">
                    <span>Length</span>
                    <strong>{state.sequence.length.toLocaleString()} bp</strong>
                  </div>
                  <div className="stat-row">
                    <span>GC content (all positions)</span>
                    <strong>
                      {sequenceGCContent}
                      %
                    </strong>
                  </div>
                  <div className="stat-row">
                    <span>Annotations</span>
                    <strong>{state.annotations.length}</strong>
                  </div>
                  <div className="stat-row">
                    <span>Data source</span>
                    <strong>{state.source}</strong>
                  </div>
                </div>
                <div className="inspector-section">
                  <span className="eyebrow">COLLABORATORS</span>
                  {[user, ...peers.map((p) => p.user)]
                    .filter(
                      (u, i, a) => a.findIndex((x) => x.id === u.id) === i,
                    )
                    .map((u) => (
                      <div key={u.id} className="collaborator">
                        <span
                          style={{ background: u.color + "25", color: u.color }}
                        >
                          {u.name[0]}
                        </span>
                        <div>
                          <strong>
                            {u.name}
                            {u.id === user.id ? " (you)" : ""}
                          </strong>
                          <small>
                            {u.guest
                              ? "Guest researcher"
                              : "Signed-in researcher"}
                          </small>
                        </div>
                        <span className="status-dot" />
                      </div>
                    ))}
                  <small>
                    Edits, annotations and view changes are recorded in the
                    shared timeline.
                  </small>
                </div>
                <div className="inspector-tip">
                  <GitBranch size={18} />
                  <strong>Every idea has a history.</strong>
                  <p>
                    Compare revisions, replay your work, or return to an earlier
                    version.
                  </p>
                  <button
                    className="text-button"
                    onClick={() => setPanel("history")}
                  >
                    Explore version history
                    <ChevronRight size={13} />
                  </button>
                </div>
              </aside>
            </div>
        </main>
      </div>
          <footer className="app-footer studio-statusbar">
            <span className="save-state">
              <span className={"status-dot " + (!online ? "offline" : "")} />
              <ActionStatusText store={actionStatus} identity={statusIdentity.current} draftPending={draftPending} busy={busy} viewDirtyRef={viewDirty} online={online} footer syncPaused={syncPause.paused}/>
              <button onClick={()=>setSyncPaused(syncIdentity,!syncPause.paused)} disabled={!syncIdentity} title="Pause queued document writes and draft retries; navigation remains available. Already sent requests may finish.">{syncPause.paused?'Resume syncing':'Pause syncing'}</button>
              {syncPause.error&&<span role="alert">{syncPause.error}</span>}
              {recoveryRetryStatus?.workspaceId===work.id&&recoveryRetryStatus?.userId===user.id&&recoveryRetryStatus.status==='exhausted'&&<button onClick={()=>recoveryRetry.current?.controller.start()}>Retry pending saves</button>}
              {recoveryRetryStatus?.workspaceId===work.id&&recoveryRetryStatus?.userId===user.id&&recoveryRetryStatus.status==='permanent'&&<button onClick={()=>setModal('conflicts')}>Review rejected saves</button>}
              {recoveryRetryStatus?.workspaceId===work.id&&recoveryRetryStatus?.userId===user.id&&['waiting','retrying','exhausted','permanent'].includes(recoveryRetryStatus.status)&&<span role="status">{recoveryRetryStatus.status==='waiting'?`Automatic save retry ${recoveryRetryStatus.attempt+1}/3 in ${recoveryRetryStatus.nextDelay/1000}s`:recoveryRetryStatus.status==='retrying'?`Automatic save retry ${recoveryRetryStatus.attempt}/3`:recoveryRetryStatus.status==='exhausted'?'Automatic save retries exhausted; draft retained. Use Retry pending saves to try again.':'Automatic save retry stopped; review the retained operation.'}</span>}
            </span>
            <span>
              {state.source === "SIMULATED" ? (state.syntheticReference?.unknownSequence ? "SIMULATED · unknown sequence shown as N" : "SIMULATED · synthetic sequence") : state.genome === "custom" ? "Project sequence · custom coordinates" : "UCSC reference data · source evidence mapped to working copies"} · Schematic
            </span>
            <span>
              {state.genome} · {state.chrom} ·{" "}
              {state.sequence.length.toLocaleString()} bp
            </span>
          </footer>
      <StudioContextMenu position={contextMenu} onClose={() => setContextMenu(null)}
        onFrame={frameOpenedDNA} onSelect={() => setInteractionMode("select")}
        onEdit={() => activatePanel("edit")}
        onAnnotate={() => { setDockOpen(true); setTimeout(() => document.querySelector('[aria-label="Name highlighted DNA annotation"]')?.focus(), 0); }}
        onProperties={() => setPropertiesOpen(true)}
        onSearch={() => document.querySelector('[aria-label="Search genome"]')?.focus()} />
      {tutorialOpen&&user?.id&&work&&<aside className="tutorial-window" aria-label="Tutorial window" inert={modal?true:undefined} aria-hidden={modal?true:undefined}>
        <header><strong>BioLens guide</strong><button aria-expanded={!tutorialCollapsed} aria-controls="biolens-tutorial-content" onClick={()=>setTutorialCollapsed(value=>!value)}>{tutorialCollapsed?'Expand tutorial':'Minimize tutorial'}</button><button aria-label="Close tutorial window" onClick={()=>setTutorialOpen(false)}>×</button></header>
        <div id="biolens-tutorial-content" hidden={tutorialCollapsed}><AdaptiveTutorial key={user.id} userId={user.id} currentLayout={layout} onApply={applyTutorialSetup} onClose={()=>setTutorialOpen(false)}/></div>
      </aside>}
      {modal === 'commands' && <Modal title="Command palette" onClose={()=>setModal(null)}><div className="command-list">
        <button onClick={()=>{setModal(null);openTutorial();}}>Personalized tutorial</button>
        {['studio','immersive'].map(name=><button key={name} onClick={()=>{requestLayout(name);setModal(null);}}>Switch to {name==='studio'?'Studio':'Immersive'}</button>)}
        <button onClick={()=>{setModal(null);document.querySelector('[aria-label="Search genome"]')?.focus();}}>Search genome</button>
        <button onClick={()=>{setDockOpen(true);setModal(null);}}>Open conventional sequence browser</button>
        <button onClick={()=>setModal('annotations')}>Manage annotations</button>
      </div></Modal>}
      {modal === "new" && (
        <Modal title="Create a DNA sequence" onClose={() => setModal(null)}>
          <p>
            Start with a blank molecule or paste DNA / FASTA. Your original
            reference work stays in its workspace.
          </p>
          <label className="field-label">Workspace name</label>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} />
          <label className="field-label">DNA sequence (optional)</label>
          <textarea
            className="dna-input tall"
            aria-label="New DNA sequence"
            value={newSequence}
            onChange={(e) =>
              setNewSequence(e.target.value)
            }
            placeholder="ACGTACGT…"
          />
          <div role="status">{newSequencePreview.error||`${newSequencePreview.records.length} separate record(s): ${newSequencePreview.records.map(record=>`${record.id} · ${record.sequence.length} bases`).join('; ')}. IUPAC symbols preserved; assembly and circularity unresolved.`}</div>
          <button className="primary" onClick={newDocument} disabled={!!newSequencePreview.error}>
            <FilePlus size={15} />
            Create workspace
          </button>
        </Modal>
      )}
      {modal === "rename" && (
        <Modal title="Rename workspace" onClose={() => setModal(null)}>
          <input
            aria-label="Workspace name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <button
            className="primary"
            onClick={async () => {
              await action("rename", { name: newName });
              setModal(null);
              refreshList();
            }}
          >
            Save name
          </button>
        </Modal>
      )}
      {modal === "share" && (
        <Modal
          title="Collaborate on this genome"
          onClose={() => setModal(null)}
        >
          <p>
            Anyone with this invitation can join and edit this workspace. Each
            participant gets a named cursor, and every change is attributed in
            the timeline.
          </p>
          <label className="field-label">Workspace invitation</label>
          <input readOnly aria-label="Invitation link" value={invite} />
          <label>Invitation role <select aria-label="Invitation role" value={inviteRole} onChange={e => setInviteRole(e.target.value)}><option value="editor">Editor</option><option value="viewer">Viewer (read-only)</option></select></label>
          <button disabled={work.owner!==user?.id} onClick={async () => { try { if(workRef.current?.owner!==user?.id)throw new Error('Only the project owner can change invitations.');const result = await api(`/workspaces/${workRef.current.id}/invite`, { role: inviteRole }); setInvite(location.origin + "/?invite=" + result.invite); } catch(error) { fail(error.message); } }}>Replace invitation with selected role</button>
          <button
            className="primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(invite);
                setNotice("Invitation copied.");
              } catch {
                setNotice("Select and copy the invitation link above.");
              }
            }}
          >
            <Share2 size={15} />
            Copy invitation
          </button>
          <small>
            Creating a new invitation replaces the previous link. Existing
            members keep access.
          </small>
        </Modal>
      )}
      {modal === "auth" && (
        <Modal
          title={user.guest ? "Save your research" : "Your account"}
          onClose={() => setModal(null)}
        >
          {!user.guest && (
            <>
              <p>Signed in as {user.name}.</p>
              <button
                onClick={async () => {
                  await api("/auth/logout", {});
                  location.reload();
                }}
              >
                Sign out
              </button>
            </>
          )}
          <div className="auth-tabs">
            <button
              className={authMode === "register" ? "active" : ""}
              onClick={() => setAuthMode("register")}
            >
              Create account
            </button>
            <button
              className={authMode === "login" ? "active" : ""}
              onClick={() => setAuthMode("login")}
            >
              Sign in
            </button>
          </div>
          <p>
            {authMode === "register"
              ? "Your guest workspace, edits and history will be saved to your account."
              : "Open your saved sequences and version history."}
          </p>
          <form onSubmit={signIn}>
            {authMode === "register" && (
              <>
                <label className="field-label">Name</label>
                <input
                  required
                  aria-label="Your name"
                  value={auth.name}
                  onChange={(e) => setAuth({ ...auth, name: e.target.value })}
                />
              </>
            )}
            <label className="field-label">Email</label>
            <input
              type="email"
              required
              aria-label="Email"
              value={auth.email}
              onChange={(e) => setAuth({ ...auth, email: e.target.value })}
            />
            <label className="field-label">
              Password (at least 10 characters)
            </label>
            <input
              type="password"
              minLength={10}
              required
              aria-label="Password"
              value={auth.password}
              onChange={(e) => setAuth({ ...auth, password: e.target.value })}
            />
            <button className="primary" type="submit">
              <LogIn size={15} />
              {authMode === "register" ? "Create account & save" : "Sign in"}
            </button>
          </form>
        </Modal>
      )}
      {modal === "tracks" && (
        <Modal title="UCSC track catalog" onClose={() => setModal(null)}>
          <TrackCatalog key={work.id+':'+state.genome} workspaceId={work.id} genome={state.genome} enabledTracks={work.state.tracks} onAdd={payload=>{
            if(workRef.current?.id!==work.id || browsingState(workRef.current.state).genome!==state.genome)return Promise.reject(new Error('The workspace or assembly changed. Reopen the source catalog for the intended context.'));
            return action('track',payload);
          }}/>
        </Modal>
      )}
      {modal === "restore-preview" && restorePreview && <Modal title="Preview version restoration" onClose={() => setModal(null)}>
        <p>Restore revision {restorePreview.revision} as a new revision. Existing history and named versions will remain available.</p>
        <dl><dt>Sequence and locus</dt><dd>{work.state.genome} {work.state.chrom}: {work.state.sequence.length.toLocaleString()} bases → {restorePreview.target.genome} {restorePreview.target.chrom}: {restorePreview.target.sequence.length.toLocaleString()} bases. {work.state.sequence === restorePreview.target.sequence ? "Sequence unchanged." : "Working DNA will change."}</dd>
          <dt>Genomic annotations</dt><dd>{work.state.annotations.length} current → {restorePreview.target.annotations.length} in the selected version; text, anchors and status revert to that version.</dd>
          <dt>View sketches</dt><dd>{work.state.freeformAnnotations?.length || 0} current → {restorePreview.target.freeformAnnotations?.length || 0} in the selected version.</dd>
          <dt>Evidence and presentation</dt><dd>The selected version's saved tracks, view and analysis metadata will be restored. External analyses will not run again.</dd></dl>
        <label>Restored DNA preview (first 1,000 bases)<textarea readOnly rows={4} value={restorePreview.target.sequence.slice(0, 1000)}/></label>
        <button onClick={() => setModal(null)}>Cancel restoration</button>
        <button disabled={readOnlyProject} onClick={async () => {
          if (workRef.current.revision !== restorePreview.parentRevision) { fail("The project changed after this preview. Review the version again before restoring."); setModal(null); return; }
          try { await action("restore", { revision: restorePreview.revision }); setHistoryIndex(null); setPlaying(false); setModal(null); setRestorePreview(null); setNotice("Version restored as a new revision."); } catch {}
        }}>Confirm restoration</button>
      </Modal>}
      {modal === "import" && <Modal title="Import into BioLens" onClose={() => setModal(null)}><ImportPreview state={state} referenceState={work.state} chromosomes={chromosomes} workspaceId={work.id} revision={work.revision} onImport={importData} onError={fail}/></Modal>}
      {runSnapshotInspection?.workspaceId===work.id&&<RunSnapshotInspection key={`${runSnapshotInspection.inspection.identity.runId}:${runSnapshotInspection.inspection.target.start0}:${runSnapshotInspection.inspection.target.end0}`} inspection={runSnapshotInspection.inspection} onClose={()=>setRunSnapshotInspection(null)}/>}
      {modal === "annotations" && <Modal title="Project annotations" onClose={() => setModal(null)}><AnnotationManager state={state} range={range} chromosomes={chromosomes} readOnly={historyIndex!==null||readOnlyProject} onAction={action} onEditNote={id=>{setNoteEditor(id);setModal(null);}} onError={error => fail(error.message || error)} onFocus={(a,{zoom=false}={}) => {
        const reference=a.anchor?.domain==='reference',start=reference?a.anchor.start:state.start+a.start,end=reference?a.anchor.end:state.start+a.end;
        setSelected({...a,start,end,kind:"Annotation"});setPropertiesOpen(true);
        if(!reference)setRange({start:a.start,end:a.end});
        if(zoom){
          if(reference&&(a.anchor.assembly!==state.genome||a.anchor.contig!==state.chrom)){
            if(a.anchor.assembly!==state.genome)fail("Switch to the annotation's assembly before focusing it.");
            else navigate({chrom:a.anchor.contig,start,end});
          }else updateView({center:(start+end)/2,span:Math.max(36,(end-start)*1.3),sceneLevel:end-start>=5e6?"chromosome":"sequence"});
        }
        setModal(null);
      }}/></Modal>}
      {modal === 'layout-arrangement' && <Modal title={`Arrange ${layout} layout`} onClose={()=>setModal(null)}><LayoutArrangement layout={layout} presentation={presentation} onChange={setPresentation}/></Modal>}
      {modal === "features" && <Modal title="Genomic evidence records" onClose={() => setModal(null)}><FeatureList data={trackData} view={shownView} onSelect={feature => { selectFeature(feature); setModal(null); }}/></Modal>}
      {modal === "conflicts" && <Modal title="Preserved edit proposals" onClose={() => setModal(null)}>
        <RecoveryInventory store={actionStatus} identity={statusIdentity.current}>{recoveryCount=><>
        {recoveryCount > 0 && <button onClick={() => download("biolens-pending-operations.json", JSON.stringify(recoveryJournal.list({ workspaceId: work.id, userId: user.id }), null, 2))}>Export local pending operations</button>}
        {recoveryCount > 0 && recoveryJournal.list({ workspaceId: work.id, userId: user.id }).filter(entry => entry.status === 'rejected' || entry.status === "conflict" && !(work.conflicts || []).some(conflict => conflict.operationId === entry.request.id)).map(entry => <article key={entry.key}>
          <h3>Unapplied local {entry.request.type} proposal</h3><p>{entry.error}</p><pre>{JSON.stringify(entry.request.payload, null, 2)}</pre>
          {entry.status==='rejected'&&<p>The server rejected this request. Automatic retries are stopped, including after reload. Correct the cause and create a new operation if needed; this exact proposal remains available for export or local archival.</p>}
          <p>This operation was not applied. Export it before archiving if you want a portable copy. Archiving keeps a local copy and unblocks later queued operations.</p>
          <button onClick={() => download("biolens-unapplied-proposal.json", JSON.stringify(entry, null, 2))}>Export proposal</button>
          <button onClick={() => { try { recoveryJournal.archive(entry.request); setRecoveryCount(recoveryJournal.list({ workspaceId: work.id, userId: user.id }).length,{workspaceId:work.id,userId:user.id}); window.dispatchEvent(new Event("online")); } catch (error) { fail(error.message); } }}>Archive unapplied proposal locally</button>
        </article>)}
        </>}</RecoveryInventory>
        {(work.conflicts || []).filter(c => c.status === "open").length === 0 && <p>No unresolved server proposals.</p>}
        {(work.conflicts || []).filter(c => c.status === "open").map(c => <article key={c.id}><h3>{c.actorName} · revision {c.parentRevision}</h3><p>{c.reason}</p><pre>{JSON.stringify(c.payload, null, 2)}</pre><p>Current selected project interval: [{range.start}, {range.end}). Applying uses this reviewed interval.</p>
          {["keep-current", "apply-reviewed"].map(resolution => <button key={resolution} disabled={readOnlyProject||historyIndex!==null} onClick={async () => { try { if(historyIndex!==null||navigationPreviewRef.current||user&&workRef.current.owner!==user.id&&workRef.current.roles?.[user.id]==='viewer')throw new Error('Return to an editable live project to resolve conflicts.');const result = await api(`/workspaces/${workRef.current.id}/conflicts/${c.id}/resolve`, { revision: workRef.current.revision, resolution, payload: { start: range.start, end: range.end, sequence: c.payload.sequence } }); accept(result.workspace); } catch(error) { fail(error.message); } }}>{resolution === "keep-current" ? "Keep current DNA" : "Apply proposal to selected interval"}</button>)}
        </article>)}
      </Modal>}
    </div></WindowArrangementContext.Provider>
  ));
}
