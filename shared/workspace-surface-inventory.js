/** Source audit taxonomy, not another command/predicate/state registry.
 * Roots are actual controls from MENU13/S01–26. Reachability is not parity. */
const families=[
 ['S01','Header and navigation',['WorkspaceMenubar.jsx','WorkspaceLayoutSwitch.jsx','WorkspaceHeaderActions.jsx','WorkspaceModebar.jsx','StudioChrome.jsx'],'Current layout, command actor and committed workspace','Private presentation; delegated action-specific effects'],
 ['S02','Search and location',['GenomeSearch.jsx'],'Current query/assembly and IME/search lifetime','Local query; explicit browse keeps working DNA'],
 ['S03','Workspace and sources',['WorkspaceCollectionSidebar.jsx','EvidenceStatus.jsx'],'Current workspace/source/track identities and permissions','Workspace/overlay/evidence settings; action-specific'],
 ['S04','Reference sequence picker',['ReferenceSequencePicker.jsx'],'Current assembly/catalog and page','Local query/page; explicit reference browse'],
 ['S05','Inspector',['WorkspaceInspector.jsx','AnnotationInspection.jsx'],'Current selected original record and mapped domain','Local inspection; explicit separate construct/navigation'],
 ['S06','Scales, rotation, context and features',['WorkspaceViewFooter.jsx','GenomeContext.jsx','FeatureList.jsx','FeatureListDialog.jsx'],'Current view, source/camera and record membership','View/presentation and explicit inspection'],
 ['S07','Layout arrangement',['LayoutArrangement.jsx'],'Private named arrangement and verified actor/workspace','Existing local arrangement store; no scientific event'],
 ['S08','Scene and subsystem recovery',['WorkspaceSceneControls.jsx','WorkspaceViewportToolbar.jsx','ChromosomeMetadataDialog.jsx','GraphicsRecoveryNotice.jsx','SavedWorkspaceReadStatus.jsx','WorkspaceStatusbar.jsx'],'Current subsystem/source and committed retry owner','Subsystem-specific read/retry; document recovery retains originals'],
 ['S09','Exact annotations',['ExactTools.jsx'],'Current selection/boundary/strand, prepared note and write authority','Explicit annotation save only'],
 ['S10','Annotation management',['AnnotationManager.jsx','AnnotationManagerDialog.jsx','AnnotationIntervalFields.jsx','AnnotationInspection.jsx'],'Current saved annotation ID/source/permissions','Annotation commands; inspected forms retain drafts/conflicts'],
 ['S11','Notes and sketches',['AnchoredNoteEditor.jsx','NumericSketchTools.jsx','ViewportInkList.jsx','AnnotationOverlay.jsx'],'Current note/sketch identity, actor and attachment domain','Owned drafts, explicit save/recovery/view sketch actions'],
 ['S12','Sequence surfaces',['WorkspaceSequenceSurfaces.jsx','InlineSequenceEditor.jsx','AdvancedRangeEditor.jsx'],'Exact working/browsed target, strand, operation and editor owner','Durable draft/journal and explicit reviewed edits'],
 ['S13','Automatic local context',['AutomaticAnalysis.jsx','AnalysisLayerControls.jsx','JasparCollection.jsx','OrfConfiguration.jsx','GuideConfiguration.jsx'],'Current sequence/settings/source/presentation and immutable result','Scientific settings, private disclosures, explicit result actions'],
 ['S14','All optimizers',['OptimizationPanel.jsx'],'Each actual tool kind, owned inputs and run/source snapshot','Tool drafts/config/results; explicit scientific submit'],
 ['S15','Proposals and original snapshots',['SequenceProposal.jsx','RunSnapshotInspection.jsx'],'Original result/proposal, current mapping and run owner','Unapplied result; guarded explicit apply/separate construct'],
 ['S16','Models',['TrainingPanel.jsx'],'Pretrained/train/generate mode, model/dataset/run/actor','Owned prompts/dataset/config and explicit job/recovery actions'],
 ['S17','Protein tools',['AlphaFoldPanel.jsx'],'Accession/alignment/provider/job/contract/actor','Owned input/results/consent and explicit retrieval/submission'],
 ['S18','Research',['ResearchPanel.jsx'],'Each project, owned input and recorded experiment/artifact','Scenario config and explicit SIMULATED/analysis operations'],
 ['S19','Policies, monitoring and run recovery',['ComputationPolicyControls.jsx','LocalComputationPolicyControls.jsx','RecoveredComputationRuns.jsx','JobMonitoringControls.jsx'],'Exact original input/provider/policy/run and committed owner','Explicit policy arm/revoke; observation distinct from cancel'],
 ['S20','Create and rename',['WorkspaceCreationDialogs.jsx'],'Current submission/destination/name draft and record roster','Explicit document create/rename; no implicit concatenation'],
 ['S21','Import staging',['WorkspaceImportDialog.jsx','ImportPreview.jsx'],'Owned staged source/format/assembly/destination and parse generation','Staging only until explicit import'],
 ['S22','Exports',['WorkspaceMenubar.jsx','AdvancedRangeEditor.jsx','OptimizationPanel.jsx','ResearchPanel.jsx','AlphaFoldPanel.jsx','TrainingPanel.jsx','SequenceProposal.jsx','OriginalOperationRecovery.jsx'],'Exact saved/source/run/recovery object, revision and draft inclusion','Download/read only; original scope must remain explicit'],
 ['S23','Account and sharing',['AccountDialog.jsx','WorkspaceShareDialog.jsx','WorkspaceHeaderActions.jsx'],'Verified actor/session, workspace role and server-confirmed invitation','Authentication/explicit invitation management; no actor leakage'],
 ['S24','History and restore',['WorkspaceHistoryPanel.jsx','HistoricalPlaybackControls.jsx','NamedVersionControls.jsx','VersionRestoreDialog.jsx'],'Exact historical revision/bookmark and current restore authority','Replay local; explicit restore appends new revision, no rerun'],
 ['S25','Pending operations and recovery',['RecoveryConflictDialog.jsx','OriginalOperationRecovery.jsx','SavedWorkspaceReadStatus.jsx','WorkspaceStatusbar.jsx'],'Original actor/workspace/operation/outcome and current capability','Retained originals; explicit safe retry/reconcile/review'],
 ['S26','Tutorial and hints',['AdaptiveTutorial.jsx','TutorialWindow.jsx','NavigationHintsDialog.jsx'],'Current tutorial profile/task/step and private owner','Local setup/navigation only; no scientific run/reset']
];
export const workspaceSurfaceFamilies=Object.freeze(families.map(([id,label,roots,inputScope,persistence])=>Object.freeze({id,label,roots:Object.freeze(roots.map(file=>'src/'+file)),inputScope,persistence,status:'OPEN',acceptance:false})));
export const workspaceHostRoots=Object.freeze(['src/App.jsx']);
