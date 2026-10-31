import {savedInspectionHint,resolveSavedInspectionHint} from './recorded-inspection-resume.js';
import {useRecordedReturnFocus} from './use-recorded-return-focus.js';
import {useRecordedRunDownload} from './use-recorded-run-download.js';
import {createRecordedInspectionCoordinator} from './recorded-inspection-coordinator.js';
import {isOwnedRecordedInspectionPublisher,readOwnedRecordedInspectionRenderers} from './owned-recorded-inspection-publisher.js';
import {useOwnedRecordedPanelRenderer} from './use-owned-recorded-panel-renderer.js';
import OptimizerPendingEditsNotice from './OptimizerPendingEditsNotice.jsx';
import {OptimizerPendingEditsContext,useOptimizerPendingEdits} from './optimizer-pending-edits.js';
import {guideResultPosition,isGuideResultKind} from '../shared/guide-result-presentation.js';
import SequencingPreparationFields from './SequencingPreparationFields.jsx';
import BreedingPreparationFields from './BreedingPreparationFields.jsx';
import KnockoutPathwayFields from './KnockoutPathwayFields.jsx';
import MetabolicPreparationFields from './MetabolicPreparationFields.jsx';
import CodonPreparationFields from './CodonPreparationFields.jsx';
import {useOptimizerFragmentBuffer} from './use-optimizer-fragment-buffer.js';
import React, { useState,useRef,useEffect,useMemo,useLayoutEffect,useInsertionEffect,useSyncExternalStore } from "react";
import {workspaceFieldStore} from './workspace-field-owner.js';
import {optimizerOpenSequenceCapability} from '../shared/optimizer-open-sequence.js';
import {optimizerPreparationPresentation} from '../shared/optimizer-preparation-presentation.js';
import {codonOptimizerEligibility} from '../shared/codon-optimizer-eligibility.js';
import ToolResultDisclosure from './ToolResultDisclosure.jsx';
import PrimerPreparationFields from './PrimerPreparationFields.jsx';
import GuidePreparationFields from './GuidePreparationFields.jsx';
import GuideDatasetFields from './GuideDatasetFields.jsx';
import OptimizerPreparationFields from './OptimizerPreparationFields.jsx';
import AncestryInputReview from './AncestryInputReview.jsx';
import {useOptimizerInputScope} from './use-optimizer-input-scope.js';
import {collectImportedVariants} from '../shared/variant-consequences.js';
import {validateAncestryPanel,prepareAncestryInput} from '../shared/ancestry-input.js';
import {prepareClassifierInput,packClassifierInput,classifierGenotypeQC,classifierQualityReview} from '../shared/ancestry-classifier-input.js';
import {createToolOwnerGuard,acquireToolField} from '../shared/tool-field-scope.js';
import {historicalToolSnapshot,historicalPanelScope} from '../shared/historical-tool-snapshot.js';
import {
  FlaskConical,
  Play,
  Download,
  ChevronDown,
  CheckCircle2,
  AlertCircle,
  Dna,
} from "lucide-react";
import { tools, examples } from "../shared/examples.js";
import {syntheticPopulationExample,isSyntheticPopulation} from '../shared/population-readiness.js';
import {verifiedPopulationSource} from '../shared/population-source.js';
import {verifiedOptimizationSource} from '../shared/optimization-source.js';
import {captureOptimizationInvocation} from '../shared/optimization-invocation.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import { api, download } from "./api.js";
import { motifMatchesWorkspace, guidesMatchWorkspace } from "./annotation-provenance.js";
import {createAnalysisRun,finishAnalysisRun,finishRemoteAnalysisRun,analysisCurrency,restoreComputationManifest,analysisExecutionStatus,reconcileAnalysisFailure,unresolvedRunBlocksSubmission,findOutstandingAnalysis,analysisResultSource} from '../shared/analysis-run.js';
import { useWorkspaceField,useWorkspaceToolField,writeWorkspaceToolUserDraft } from './use-workspace-field.js';
import { useAnalysisBinding } from './use-analysis-binding.js';
import RecoveredComputationRuns from './RecoveredComputationRuns.jsx';
import {useHistoryInspectionIntent,settleOriginalTerminalStatus} from './use-history-inspection-intent.js';
import {useWorkspaceJobs,workspaceJobs} from './use-workspace-jobs.js';
import {useOriginalToolRunStatus} from './use-original-tool-run-status.js';
import {toolRunEmptyState} from '../shared/tool-run-empty-state.js';
import ToolDraftStatus from './ToolDraftStatus.jsx';
import SequenceProposal from './SequenceProposal.jsx';
import LocalComputationPolicyControls from './LocalComputationPolicyControls.jsx';
import {sequenceRevision} from '../shared/coordinate-model.js';
import {motifNavigationTargets} from '../shared/result-navigation.js';
import {useToolMutationPermission} from './use-tool-mutation-permission.js';
import {useScopedFileImport} from './use-scoped-file-import.js';
import {vcfSourceWork} from './vcf-source-worker.js';
import MotifAnnotationBatch from './MotifAnnotationBatch.jsx';
function readableLikelihoodRows(scores){
  return Array.isArray(scores)&&scores.every(row=>row!==null&&typeof row==='object'&&!Array.isArray(row)&&(typeof row.population==='string'||typeof row.population==='number'&&Number.isFinite(row.population)));
}
const selectionScalar=value=>typeof value==='string'||Number.isFinite(value);
const optionalSelectionScalar=value=>value==null||selectionScalar(value);
function readableSelectedRows(selected,kind){
  return Array.isArray(selected)&&selected.every(row=>{
    if(typeof row==='string')return true;
    if(!row||typeof row!=='object'||Array.isArray(row)||!selectionScalar(row.id))return false;
    if(kind==='sequencing')return row.depth==null||Number.isFinite(row.depth);
    if(isGuideResultKind(kind)&&Object.hasOwn(row,'position'))return optionalSelectionScalar(row.pool);
    return row.pool!=null?selectionScalar(row.pool):optionalSelectionScalar(row.position);
  });
}
export default function OptimizationPanel({
  state,
  workspaceId,
  workspaceRevision = null,
  historyToken = null,
  selection,
  readOnly = false,
  mutationsAllowed = true,
  replayRevision = null,
  onRecord,
  onAnnotate,
  onError,
  onShowGuides,
  onFocus,
  onInspectRun,
  transcript,
  onApplyProposal,
  onCreateProposal,
  onInputIntent:notifyInputIntent,
  importedSourceTracks = [],
  annotationUserId,readAnnotationContext,readAnnotationEvidence,onOpenAnnotationRecovery,
  recordedInspection,readRecordedWorkspace,requireOwnedInspection=false,
}) {
  const mutationBlocked=readOnly||!mutationsAllowed;
  const ownedInspectionRequired=requireOwnedInspection||recordedInspection!==undefined;
  if(recordedInspection!=null&&(!isOwnedRecordedInspectionPublisher(recordedInspection)||recordedInspection.panel!=='optimization'||recordedInspection.workspaceId!==workspaceId||typeof readRecordedWorkspace!=='function'))throw TypeError('Exact admitted optimization inspection capability required.');
  const capturePermission=useToolMutationPermission(workspaceId,!mutationBlocked);
  const panelScope=historicalPanelScope('optimization',readOnly,replayRevision,state.analyses);
  const actorEpoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
  const latestHistorical=readOnly?state.analyses?.findLast(record=>tools.some(tool=>tool[0]===record.kind)):null;
  const [draftKind,setKind]=useWorkspaceField(workspaceId,panelScope,'kind',latestHistorical?.kind||'crispr');
  // Explicit same-mode commands still carry intent through the original field
  // receipt even when the retained draft kind's scalar value does not change.
  const kindEntry=useMemo(()=>workspaceFieldStore.acquire(workspaceId,panelScope,'kind',draftKind),[actorEpoch,workspaceId,panelScope]);
  const kindIntent=useSyncExternalStore(listener=>workspaceFieldStore.subscribe(kindEntry,listener),()=>workspaceFieldStore.receipt(kindEntry));
  const dispatchOwner=useMemo(()=>Object.freeze({}),[actorEpoch,workspaceId,panelScope,draftKind,kindIntent,readOnly]),committedDispatch=useRef(null);
  useInsertionEffect(()=>{committedDispatch.current=dispatchOwner;return()=>{if(committedDispatch.current===dispatchOwner)committedDispatch.current=null;};},[dispatchOwner]);
  const ownsDispatch=()=>committedDispatch.current===dispatchOwner&&workspaceFieldStore.actorAvailable()&&workspaceFieldStore.actorVersion()===actorEpoch;
  const inspectionPolicy=useMemo(()=>Object.freeze({}),[ownedInspectionRequired,recordedInspection]),committedInspectionPolicy=useRef(null);
  useInsertionEffect(()=>{committedInspectionPolicy.current=inspectionPolicy;return()=>{if(committedInspectionPolicy.current===inspectionPolicy)committedInspectionPolicy.current=null;};},[inspectionPolicy]);
  const ownsInspectionCommand=()=>ownsDispatch()&&committedInspectionPolicy.current===inspectionPolicy;
  // Recorded inspection is transient and accounted by the original field store.
  // It never borrows the private input or ownership fields of the recorded mode.
  const inspectionEntry=useMemo(()=>workspaceFieldStore.acquire(workspaceId,panelScope,'recordInspection',null),[actorEpoch,workspaceId,panelScope]);
  const inspection=useSyncExternalStore(listener=>workspaceFieldStore.subscribe(inspectionEntry,listener),()=>workspaceFieldStore.value(inspectionEntry));
  const inspectionReceipt=useRef(null),inspectionValue=useRef(null);
  const resumeEntry=useMemo(()=>workspaceFieldStore.acquire(workspaceId,panelScope,'recordInspectionSelection',null),[actorEpoch,workspaceId,panelScope]);
  const resumeContext={workspaceId,actorEpoch,kindIntent,readOnly,replayRevision,mutationsAllowed},resumeAttempted=useRef(false);
  function rememberSavedInspection(row){workspaceFieldStore.set(resumeEntry,savedInspectionHint(row,state,resumeContext));}


  const [admissionStatus,setAdmissionStatus]=useState(null);
  const admittedCoordinator=useMemo(()=>recordedInspection?createRecordedInspectionCoordinator({publisher:recordedInspection,entry:inspectionEntry,owner:dispatchOwner,isCurrent:ownsInspectionCommand,readOnly,onStatus:status=>{if(ownsInspectionCommand())setAdmissionStatus({owner:dispatchOwner,status});}}):null,[recordedInspection,inspectionEntry,dispatchOwner,inspectionPolicy]);
  useEffect(()=>()=>admittedCoordinator?.release(),[admittedCoordinator]);
  const ownedInspection=inspection?.owner===dispatchOwner?inspection:null;
  const admittedRenderers=recordedInspection&&ownedInspection?readOwnedRecordedInspectionRenderers(ownedInspection):null;
  const admittedInspection=useOwnedRecordedPanelRenderer(admittedRenderers?.panelRenderer??null);
  const currentInspection=ownedInspectionRequired?admittedInspection:ownedInspection;
  useEffect(()=>{
    if(!ownsInspectionCommand())return;
    const hint=workspaceFieldStore.value(resumeEntry);if(!hint){resumeAttempted.current=true;return;}
    const resolved=resolveSavedInspectionHint(hint,state,state.analyses,resumeContext);
    if(!resolved){workspaceFieldStore.set(resumeEntry,null);resumeAttempted.current=true;return;}
    if(resumeAttempted.current||currentInspection||ownedInspectionRequired&&!admittedCoordinator)return;
    resumeAttempted.current=true;
    if(ownedInspectionRequired){if(admittedCoordinator)void inspectAdmittedSaved(resolved.row,resolved.index);}
    else inspectRecorded(resolved.row);
  },[dispatchOwner,admittedCoordinator,state,resumeEntry,mutationsAllowed]);
  const recordedDownloads=useRecordedRunDownload({owner:dispatchOwner,policy:inspectionPolicy,isCurrent:ownsInspectionCommand,readInspection:()=>workspaceFieldStore.value(inspectionEntry),onError});
  useLayoutEffect(()=>{if(inspectionValue.current!==currentInspection){inspectionValue.current=currentInspection;inspectionReceipt.current=currentInspection?workspaceFieldStore.receipt(inspectionEntry):null;}},[currentInspection,inspectionEntry]);
  useEffect(()=>{if(admittedCoordinator)recordedInspection?.acknowledgePanelRender(dispatchOwner,inspectionEntry,currentInspection,admittedCoordinator.consumerOwner);},[recordedInspection,admittedCoordinator,dispatchOwner,inspectionEntry,currentInspection]);
  useEffect(()=>()=>{if(admittedCoordinator)recordedInspection?.acknowledgePanelUnmount(dispatchOwner,inspectionEntry,admittedCoordinator.consumerOwner);},[recordedInspection,admittedCoordinator,dispatchOwner,inspectionEntry]);
  function acceptAdmitted(committed){const accepted=!!committed&&ownsDispatch()&&workspaceFieldStore.receiptCurrent(committed.receipt);if(accepted){inspectionReceipt.current=committed.receipt;inspectionValue.current=workspaceFieldStore.value(inspectionEntry);}return accepted;}
  function recordedSourceIntent(source){
    const context=historyIntent.capture();if(!recordedInspection?.ownsWorkspaceSource(source))throw Object.assign(Error('Original recorded source is unavailable.'),{name:'UnpreparableInputError'});const id=source?.id,genome=source?.state?.genome,chrom=source?.state?.chrom,start=source?.state?.start,sequence=source?.state?.sequence,revision=source?.state?.sequenceRevision?.id;
    return()=>{if(!ownsDispatch()||!context())return false;if(readOnly&&Number.isSafeInteger(replayRevision))return true;const live=readRecordedWorkspace();return recordedInspection.ownsWorkspaceSource(live)&&live?.id===id&&live.state?.genome===genome&&live.state?.chrom===chrom&&live.state?.start===start&&live.state?.sequence===sequence&&live.state?.sequenceRevision?.id===revision;};
  }
  function refuseAdmitted(error){if(ownsInspectionCommand())setAdmissionStatus({owner:dispatchOwner,status:{phase:'refused',reason:error?.message||'The original source is unavailable.'}});return false;}
  async function inspectAdmittedSaved(row,index){if(!ownsInspectionCommand()||!admittedCoordinator)return false;try{const source=readRecordedWorkspace();const accepted=acceptAdmitted(await(readOnly&&Number.isSafeInteger(replayRevision)?admittedCoordinator.openHistory(source,replayRevision,index,recordedSourceIntent(source)):admittedCoordinator.openSaved(row,source,recordedSourceIntent(source))));if(accepted)rememberSavedInspection(row);return accepted;}catch(error){return refuseAdmitted(error);}}
  async function inspectAdmittedRecovered({runId,inspectionCurrent}){if(!ownsInspectionCommand()||!admittedCoordinator)return false;try{const accepted=acceptAdmitted(await admittedCoordinator.openRecovered(runId,inspectionCurrent));if(accepted)workspaceFieldStore.set(resumeEntry,null);return accepted;}catch(error){return refuseAdmitted(error);}}
  const returnFocus=useRecordedReturnFocus({owner:dispatchOwner,policy:inspectionPolicy,source:state,inspection:currentInspection,isCurrent:ownsInspectionCommand,readInspection:()=>workspaceFieldStore.value(inspectionEntry),sourceCurrent:()=>{if(!recordedInspection||readOnly&&Number.isSafeInteger(replayRevision))return true;const live=readRecordedWorkspace();return recordedInspection.ownsWorkspaceSource(live)&&live?.id===workspaceId&&live.state?.genome===state.genome&&live.state?.chrom===state.chrom&&live.state?.start===state.start&&live.state?.sequence===state.sequence&&live.state?.sequenceRevision?.id===state.sequenceRevision?.id;}});
  function returnToDraft(){if(!ownsInspectionCommand())return;workspaceFieldStore.set(resumeEntry,null);if(admittedCoordinator){if(ownsDispatch()&&workspaceFieldStore.value(inspectionEntry)===currentInspection){admittedCoordinator.returnToDraft();inspectionReceipt.current=null;inspectionValue.current=null;returnFocus.restore(currentInspection);}return;}const receipt=inspectionReceipt.current;if(ownsDispatch()&&workspaceFieldStore.value(inspectionEntry)===currentInspection&&receipt&&workspaceFieldStore.receiptCurrent(receipt)){workspaceFieldStore.set(inspectionEntry,null);inspectionReceipt.current=null;inspectionValue.current=null;returnFocus.restore(currentInspection);}}
  useLayoutEffect(()=>()=>{const value=inspectionValue.current;if(value?.owner===dispatchOwner)workspaceFieldStore.releaseTransient(inspectionEntry,value);inspectionReceipt.current=null;inspectionValue.current=null;},[dispatchOwner,inspectionEntry]);
  function inspectRecorded(record){
    if(ownedInspectionRequired||!ownsInspectionCommand())return false;
    try{
      const value={owner:dispatchOwner,recordId:record.id??record.manifest?.id??null,kind:record.kind,input:JSON.stringify(record.input,null,record.spacing??2),result:record.result,resultInput:record.resultInput??record.input,manifest:record.manifest??null,source:analysisResultSource(record.manifest)};
      JSON.stringify(value); // Fail before publishing if an original is not serializable.
      inspectionReceipt.current=workspaceFieldStore.setWithReceipt(inspectionEntry,value);
      if(inspectionReceipt.current){inspectionValue.current=value;rememberSavedInspection(record);}
      return !!inspectionReceipt.current;
    }catch(error){onError?.('Recorded inspection could not be opened. Current draft and previous inspection were retained. '+error.message);return false;}
  }
  const ownsDisplayedRun=()=>ownsDispatch()&&workspaceFieldStore.value(inspectionEntry)===currentInspection;
  const kind=currentInspection?.kind||draftKind;
  const field = (key, value) => useWorkspaceToolField(workspaceId,panelScope,draftKind,key,value);
  const [historicalId]=field('historicalId',null);
  const historical=historicalToolSnapshot(state.analyses,draftKind,historicalId);
  const historicalInputAvailable=currentInspection?currentInspection.resultInput!=null:!!historical.record&&(historical.record.input!=null||historical.record.manifest?.inputs!=null);
  const [storedInput, setInput] = field('input', JSON.stringify(examples[draftKind], null, 2)),
    [storedResult, setResult] = field('result', null),
    [storedResultInput, setResultInput] = field('resultInput', null),
    [storedResultSource, setResultSource] = field('resultSource', null),
    [storedManifest,setRunManifest]=field('runManifest', null),
    [storedInspecting, setInspecting] = field('inspecting', false),
    [obsoleteBusy, retireBusy] = field('busy', false),
    [showModel, setShowModel] = useState(false);
  const inspecting=storedInspecting||!!currentInspection;
  const [flight,setFlight]=useState(null),busy=flight?.owner===dispatchOwner&&flight.busy===true;
  const setBusy=value=>{if(ownsDispatch())setFlight(previous=>ownsDispatch()?{owner:dispatchOwner,busy:value}:previous);};
  useLayoutEffect(()=>{if(ownsDispatch()&&obsoleteBusy)retireBusy(false);},[dispatchOwner]);
  const [ancestryPanel,setAncestryPanel]=field('ancestryPanel',null);
  const [ancestrySample,setAncestrySample]=field('ancestrySample','');
  const [classifierRead,setClassifierRead]=useState(null),[classifierRetry,setClassifierRetry]=useState(0);
  const classifierReadOwner=useMemo(()=>({}),[workspaceId,panelScope,draftKind,readOnly,replayRevision]),committedClassifierRead=useRef(null),classifierRequest=useRef(null);
  useLayoutEffect(()=>{committedClassifierRead.current=classifierReadOwner;return()=>{if(committedClassifierRead.current===classifierReadOwner)committedClassifierRead.current=null;};},[classifierReadOwner]);
  const currentClassifierRead=classifierRead?.owner===classifierReadOwner?classifierRead:null;
  const classifierMetadata=currentClassifierRead?.status==='ready'?currentClassifierRead.metadata:null,classifierError=currentClassifierRead?.status==='failed'?currentClassifierRead.error:'';
  function retryClassifierMetadata(){
    const request=classifierRequest.current;
    if(readOnly||draftKind!=='ancestry-classifier'||committedClassifierRead.current!==classifierReadOwner||request!==currentClassifierRead?.request||request?.status!=='failed')return;
    request.status='retired';setClassifierRead({owner:classifierReadOwner,status:'pending'});setClassifierRetry(value=>value+1);
  }
  const classifierChoice=useRef(0),classifierScope=useRef(null);
  useLayoutEffect(()=>{classifierScope.current=JSON.stringify([workspaceId,panelScope,draftKind,readOnly]);return()=>{classifierScope.current=null;classifierChoice.current++;};},[workspaceId,panelScope,draftKind,readOnly]);
  useEffect(()=>{
    if(readOnly||draftKind!=='ancestry-classifier')return;
    const request={owner:classifierReadOwner,status:'pending'};classifierRequest.current=request;
    const current=()=>committedClassifierRead.current===classifierReadOwner&&classifierRequest.current===request&&request.status==='pending';
    setClassifierRead({owner:classifierReadOwner,status:'pending',request});
    api('/ancestry/classifier').then(metadata=>{if(current()){request.status='ready';setClassifierRead({owner:classifierReadOwner,status:'ready',request,metadata});}}).catch(error=>{if(current()){request.status='failed';setClassifierRead({owner:classifierReadOwner,status:'failed',request,error:error.message});}});
    return()=>{request.status='retired';if(classifierRequest.current===request)classifierRequest.current=null;};
  },[classifierReadOwner,classifierRetry]);
  const ancestryData=useMemo(()=>collectImportedVariants(importedSourceTracks,state.overlays||{}),[importedSourceTracks,state.overlays]);
  const [compactGenotypeSnapshot,setCompactGenotypePreparation]=useState(null);
  const hasCompactGenotypes=importedSourceTracks.some(track=>track.vcfDataset&&state.overlays?.[track.id]!==false&&state.overlays?.[track.kind]!==false&&track.enabled!==false&&track.visible!==false);
  const declaredPanelKey=useMemo(()=>JSON.stringify(ancestryPanel),[ancestryPanel]);
  const compactRequestKey=JSON.stringify([workspaceId,panelScope,readOnly,draftKind,ancestrySample,classifierMetadata?.model,declaredPanelKey,importedSourceTracks.map(track=>[track.id,track.sourceVersion,track.vcfDataset?.sourceSha256,track.vcfDataset?.context,track.vcfDataset?.parserVersion,track.enabled!==false,track.visible!==false,state.overlays?.[track.id]!==false,state.overlays?.[track.kind]!==false])]);
  const classifierPreparationKeyRef=useRef(compactRequestKey);
  useLayoutEffect(()=>{classifierPreparationKeyRef.current=compactRequestKey;},[compactRequestKey]);
  const compactGenotypePreparation=compactGenotypeSnapshot?.key===compactRequestKey?compactGenotypeSnapshot.result:{status:'pending',reason:'Checking the current selected sample and immutable source…',input:null};
  useEffect(()=>{
    if(readOnly||!hasCompactGenotypes||!ancestrySample||draftKind!=='ancestry-classifier'&&draftKind!=='ancestry')return;
    if(draftKind==='ancestry-classifier'&&!classifierMetadata||draftKind==='ancestry'&&!ancestryPanel)return;
    const controller=new AbortController();let cancelled=false;
    vcfSourceWork('genotypes',{input:{tracks:importedSourceTracks,overlays:state.overlays,metadata:draftKind==='ancestry-classifier'?classifierMetadata:null,panel:ancestryPanel,sample:ancestrySample}},{signal:controller.signal}).then(result=>{if(!cancelled)setCompactGenotypePreparation({key:compactRequestKey,result});}).catch(error=>{if(!cancelled)setCompactGenotypePreparation({key:compactRequestKey,result:{status:'UNKNOWN',reason:error.message,input:null}});});
    return()=>{cancelled=true;controller.abort();};
  },[compactRequestKey]);
  const ancestryPreparation=useMemo(()=>{
    if(draftKind!=='ancestry'||!ancestryPanel)return null;
    if(hasCompactGenotypes)return compactGenotypePreparation;
    try{return prepareAncestryInput(ancestryData.records,ancestryPanel,ancestrySample);}catch(error){return {status:'unresolved',reason:error.message,input:null};}
  },[draftKind,ancestryPanel,ancestrySample,ancestryData,hasCompactGenotypes,compactGenotypePreparation]);
  const classifierPreparation=useMemo(()=>draftKind==='ancestry-classifier'&&classifierMetadata?(hasCompactGenotypes?compactGenotypePreparation:prepareClassifierInput(ancestryData.records,classifierMetadata,ancestrySample)):null,[draftKind,classifierMetadata,ancestryData,ancestrySample,hasCompactGenotypes,compactGenotypePreparation]);
  const input=currentInspection?currentInspection.input:readOnly?JSON.stringify(historical.input,null,2):storedInput,result=currentInspection?currentInspection.result:readOnly?historical.result:storedResult,
    resultInput=currentInspection?currentInspection.resultInput:readOnly?historical.input:storedResultInput,resultSource=currentInspection?currentInspection.source:readOnly?historical.source:storedResultSource,
    runManifest=currentInspection?currentInspection.manifest:readOnly?historical.manifest:storedManifest;
  const readableSelection=readableSelectedRows(result?.selected,kind);
  const preparationInput=readOnly?JSON.stringify(historical.input,null,2):storedInput;
  const preparationModel=useMemo(()=>{try{return JSON.parse(preparationInput);}catch{return null;}},[preparationInput]);
  const historyIntent=useHistoryInspectionIntent([annotationUserId,workspaceId,panelScope,kind,kindIntent,readOnly,mutationsAllowed,input,state.genome,state.chrom,state.start,state.sequence,state.sequenceRevision?.id],notifyInputIntent,[annotationUserId,workspaceId,panelScope,kind,kindIntent,readOnly,mutationsAllowed]);
  const exampleSlot=useRef(null),exampleLatest=useRef(null),[exampleReview,setExampleReview]=useState(null),[exampleFailure,setExampleFailure]=useState(null);
  const onInputIntent=(...args)=>{admittedCoordinator?.cancelPending();if(exampleSlot.current){exampleSlot.current=null;setExampleReview(null);}return historyIntent.invalidate(...args);};
  const emptyGuidance=toolRunEmptyState({run:runManifest,busy,result,readOnly,hasHistory:!!workspaceId});
  const originalStatusMessage=useOriginalToolRunStatus({actorId:annotationUserId,workspaceId,action:'optimization',provider:'local-optimizer',manifest:runManifest,readOnly:readOnly||!!currentInspection,busy,monitored:useWorkspaceJobs(workspaceId),request:api,captureOwner:historyIntent.captureOwner,setManifest:setRunManifest});
  const recordedQualityReview=useMemo(()=>classifierQualityReview(result?.qualityReview),[result]);
  const activeTool=useRef(null);if(!activeTool.current)activeTool.current=createToolOwnerGuard(null);activeTool.current.owner=JSON.stringify([workspaceId,kind]);
  useEffect(()=>{activeTool.current.mount();return()=>activeTool.current.unmount();},[]);
  const primerFieldOwner=useMemo(()=>({}),[workspaceId,panelScope,draftKind,annotationUserId,readOnly,mutationsAllowed]);
  const primerSourceContext={genome:state.genome,chrom:state.chrom,start:state.start,source:state.source,sourceVersion:declaredSourceVersion(state),sequenceRevision:state.sequenceRevision?.id??null,workingSequence:state.sequence,selection,strand:state.view?.strand??'+'};
  const fragmentBuffer=useOptimizerFragmentBuffer({workspaceId,panelScope,kind:draftKind,input:storedInput,userId:annotationUserId,epoch:actorEpoch,sourceContext:primerSourceContext,enabled:!mutationBlocked});
  const draftBinding = useAnalysisBinding({workspaceId, kind:draftKind, state, selection, input:storedInput, setInput, transcript, scope:panelScope,enabled: !readOnly,primerPresentation:{writer:setInput,owner:primerFieldOwner,sourceContext:primerSourceContext,fragments:fragmentBuffer}});
  const draftWritable=()=>ownsDispatch()&&!workspaceFieldStore.value(inspectionEntry);
  const binding={...draftBinding,edit:(...args)=>{if(draftWritable())return draftBinding.edit(...args);},link:(...args)=>{if(draftWritable())return draftBinding.link(...args);},linkFields:(...args)=>{if(draftWritable())return draftBinding.linkFields(...args);}};
  const preparationInputOwner=useMemo(()=>({}),[primerFieldOwner,state.sequence,state.genome,state.chrom,state.start,state.source,state.sequenceRevision,selection?.start,selection?.end]);
  const optimizerInputScope=useOptimizerInputScope({workspaceId,panelScope,kind:draftKind,input:storedInput,userId:annotationUserId,enabled:!mutationBlocked&&!busy&&!binding.preparing,owner:preparationInputOwner,epoch:actorEpoch});
  const pendingEdits=useOptimizerPendingEdits(optimizerInputScope.owner,optimizerInputScope.isCurrent);
  async function updatePreparationInputs(text,isCurrent,metadata){
    if(!draftWritable()||!optimizerInputScope.isCurrent()||isCurrent()!==true)return;
    try{const notified=onInputIntent?.();if(notified&&typeof notified.then==='function')await notified;}
    catch{if(draftWritable()&&optimizerInputScope.isCurrent()&&isCurrent()===true)onError?.('Optimizer input update was not confirmed. Original input was retained.');return;}
    if(!draftWritable()||!optimizerInputScope.isCurrent()||isCurrent()!==true)return;
    classifierChoice.current++;importJson.invalidate();binding.edit(text,false,metadata);
  }
  const importJson=useScopedFileImport({scope:JSON.stringify([workspaceId,panelScope,kind]),readOnly:readOnly||!!currentInspection,isOwnerCurrent:()=>draftWritable()&&activeTool.current.matches(JSON.stringify([workspaceId,kind])),onImport:text=>binding.edit(text,true),onError});
  const importAncestryPanel=useScopedFileImport({scope:JSON.stringify([workspaceId,panelScope,kind,'ancestry-panel']),readOnly:readOnly||!!currentInspection,isOwnerCurrent:()=>draftWritable()&&activeTool.current.matches(JSON.stringify([workspaceId,kind])),maxBytes:2_000_000,maxBytesError:'Reference panel exceeds 2 MB.',parse:text=>validateAncestryPanel(JSON.parse(text)),onImport:(_text,panel)=>setAncestryPanel(panel),onError});
  const [authorization, setAuthorization] = useState({trigger:'user'});
  const policyInput=useMemo(()=>{try{const parsed=JSON.parse(input);if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))return {kind,input:parsed};}catch{/* Keep invalid draft editable. */}return null;},[input,kind]);
  const classifierReadiness=useMemo(()=>kind==='ancestry-classifier'&&classifierMetadata?classifierGenotypeQC(policyInput?.input,classifierMetadata):null,[kind,classifierMetadata,policyInput]);
  const verifiedSourceForDisplay=useMemo(()=>verifiedOptimizationSource(kind,policyInput?.input,state),[kind,policyInput,state.sequence,state.reference,state.genome,state.chrom,state.start,state.sequenceRevision,state.draftMappingUnknown,declaredSourceVersion(state)]);
  const change = (k) => {
    if(!ownsDisplayedRun()||k===kind)return;
    onInputIntent?.();
    importJson.invalidate();importAncestryPanel.invalidate();
    classifierChoice.current++;
    if(currentInspection)returnToDraft();
    setKind(k);
  };
  const exampleOwner=useMemo(()=>({}),[dispatchOwner,input,mutationBlocked,busy,inspecting,state.genome,state.chrom,state.start,state.sequence,state.reference,state.source,declaredSourceVersion(state),state.sequenceRevision?.id]);
  const committedExample=useRef(null);
  const exampleInputEntry=useMemo(()=>acquireToolField(workspaceFieldStore,workspaceId,panelScope,draftKind,'input',storedInput).entry,[dispatchOwner]);
  useInsertionEffect(()=>{committedExample.current=exampleOwner;return()=>{if(committedExample.current===exampleOwner){committedExample.current=null;exampleSlot.current=null;exampleLatest.current=null;}};},[exampleOwner]);
  useLayoutEffect(()=>{if(exampleReview?.owner!==exampleOwner)setExampleReview(null);},[exampleOwner]);
  const exampleCurrent=()=>ownsDispatch()&&!mutationBlocked&&!busy&&!inspecting&&committedExample.current===exampleOwner&&workspaceFieldStore.value(exampleInputEntry)===input;
  function requestExample(){if(!exampleCurrent())return;const request={owner:exampleOwner,current:historyIntent.capture(),receipt:workspaceFieldStore.receipt(exampleInputEntry)};exampleSlot.current=request;exampleLatest.current=request;setExampleFailure(null);setExampleReview(request);}
  function cancelExample(request){if(!exampleCurrent()||exampleSlot.current!==request)return;exampleSlot.current=null;exampleLatest.current=null;setExampleReview(null);}
  async function confirmExample(request){
    if(!exampleCurrent()||exampleSlot.current!==request||!request.current()||!workspaceFieldStore.receiptCurrent(request.receipt))return;
    exampleSlot.current=null;setExampleReview(null);
    try{
      const notification=onInputIntent?.();
      if(notification&&typeof notification.then==='function')await notification;
    }catch{
      if(exampleCurrent()&&exampleLatest.current===request&&workspaceFieldStore.receiptCurrent(request.receipt))setExampleFailure({owner:exampleOwner,message:'Example replacement was not confirmed because input notification failed. Original input was retained.'});
      return;
    }
    if(!exampleCurrent()||exampleLatest.current!==request||!workspaceFieldStore.receiptCurrent(request.receipt))return;
    classifierChoice.current++;importJson.invalidate();binding.invalidatePrimerPresentation();
    if(!exampleCurrent()||exampleLatest.current!==request||!workspaceFieldStore.receiptCurrent(request.receipt))return;
    if(kind==='population-crispr'){setInspecting(false);binding.edit(JSON.stringify(syntheticPopulationExample(examples[kind]),null,2),true);}
    else writeWorkspaceToolUserDraft(setInput,JSON.stringify(examples[kind],null,2));
  }
  const openSequenceCapability=optimizerOpenSequenceCapability({kind:draftKind,readOnly,selection,sequenceLength:state.sequence.length,transcript});
  async function run() {
    if (!ownsDispatch() || workspaceFieldStore.value(inspectionEntry) || mutationBlocked || busy || binding.preparing) return;
    if(kind==='codon'&&!codonEligibility.available){onError(codonEligibility.reason);return;}
    if(kind==='population-crispr'&&!binding.populationReadiness?.ready){onError(binding.populationReadiness?.reason||'Review cohort compatibility before running population CRISPR.');return;}
    if(kind==='ancestry-classifier'&&classifierReadiness?.status!=='prepared'){onError(classifierReadiness?.reason||classifierError||'Wait for the declared classifier and prepare compatible genotypes.');return;}
    const canSubmit=capturePermission();
    if(!canSubmit())return;
    let data;
    try{data=JSON.parse(input);if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Input root is not an object.');}
    catch{onError('Finish a complete JSON input object before running optimization. The current draft and previous result are retained.');return;}
    let manifest=null,completed=null,dispatched=false;
    if(unresolvedRunBlocksSubmission(runManifest,data))return;
    const presentation=onInputIntent?.();
    const presentationCurrent=historyIntent.capture();
    const ownsPresentation=()=>ownsDispatch()&&presentationCurrent();
    const ownerCurrent=historyIntent.captureOwner();
    const settleStatus=observed=>{if(ownerCurrent()&&manifest?.id===observed?.id)setRunManifest(current=>ownerCurrent()?settleOriginalTerminalStatus(current,observed):current);};
    setBusy(true);
    setResult(null);
    setRunManifest(null);
    try {
      const synthetic=kind==='population-crispr'&&isSyntheticPopulation(data),sourceLinked=verifiedOptimizationSource(kind,data,state),
        source = !sourceLinked?null:{ genome: state.genome, chrom: state.chrom, start: state.start, sequence: state.sequence, reference: state.reference, source: state.source };
      const capturedState=sourceLinked&&!synthetic?structuredClone(state):null;
      const invocation=workspaceId?captureOptimizationInvocation({workspaceId,workspaceRevision,state:capturedState,historyToken,sourceLinked:sourceLinked&&!synthetic}):null;
      if(workspaceId){
        const existing=await findOutstandingAnalysis({workspaceId,action:'optimization',provider:'local-optimizer',module:kind,input:data,readSummaries:()=>api(`/workspaces/${workspaceId}/computation-policies`),readRun:id=>api(`/workspaces/${workspaceId}/computation-runs/${id}`)});
        if(existing){if(ownsPresentation()){setRunManifest(existing);setResult(existing.output||null);setResultInput(existing.inputs);setResultSource(analysisResultSource(existing));}return;}
      }
      manifest=await createAnalysisRun({module:kind,input:data,state:capturedState,workspaceId,invocation,ownership:binding.ownership,scope:sourceLinked&&!synthetic?'sequence':'scenario',valueKind:synthetic?'simulated':'predicted',outputType:kind==='motif'?'interval':kind==='codon'?'proposed-sequence':'table'});
      if(!ownsDispatch()||!canSubmit()||!ownerCurrent())return;
      if(ownsPresentation())setRunManifest(manifest);
      dispatched=true;
      const operation = api("/optimize/" + kind, {...data,...(workspaceId?{computation:{...authorization,workspaceId,requestId:manifest.id,invocation}}:{})});
      if(workspaceId)workspaceJobs.refresh(workspaceId);
      const r = await operation;
      completed=finishRemoteAnalysisRun(manifest,analysisExecutionStatus(r),r,{solver:r.solver||null,feasible:r.feasible??null,objectiveValue:r.objective??null});
      if(ownsPresentation()){
        setRunManifest(completed);setResultInput(data);setResultSource(source);setResult(r);
        if(activeTool.current.matches(JSON.stringify([workspaceId,kind])))onInspectRun?.(completed,r);
      }else settleStatus(completed);
      await onRecord("analysis", { kind, input: data, result: r,manifest:completed }, workspaceId);
    } catch (e) {
      const recovered=completed?{...completed,recordingError:e.message}:await reconcileAnalysisFailure({run:manifest,error:e,dispatched,action:'optimization',readRun:id=>api(`/workspaces/${workspaceId}/computation-runs/${id}`)});
      if(ownsPresentation())setRunManifest(recovered);else settleStatus(recovered);
      if(ownsPresentation()&&!completed&&recovered?.reconciliation==='durable-ledger'){
        setResult(recovered.output||null);setResultInput(recovered.inputs);
        setResultSource(analysisResultSource(recovered));
        if(recovered.status==='completed'&&recovered.output&&activeTool.current.matches(JSON.stringify([workspaceId,kind])))onInspectRun?.(recovered,recovered.output);
      }
      if(ownsPresentation()&&activeTool.current.matches(JSON.stringify([workspaceId,kind])))onError(e.message,presentation);
    } finally {
      setBusy(false);
      if(ownsDispatch()&&workspaceId)workspaceJobs.refresh(workspaceId);
    }
  }
  async function useClassifierGenotypes(){
    if(!draftWritable()||readOnly||draftKind!=='ancestry-classifier'||classifierPreparation?.status!=='prepared')return;
    const scope=classifierScope.current,choice=++classifierChoice.current,requestKey=compactRequestKey;
    try{
      const compact=classifierPreparation.compactInput||await packClassifierInput(classifierPreparation.input,classifierMetadata);
      if(!draftWritable()||classifierScope.current!==scope||choice!==classifierChoice.current||classifierPreparationKeyRef.current!==requestKey)return;
      importJson.invalidate();importAncestryPanel.invalidate();setInspecting(false);binding.edit(JSON.stringify(compact),true);
    }catch(error){if(draftWritable()&&classifierScope.current===scope&&choice===classifierChoice.current&&classifierPreparationKeyRef.current===requestKey)onError(error.message);}
  }
  async function useRegion() {
    if(!draftWritable()||!openSequenceCapability.available)return;
    onInputIntent?.();
    importJson.invalidate();
    try {
      const parsed=JSON.parse(preparationInput);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error('Finish a JSON input object before linking the open sequence.');
      let fields;
      if(['crispr','minimal-guides','multiplex-crispr','population-crispr'].includes(draftKind))fields=draftKind==='population-crispr'?['targets','candidates','populationGuideContext']:['targets','candidates'];
      else if(['primer','multiplex-pcr'].includes(draftKind)){
        if(!Number.isSafeInteger(selection?.start)||!Number.isSafeInteger(selection?.end)||selection.start<0||selection.end<=selection.start||selection.end>state.sequence.length)throw new Error('Select the intended exact primer target first.');
        fields=['sequence','targets','candidates'];
      }else if(draftKind==='motif')fields=['sequence'];
      else if(draftKind==='codon'){
        if(transcript?.status!=='ready'||!transcript.cds)throw new Error('Select a complete annotated coding transcript, or supply an explicit CDS/protein interpretation in JSON. Arbitrary genomic bases are not assumed to be a CDS.');
        fields=['sequence','protein','codonSourceContext'];
      }else throw new Error('This tool needs structured biological inputs. Edit the example or import a JSON file.');
      binding.linkFields(fields);setInspecting(false);
    } catch (e) {
      onError(e.message);
    }
  }
  const currentInput=useMemo(()=>{try{return JSON.parse(input);}catch{return null;}},[input]);
  const codonEligibility=useMemo(()=>codonOptimizerEligibility(currentInput),[currentInput]);
  const preparationPresentation=useMemo(()=>optimizerPreparationPresentation(draftKind,preparationModel),[draftKind,preparationModel]);
  const currency=analysisCurrency(runManifest,state,currentInput);
  return (
    <section className="optimization">
      {!readOnly&&!mutationsAllowed&&<p role="status" aria-label="Live project permissions">Read-only shared project: use an editable copy to run or save analyses. Inspection and exports remain available.</p>}
      <ToolDraftStatus workspaceId={workspaceId} />
      {currentInspection&&<section aria-label="Recorded run inspection"><p>Inspecting original recorded input and output. Your current draft is retained.</p><button type="button" onClick={returnToDraft}>Return to current draft</button><button type="button" disabled={recordedDownloads.waiting} onClick={()=>{if(ownedInspectionRequired)return recordedDownloads.exportRecorded(currentInspection,recordedInspection,'input','biolens-'+kind+'-input.json');if(ownsDispatch()&&workspaceFieldStore.value(inspectionEntry)===currentInspection)download('biolens-'+kind+'-input.json',input);}}>Export original run input</button></section>}
      {recordedDownloads.waiting&&<p role="status">Preparing download.</p>}
      <div className="section-title">
        <div>
          <span className="eyebrow">COMPUTATIONAL DESIGN</span>
          <h2>Optimization studio</h2>
          <p>
            Explicit constraints. Reproducible inputs. Inspectable solutions.
          </p>
        </div>
        <span className="chip">
          <FlaskConical size={14} /> HiGHS + graph & dynamic programming
        </span>
      </div>
      <div className="tool-strip">
        {tools.map(([id, label]) => (
          <button
            key={id}
            disabled={busy&&!currentInspection}
            className={kind === id ? "active" : ""}
            onClick={() => change(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="studio-grid">
        <div className="studio-input"><fieldset className="tool-preparation" hidden={!!currentInspection} disabled={!!currentInspection} style={{border:0,padding:0,margin:0,minWidth:0}}>
          <div className="panel-header">
            <h3>{tools.find((t) => t[0] === draftKind)[1]}</h3>
            <button
              className="text-button"
              disabled={mutationBlocked||busy} onClick={requestExample}
            >
              Replace with example
            </button>
          </div>
          <p>{tools.find((t) => t[0] === draftKind)[2]}</p>
          <section aria-label="Mode preparation checklist"><h4>Review this mode's inputs</h4>
            <p>{preparationPresentation.status==='incomplete'?'Finish an editable JSON object; incomplete text is retained.':'Input presence only — values and biological suitability have not been validated.'}</p>
            <ul>{preparationPresentation.rows.map(row=><li key={row.key}>{row.key}: {row.status}</li>)}</ul>
            <p>{preparationPresentation.guidance}</p><small>{preparationPresentation.scope}</small>
          </section>
          {['ancestry-classifier','ancestry'].includes(draftKind)&&<AncestryInputReview kind={draftKind} input={preparationModel}/>}
          {exampleFailure?.owner===exampleOwner&&<p role="status">{exampleFailure.message}</p>}
          {exampleReview?.owner===exampleOwner&&exampleReview.current()&&workspaceFieldStore.receiptCurrent(exampleReview.receipt)&&<section aria-label="Example replacement review"><h4>Replace current input?</h4>
            <p>{draftKind==='ancestry-classifier'?'This is an empty declared-model preparation configuration, not a synthetic person.':'This is a synthetic/demo example, not measured biological data.'} Confirmation replaces the entire current input, including manual/imported fields and unknown JSON. No solver runs.</p>
            <button type="button" disabled={recordedDownloads.waiting} onClick={()=>{const request=exampleReview,current=()=>exampleCurrent()&&exampleSlot.current===request&&request.current()&&workspaceFieldStore.receiptCurrent(request.receipt);if(!current())return;if(ownedInspectionRequired)return recordedDownloads.exportEditable({workspaceId,panel:'optimization',kind:draftKind,receipt:request.receipt,publisher:recordedInspection,isInputCurrent:current});download('biolens-'+draftKind+'-input.json',input);}}>Export input before replacement</button>
            <button type="button" onClick={()=>cancelExample(exampleReview)}>Cancel replacement</button>
            <button type="button" onClick={()=>confirmExample(exampleReview)}>Confirm replacement</button>
          </section>}
          {draftKind==='ancestry-classifier'&&!readOnly&&<fieldset><legend>Validated genetic ancestry classifier</legend>
            <p>Local categorical reference-group prediction from imported GRCh37 genotypes. Classifier confidence is not ancestry percentages, admixture, ethnicity or genealogy. No external DNA upload; no user training required.</p>
            <p role="status">{classifierError?`Classifier unavailable: ${classifierError}`:classifierMetadata?`${classifierMetadata.model.id} v${classifierMetadata.model.version} · ${classifierMetadata.markers.length} declared GRCh37 markers · minimum 90% complete calls`:'Loading declared classifier metadata…'}</p>
            {currentClassifierRead?.status==='failed'&&<button type="button" onClick={retryClassifierMetadata}>Retry classifier metadata</button>}
            {classifierMetadata&&<small>{classifierMetadata.validationScope} Model SHA256 {classifierMetadata.model.artifactSha256}</small>}
            <label>Classifier genotype sample <select value={ancestryData.samples.includes(ancestrySample)?ancestrySample:''} onChange={event=>{if(!draftWritable())return;onInputIntent?.();classifierChoice.current++;setAncestrySample(event.target.value);}}><option value="">Choose an imported sample</option>{ancestryData.samples.map(sample=><option key={sample} value={sample}>{sample}</option>)}</select></label>
            <p>{ancestryData.recordCount??ancestryData.records.length} enabled imported genotype records across the imported dataset, not just the viewport. Reference DNA alone cannot establish personal ancestry. Variant-only VCFs without explicit reference-homozygous panel calls may yield UNKNOWN: missing calls are never imputed as zero.</p>
            <p role="status" aria-label="Classifier genotype preparation">{classifierPreparation?.status==='prepared'?`${classifierPreparation.qc.matchedMarkers} allele-aligned markers; ${(classifierPreparation.qc.callRate*100).toFixed(1)}% complete genotype calls.`:classifierPreparation?.reason||'Import GRCh37 VCF and explicitly select a sample.'}</p>
            {!!classifierPreparation?.excluded?.length&&<details><summary>Classifier genotype quality review ({(classifierPreparation.excludedCount??classifierPreparation.excluded.length)} excluded)</summary><ul>{classifierPreparation.excluded.slice(0,10).map((item,index)=><li key={index}>{String(item.id??'unidentified record')}: {item.reason}</li>)}</ul>{classifierPreparation.excluded.length>10&&<p>Preview limited to 10 records. Preparation retains full exclusion counts, reason summaries and an immutable exclusion digest in the compact input.</p>}</details>}
            <button disabled={busy||classifierPreparation?.status!=='prepared'} onClick={useClassifierGenotypes}>Use recognized classifier genotypes</button>
            {classifierReadiness&&<p role="status" aria-label="Classifier run readiness">{classifierReadiness.status==='prepared'?'Exact declared model input prepared. Running remains an explicit action.':classifierReadiness.reason}</p>}
          </fieldset>}
          {draftKind==='ancestry'&&!readOnly&&<fieldset><legend>Recognized genotype data</legend>
            <p>{ancestryData.recordCount??ancestryData.records.length} enabled imported genotype records; {ancestryData.samples.length} samples recognized. Import VCF through Data import to make your genotypes available here.</p>
            <label>Genotype sample <select value={ancestryData.samples.includes(ancestrySample)?ancestrySample:''} onChange={event=>{if(draftWritable())setAncestrySample(event.target.value);}}><option value="">Choose a sample</option>{ancestryData.samples.map(sample=><option key={sample} value={sample}>{sample}</option>)}</select></label>
            <label className="button">Import reference frequency panel<input type="file" accept=".json,application/json" hidden disabled={readOnly} onChange={event=>{if(!draftWritable())return;const pending=importAncestryPanel(event);event.target.value='';return pending;}}/></label>
            <p>{ancestryPanel?`${ancestryPanel.id} v${ancestryPanel.version} · ${ancestryPanel.assembly} · ${ancestryPanel.source}`:'Choose a declared allele-frequency panel. Genome reference DNA alone does not supply personal ancestry.'}</p>
            <details><summary>Reference panel format</summary><pre>{JSON.stringify({schema:'biolens-ancestry-panel/1',id:'your-panel',version:'1',assembly:'hg38',source:'Declared dataset and frequency method',markerPolicy:'Declared independent-marker pruning and QC method',markers:[{id:'marker-1',chrom:'chr1',start:100,reference:'A',alternate:'G'}],populations:[{name:'Population A',frequencies:{'marker-1':0.2}},{name:'Population B',frequencies:{'marker-1':0.8}}]},null,2)}</pre><p>Coordinates are zero-based; frequencies count the declared ALT allele. Use representative, independently pruned markers. The illustrated structure is not a validated reference panel.</p></details>
            {ancestryPreparation&&<p role="status">{ancestryPreparation.input?`${ancestryPreparation.matched.length} matched markers; ${ancestryPreparation.excluded.length} excluded records. Prepared population likelihood, not admixture percentages.`:ancestryPreparation.reason}</p>}
            {!!ancestryPreparation?.excluded?.length&&<details><summary>Genotype quality review</summary><ul>{ancestryPreparation.excluded.slice(0,100).map((item,index)=><li key={index}>{item.id}: {item.reason}</li>)}</ul>{ancestryPreparation.excluded.length>100&&<p>Additional exclusions are counted in preparation provenance.</p>}</details>}
            <button disabled={busy||!ancestryPreparation?.input} onClick={()=>{classifierChoice.current++;importJson.invalidate();importAncestryPanel.invalidate();setInspecting(false);binding.edit(JSON.stringify(ancestryPreparation.input,null,2),true);}}>Use recognized genotypes and panel</button>
            <p>Review the prepared model before running. Automatic recognition does not infer a sample, flip alleles, estimate admixture, or submit a run.</p>
          </fieldset>}
          <p role="status">{binding.status}</p>
          {draftKind==='population-crispr'&&!readOnly&&<><p role="status" aria-label="Population compatibility readiness">{binding.populationReadiness?.reason}</p>{isSyntheticPopulation(policyInput?.input)&&<p role="status">Declared synthetic population example: simulated compatibility and scores, not genomic placement or measured efficacy. The full dataset is pinned.</p>}<button disabled={mutationBlocked||busy||binding.preparing} onClick={()=>{if(!mutationBlocked&&!busy&&!binding.preparing)binding.reviewPopulation();}}>Confirm compatibility maps for these exact guides</button></>}
          <small>Field ownership: {Object.entries(binding.ownership).map(([key, owner]) => `${key}: ${owner}`).join('; ') || 'example defaults'}. Source: {draftKind==='population-crispr'&&isSyntheticPopulation(policyInput?.input)?'declared synthetic dataset (not working DNA)':!verifiedSourceForDisplay?'detached scientific dataset; no verified workspace source':`${state.genome} / ${state.chrom}, working revision ${state.sequenceRevision?.id || 'initial'}`}.</small>
          <div className="inline-actions">
            <button disabled={recordedDownloads.waiting||readOnly&&!historicalInputAvailable} onClick={()=>{if(!ownsDispatch()||readOnly&&!historicalInputAvailable)return;if(ownedInspectionRequired&&currentInspection)return recordedDownloads.exportRecorded(currentInspection,recordedInspection,'input','biolens-'+kind+'-input.json');if(ownedInspectionRequired&&!readOnly)return recordedDownloads.exportEditable({workspaceId,panel:'optimization',kind:draftKind,receipt:workspaceFieldStore.receipt(exampleInputEntry),publisher:recordedInspection,isInputCurrent:()=>!workspaceFieldStore.value(inspectionEntry)});download('biolens-'+draftKind+'-input.json',input);}}>Export input</button>
            {readOnly&&!historicalInputAvailable&&<small>No recorded input is available at this historical revision.</small>}
            <button disabled={readOnly} onClick={() => {if(!ownsDispatch()||readOnly||workspaceFieldStore.value(inspectionEntry))return;onInputIntent?.();classifierChoice.current++;importJson.invalidate();setInspecting(false);binding.link();}}>Relink context fields</button>
            <button onClick={useRegion} disabled={!openSequenceCapability.available}>
              <Dna size={14} /> Use open sequence
            </button>
            <small role="status" aria-label="Open sequence applicability">{openSequenceCapability.reason}</small>
            <label className="button">
              Import JSON
              <input
                type="file"
                accept=".json,application/json"
                hidden
                disabled={readOnly}
                onChange={event=>{if(!draftWritable())return;onInputIntent?.();classifierChoice.current++;return importJson(event);}}
              />
            </label>
          </div>
          <OptimizerPendingEditsContext.Provider value={pendingEdits.registry}>
          {['crispr','minimal-guides','multiplex-crispr','population-crispr'].includes(draftKind)&&<>
            <GuidePreparationFields fragmentBuffer={fragmentBuffer} presentationContext={binding.primerPresentationContext} presentationReceipt={binding.readPrimerPresentationReceipt(preparationInput)} isPresentationCurrent={binding.isPrimerPresentationCurrent} kind={draftKind} input={preparationInput} owner={primerFieldOwner} userId={annotationUserId} sourceContext={primerSourceContext} inputScope={optimizerInputScope} readOnly={mutationBlocked||busy||binding.preparing} onChange={updatePreparationInputs}/>
            <GuideDatasetFields fragmentBuffer={fragmentBuffer} owner={primerFieldOwner} presentationContext={binding.primerPresentationContext} presentationReceipt={binding.readPrimerPresentationReceipt(preparationInput)} isPresentationCurrent={binding.isPrimerPresentationCurrent} kind={draftKind} input={preparationInput} userId={annotationUserId} sourceContext={primerSourceContext} inputScope={optimizerInputScope} readOnly={mutationBlocked||busy||binding.preparing} onChange={updatePreparationInputs}/>
          </>}
          {['primer','multiplex-pcr'].includes(draftKind)&&<PrimerPreparationFields fragmentBuffer={fragmentBuffer} kind={draftKind} input={preparationInput} owner={primerFieldOwner} readOnly={readOnly}
            sourceContext={{...primerSourceContext,ownership:binding.ownership}} presentationContext={binding.primerPresentationContext} presentationReceipt={binding.readPrimerPresentationReceipt(preparationInput)} isPresentationCurrent={binding.isPrimerPresentationCurrent}
            onChange={(text,metadata)=>{if(!draftWritable())return;onInputIntent?.();classifierChoice.current++;importJson.invalidate();binding.edit(text,false,metadata);}}/>}
          {['codon','assembly','haplotype','breeding','knockout','metabolic','sequencing','variant-panel','regulatory','motif'].includes(draftKind)&&<OptimizerPreparationFields fragmentBuffer={fragmentBuffer} owner={primerFieldOwner} presentationContext={binding.primerPresentationContext} presentationReceipt={binding.readPrimerPresentationReceipt(preparationInput)} isPresentationCurrent={binding.isPrimerPresentationCurrent} kind={draftKind} input={preparationInput} userId={annotationUserId} sourceContext={primerSourceContext} inputScope={optimizerInputScope} readOnly={mutationBlocked||busy||binding.preparing} onChange={updatePreparationInputs}/>}
          {draftKind==='sequencing'&&<SequencingPreparationFields input={preparationInput} owner={primerFieldOwner} userId={annotationUserId} sourceContext={primerSourceContext} inputScope={optimizerInputScope} fragmentBuffer={fragmentBuffer} presentationContext={binding.primerPresentationContext} isPresentationCurrent={binding.isPrimerPresentationCurrent} readOnly={mutationBlocked||busy||binding.preparing} onChange={updatePreparationInputs}/>}
          {draftKind==='breeding'&&<BreedingPreparationFields input={preparationInput} owner={primerFieldOwner} userId={annotationUserId} sourceContext={primerSourceContext} inputScope={optimizerInputScope} fragmentBuffer={fragmentBuffer} presentationContext={binding.primerPresentationContext} isPresentationCurrent={binding.isPrimerPresentationCurrent} readOnly={mutationBlocked||busy||binding.preparing} onChange={updatePreparationInputs}/>}
          {draftKind==='knockout'&&<KnockoutPathwayFields input={preparationInput} owner={primerFieldOwner} userId={annotationUserId} sourceContext={primerSourceContext} inputScope={optimizerInputScope} fragmentBuffer={fragmentBuffer} presentationContext={binding.primerPresentationContext} isPresentationCurrent={binding.isPrimerPresentationCurrent} readOnly={mutationBlocked||busy||binding.preparing} onChange={updatePreparationInputs}/>}
          {draftKind==='metabolic'&&<MetabolicPreparationFields input={preparationInput} owner={primerFieldOwner} userId={annotationUserId} sourceContext={primerSourceContext} inputScope={optimizerInputScope} fragmentBuffer={fragmentBuffer} presentationContext={binding.primerPresentationContext} isPresentationCurrent={binding.isPrimerPresentationCurrent} readOnly={mutationBlocked||busy||binding.preparing} onChange={updatePreparationInputs}/>}
          {draftKind==='codon'&&<CodonPreparationFields input={preparationInput} owner={primerFieldOwner} userId={annotationUserId} sourceContext={primerSourceContext} inputScope={optimizerInputScope} fragmentBuffer={fragmentBuffer} presentationContext={binding.primerPresentationContext} isPresentationCurrent={binding.isPrimerPresentationCurrent} readOnly={mutationBlocked||busy||binding.preparing} onChange={updatePreparationInputs}/>}
          </OptimizerPendingEditsContext.Provider>
          </fieldset>
          <label className="field-label" htmlFor="solver-input">
            Input model · editable JSON
          </label>
          <textarea
            readOnly={readOnly||!!currentInspection}
            ref={returnFocus.inputRef} id="solver-input"
            className="json-editor"
            spellCheck="false"
            value={input}
            onChange={(e) => {if(!ownsDispatch()||readOnly||workspaceFieldStore.value(inspectionEntry))return;onInputIntent?.();classifierChoice.current++;importJson.invalidate();binding.edit(e.target.value);}}
          />
          {readOnly&&<p role="status">{currentInspection?`Historical saved event ${currentInspection.recordId??'identity unavailable'} at revision ${replayRevision??'unknown'}; original recorded input and output.`:historical.record?`Historical saved event ${historical.record.id} at revision ${replayRevision??'unknown'}; original recorded input and output.`:'No recorded result for this tool at this historical revision.'}</p>}
          {kind==='codon'&&<p role="status" aria-label="Codon optimizer eligibility">{codonEligibility.reason}</p>}
          <LocalComputationPolicyControls workspaceId={workspaceId} action="optimization" provider="local-optimizer" input={policyInput} mutationsAllowed={mutationsAllowed} readOnly={readOnly || inspecting || binding.preparing || kind==='codon'&&!codonEligibility.available || kind==='ancestry-classifier'&&classifierReadiness?.status!=='prepared'} onAuthorization={setAuthorization} onError={onError}
            sourceContext={{genome:state.genome,chrom:state.chrom,start:state.start,sequenceRevision:sequenceRevision(state).id,ownership:binding.ownership}}/>
          {!currentInspection&&<OptimizerPendingEditsNotice count={pendingEdits.count} onReturn={()=>pendingEdits.registry.returnToFirst()}/>}
          <button className="primary run-solver" disabled={inspecting || busy || mutationBlocked || binding.preparing || kind==='codon'&&!codonEligibility.available || kind==='population-crispr'&&!binding.populationReadiness?.ready || kind==='ancestry-classifier'&&classifierReadiness?.status!=='prepared' || unresolvedRunBlocksSubmission(runManifest,currentInput)} onClick={run}>
            <Play size={15} />
            {busy ? "Solving…" : "Run optimization"}
          </button>
          <small>
            Examples use synthetic candidate scores and compatibility. Example
            coordinates do not establish reference binding. Use the open sequence
            for matching candidates; replace local heuristic scores with validated measurements.
          </small>
        </div>
        <div className="studio-output">
          <div className="panel-header">
            <h3>Solution</h3>
            {result && (
              <button
                title="Export solution"
                aria-label="Export solution"
                disabled={recordedDownloads.waiting}
                onClick={() => {if(ownedInspectionRequired&&currentInspection)return recordedDownloads.exportRecorded(currentInspection,recordedInspection,'solution','biolens-'+kind+'.json');if(ownedInspectionRequired&&!readOnly)return recordedDownloads.exportPrivate({workspaceId,panel:'optimization',kind:draftKind,publisher:recordedInspection,name:'biolens-'+kind+'.json'});return ownsDispatch() && (!currentInspection||workspaceFieldStore.value(inspectionEntry)===currentInspection) && download(
                    "biolens-" + kind + ".json",
                    JSON.stringify(
                      { kind:runManifest?.module||kind, input: resultInput, result,manifest:runManifest },
                      null,
                      2,
                    ),
                  );}}
              >
                <Download size={15} />
              </button>
            )}
          </div>
          {runManifest&&<p className="assumption" role="status">Run {runManifest.status} · {currency} · {runManifest.valueKind}. Input SHA-256 {typeof runManifest.inputHash==='string'&&runManifest.inputHash?runManifest.inputHash.slice(0,16)+'\u2026':'not recorded'} · seed {runManifest.randomSeed??'not declared / deterministic method'}. {currency!=='current'&&'Results remain tied to their original inputs; rerun before applying.'}</p>}
          {runManifest?.error && <p role="alert" className="assumption">{runManifest.error}</p>}
          {!result ? (
            <div className="empty-solution">
              <FlaskConical size={38} />
              <h3>{busy ? "Finding a solution" : emptyGuidance?.title||"Ready when you are"}</h3>
              <p>
                {busy
                  ? "The solver runs in a separate worker so browsing and collaboration stay responsive."
                  : emptyGuidance?.description||"Review the input, then run the model to see its status, decisions and assumptions."}
              </p>
            </div>
          ) : (
            <>
              <div
                className={
                  "solver-status " + (result.feasible === false ? "bad" : "")
                }
              >
                <CheckCircle2 size={18} />
                <div>
                  <strong>{result.status}</strong>
                  <span>
                    {result.solver || (kind==='ancestry' ? "Population likelihood model" : "Solver/model not recorded")}
                    {result.optimal ? " · optimality proven" : ""}
                  </span>
                </div>
              </div>
              {result.objective !== undefined && (
                <div className="result-metric">
                  <span>OBJECTIVE VALUE</span>
                  <strong>{result.feasible!==false&&typeof result.objective==='number'&&Number.isFinite(result.objective)?result.objective.toFixed(4):'Unavailable'}</strong>
                </div>
              )}
              {kind==='codon'&&<p className="assumption">Codon objective interpretation: supplied coefficients are preferences, not measured organism frequencies or normalized probabilities. The optimizer sums log(max(1e-9, coefficient)); omitted codons use coefficient 1. Native solver wording is retained below and in the export.</p>}
              {kind==='haplotype'&&Array.isArray(result.assignment)&&<p className="assumption" aria-label="Haplotype assignment interpretation">Assignment entries follow the original reads order and contain zero-based indexes into the returned haplotypes. Missing read alleles (-) do not contribute mismatches. These assignments describe the supplied model; experimental phase is unverified.</p>}
              {result.assumptions && (
                <p className="assumption">
                  <AlertCircle size={15} />
                  {result.assumptions}
                </p>
              )}
              {result.populationCoverage !== undefined && (
                <div className="result-metric">
                  <span>
                    COHORT COVERED · REQUIRED{" "}
                    {Number.isFinite(result.requiredPopulationCoverage)&&result.requiredPopulationCoverage>=0&&result.requiredPopulationCoverage<=1?`${(result.requiredPopulationCoverage*100).toFixed(1)}%`:'Unavailable'}
                  </span>
                  <strong>
                    {Number.isFinite(result.populationCoverage)&&result.populationCoverage>=0&&result.populationCoverage<=1?`${(result.populationCoverage*100).toFixed(1)}%`:'Unavailable'}
                  </strong>
                </div>
              )}
              {isGuideResultKind(kind)&&readableSelection&&result.selected.some(
                (g) => g.sequence && Number.isFinite(g.position),
              ) && (
                <button disabled={mutationBlocked||currency!=='current'||!guidesMatchWorkspace(result.selected, resultSource, state)}
                  aria-describedby={mutationBlocked?`guide-display-permission-${kind}`:undefined}
                  title="Guides must match the loaded or captured reference DNA, strand and PAM; synthetic examples are not genomic evidence."
                  onClick={() => { if (!mutationBlocked&&currency==='current'&&guidesMatchWorkspace(result.selected, resultSource, state)) onShowGuides(result.selected); }}>
                  <Dna size={15} />
                  View selected CRISPR guides in 3D
                </button>
              )}
              {isGuideResultKind(kind)&&mutationBlocked&&readableSelection&&result.selected.some(g=>g.sequence&&Number.isFinite(g.position))&&<p id={`guide-display-permission-${kind}`} className="assumption">{readOnly?'Historical view: shared guide overlays cannot be changed. Return to the live workspace with editing permission to display these guides.':'Editing permission is required to change the shared guide overlay. Result inspection and export remain available.'}</p>}
              {isGuideResultKind(kind)&&readableSelection&&result.selected.some(g => g.sequence && Number.isFinite(g.position)) && !guidesMatchWorkspace(result.selected, resultSource, state) &&
                <p className="assumption">3D display unavailable: guide sequence, strand, PAM and genomic coordinates are not verified against this workspace. Use open sequence to discover real matching candidates; example guide coordinates are synthetic.</p>}
              {result.selected!==undefined&&!readableSelection&&<p role="status">Recorded selection preview unavailable. Inspect the full result or export the original record.</p>}
              {readableSelection && (
                <div className="result-table">
                  <div className="table-row header">
                    <span>{kind==='sequencing'?'Selected individual':'Selected candidate'}</span>
                    <span>{kind==='sequencing'?'Sequencing depth (×)':isGuideResultKind(kind)?'Supplied site / pool':'Position / pool'}</span>
                  </div>
                  {result.selected.map((s, i) => {const position=guideResultPosition(kind,s);return (
                    <div key={i} className="table-row">
                      <span>{typeof s === "string" ? s : s.id}</span>
                      {position?<div>{s.pool!=null?`Pool ${s.pool} · `:null}{position.label}<ToolResultDisclosure owner={runManifest} value={s}><summary>Native supplied guide record</summary></ToolResultDisclosure></div>:<span>
                        {kind==='sequencing'?(s.depth!=null?s.depth+"×":"—"):s.pool!=null
                          ? "Pool " + s.pool
                          : s.position!=null?s.position.toLocaleString():"—"}
                      </span>}
                    </div>
                  );})}
                  {!result.selected.length && <p>{result.feasible===true?'Feasible solution: no candidates selected.':result.feasible===false?'No feasible selection.':'No candidates selected; feasibility is not declared.'}</p>}
                </div>
              )}
              {result.sequence && (
                <>
                  <label className="field-label">Optimized sequence</label>
                  <pre className="sequence-result">{result.sequence}</pre>
                  <SequenceProposal manifest={runManifest} result={result} state={state} readOnly={readOnly} isExportCurrent={ownsDisplayedRun} onApply={mutationsAllowed?onApplyProposal:undefined} onCreate={onCreateProposal} onError={onError} />
                </>
              )}
              {result.hits!==undefined&&!(Array.isArray(result.hits)&&result.hits.every(hit=>hit!==null&&typeof hit==='object'&&!Array.isArray(hit)))&&<p role="status">Recorded motif preview unavailable. Inspect the full result or export the original record.</p>}
              {Array.isArray(result.hits)&&result.hits.every(hit=>hit!==null&&typeof hit==='object'&&!Array.isArray(hit)) && (
                <>
                  <p>{result.hits.length} motif matches on both strands.</p>
                  <MotifAnnotationBatch workspaceId={workspaceId} userId={annotationUserId} toolScope={panelScope} run={runManifest} input={resultInput} result={result} source={resultSource} inputText={input} currentInput={policyInput?.input}
                    blocked={mutationBlocked||currency!=='current'||!motifMatchesWorkspace(resultInput,resultSource,state)} onAnnotate={onAnnotate} readContext={readAnnotationContext} readEvidence={readAnnotationEvidence} onOpenRecovery={onOpenAnnotationRecovery}/>
                  {onFocus&&motifNavigationTargets(runManifest,result).slice(0,20).map((target,index)=><button key={index} onClick={()=>onFocus(target,runManifest,result)}>Focus match {index+1}</button>)}
                  {!motifMatchesWorkspace(resultInput, resultSource, state) && <p className="assumption">Annotation disabled: these matches are from another sequence or locus. Use open sequence and rerun the analysis.</p>}
                </>
              )}
              {result.classification&&<section aria-label="Genetic ancestry classifier result"><h3>{result.classification==='UNKNOWN'?'Unknown / insufficient compatible evidence':`Reference group: ${result.classification}`}</h3>{Number.isFinite(result.classifierConfidence)&&<p>Assigned-class confidence: {result.classifierConfidence.toFixed(4)} (not an ancestry percentage).</p>}<p>{result.reason||result.interpretation}</p>{result.qc&&<p>{result.qc.matchedMarkers} / {result.qc.totalMarkers} complete marker calls. {result.qc.policy}</p>}<small>Model {result.model?.id} v{result.model?.version} · {result.model?.artifactSha256}</small></section>}
              {recordedQualityReview&&<details><summary>Recorded classifier genotype quality review</summary><p>{recordedQualityReview.sampleRecordCount} original sample records; {recordedQualityReview.excludedRecordCount} excluded.</p><ul>{recordedQualityReview.exclusionSummary.map((item,index)=><li key={index}>{item.reason}: {item.count}</li>)}</ul>{recordedQualityReview.exclusionSummaryTruncated&&<p>Additional reason categories are represented by the full exclusion digest.</p>}<ul>{recordedQualityReview.exclusionPreview.map((item,index)=><li key={index}>{item.id??'unidentified record'}: {item.reason}</li>)}</ul><small>Full exclusions SHA256 {recordedQualityReview.exclusionsSha256} · Source records SHA256 {recordedQualityReview.sourceRecordsSha256}</small></details>}
              {result.scores!==undefined&&!readableLikelihoodRows(result.scores)&&<p role="status">Recorded relative-likelihood preview unavailable. Inspect the full result or export the original record.</p>}
              {readableLikelihoodRows(result.scores)&&result.scores.map((s) => (
                <div className="ancestry-row" key={s.population}>
                  <span>{s.population}</span>
                  <strong>
                    {Number.isFinite(s.relativeLikelihood)&&s.relativeLikelihood>=0&&s.relativeLikelihood<=1?`${(s.relativeLikelihood*100).toFixed(1)}%`:'Unavailable'} relative
                    likelihood
                  </strong>
                  {Number.isFinite(s.relativeLikelihood)&&s.relativeLikelihood>=0&&s.relativeLikelihood<=1&&<div style={{ width: s.relativeLikelihood * 100 + "%" }} />}
                </div>
              ))}
              {[
                "fluxes",
                "coverage",
                "haplotypes",
                "assignment",
                "route",
                "trajectory",
                "interventions",
              ].map(
                (k) =>
                  result[k] && (
                    <ToolResultDisclosure
                      key={k}
                      owner={runManifest}
                      value={result[k]}
                      initialOpen={[
                        "fluxes",
                        "haplotypes",
                        "route",
                        "interventions",
                      ].includes(k)}
                    >
                      <summary>
                        {k.replace(/^[a-z]/, (s) => s.toUpperCase())}
                      </summary>
                    </ToolResultDisclosure>
                  ),
              )}
              <ToolResultDisclosure owner={runManifest} value={result}>
                <summary>Full result and solver model</summary>
              </ToolResultDisclosure>
            </>
          )}
        </div>
      </div>
      <div className="saved-analyses">
        {ownedInspectionRequired&&!recordedInspection&&<p role="status">Preparing recorded output inspection.</p>}
        {admissionStatus?.owner===dispatchOwner&&admissionStatus.status.phase==='waiting'&&<p role="status">Waiting to open recorded output.</p>}
        {admissionStatus?.owner===dispatchOwner&&admissionStatus.status.phase==='refused'&&<p role="status">Recorded output could not be opened. The current draft and previous inspection are retained. {admissionStatus.status.reason}</p>}
        {originalStatusMessage&&<p role="status" aria-label="Original run status verification">{originalStatusMessage}</p>}
        {workspaceId&&<RecoveredComputationRuns workspaceId={workspaceId} actorId={annotationUserId} action="optimization" readOnly={readOnly} onError={onError} recordedInspection={ownedInspectionRequired?recordedInspection??null:undefined} onInspectStart={historyIntent.begin} inspectionWaiting={ownedInspectionRequired&&!recordedInspection} onOpenRecorded={ownedInspectionRequired?inspectAdmittedRecovered:undefined} onRestore={async(record,{inspectionCurrent}={})=>{
          if(ownedInspectionRequired||!ownsInspectionCommand())return;
          const current=inspectionCurrent||historyIntent.begin();if(!current())return;
          const owner=JSON.stringify([workspaceId,kind]),manifest=await restoreComputationManifest(record);
          if(!current()||!activeTool.current.matches(owner))return;
          classifierChoice.current++;importJson.invalidate();importAncestryPanel.invalidate();
          if(inspectRecorded({id:record.id,kind:manifest.module,spacing:manifest.module==='ancestry-classifier'?0:2,input:manifest.inputs,result:record.output,manifest}))onInspectRun?.(manifest,record.output);
        }} />}
        <h3>
          Saved runs <span className="count">{state.analyses.length}</span>
        </h3>
        {state.analyses
          .slice()
          .reverse()
          .map((a,reverseIndex) => (
            <button
              key={a.id}
              disabled={ownedInspectionRequired&&!recordedInspection}
              onClick={async(event) => {
                if(!ownsInspectionCommand()||ownedInspectionRequired&&!recordedInspection)return;const focusInvoker=returnFocus.captureInvoker(event?.currentTarget);onInputIntent?.();
                importJson.invalidate();importAncestryPanel.invalidate();
                if(ownedInspectionRequired){if(await inspectAdmittedSaved(a,state.analyses.length-1-reverseIndex))returnFocus.bindInvoker(focusInvoker,workspaceFieldStore.value(inspectionEntry));return;}
                if(inspectRecorded({id:a.id,kind:a.kind,input:a.input??a.manifest?.inputs,resultInput:a.manifest?.inputs??a.input,result:a.result,manifest:a.manifest})){returnFocus.bindInvoker(focusInvoker,workspaceFieldStore.value(inspectionEntry));onInspectRun?.(a.manifest||null,a.result);}
              }}
            >
              {tools.find((t) => t[0] === a.kind)?.[1]}{" "}
              <span>{a.result?.status||a.manifest?.status||'Status unavailable'}</span>
            </button>
          ))}
      </div>
    </section>
  );
}
