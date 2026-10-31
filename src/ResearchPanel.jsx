import {savedInspectionHint,resolveSavedInspectionHint} from './recorded-inspection-resume.js';
import {useRecordedReturnFocus} from './use-recorded-return-focus.js';
import {useRecordedRunDownload} from './use-recorded-run-download.js';
import {createRecordedInspectionCoordinator} from './recorded-inspection-coordinator.js';
import {isOwnedRecordedInspectionPublisher,readOwnedRecordedInspectionRenderers} from './owned-recorded-inspection-publisher.js';
import {useOwnedRecordedPanelRenderer} from './use-owned-recorded-panel-renderer.js';
import React, { useState, useEffect,useRef,useMemo,useInsertionEffect,useLayoutEffect,useSyncExternalStore } from "react";
import {workspaceFieldStore} from './workspace-field-owner.js';
import {useOwnedNumericDraft} from './use-owned-numeric-draft.js';
import ToolResultDisclosure from './ToolResultDisclosure.jsx';
import RareResearchPreparationFields from './RareResearchPreparationFields.jsx';
import TissuePreparationPreview from './TissuePreparationPreview.jsx';
import NanoporePreparation from './NanoporePreparation.jsx';
import {createToolOwnerGuard,acquireToolField} from '../shared/tool-field-scope.js';
import {historicalToolSnapshot,historicalPanelScope} from '../shared/historical-tool-snapshot.js';
import {
  FlaskConical,
  Play,
  Download,
  LineChart,
  CheckCircle2,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { api, download } from "./api.js";
import {createAnalysisRun,finishAnalysisRun,analysisCurrency,restoreComputationManifest,analysisExecutionStatus,reconcileAnalysisFailure,unresolvedRunBlocksSubmission,findOutstandingAnalysis} from '../shared/analysis-run.js';
import {nanoporeSceneWindow,suppliedResearchAnchor} from '../shared/research-output.js';
import {researchSolverWarning} from '../shared/research-solver-warning.js';
import { useWorkspaceField,useWorkspaceToolField,workspaceToolFieldWriterMatches,writeWorkspaceToolUserDraft } from './use-workspace-field.js';
import RecoveredComputationRuns from './RecoveredComputationRuns.jsx';
import {useHistoryInspectionIntent,settleOriginalTerminalStatus} from './use-history-inspection-intent.js';
import {useWorkspaceJobs,workspaceJobs} from './use-workspace-jobs.js';
import {useOriginalToolRunStatus} from './use-original-tool-run-status.js';
import {toolRunEmptyState} from '../shared/tool-run-empty-state.js';
import ToolDraftStatus from './ToolDraftStatus.jsx';
import LocalComputationPolicyControls from './LocalComputationPolicyControls.jsx';
import {
  researchProjects,
  researchExamples,
} from "../shared/research-examples.js";
const format = (x) =>
  typeof x === "number"
    ? Math.abs(x) >= 1000
      ? x.toLocaleString(undefined, { maximumFractionDigits: 2 })
      : x.toFixed(4)
    : String(x ?? "—");
function LinePlot({ rows, xKey, yKey, label, probability=false }) {
  const data=useMemo(()=>{
    if(!Array.isArray(rows))return null;
    const segments=[];let segment=null,count=0,missing=0,xMin=0,xMax=1,yMin=0,yMax=0.01;
    for(const row of rows){
      if(!row||typeof row!=='object'||Array.isArray(row)||!Number.isFinite(row[xKey])||!Number.isFinite(row[yKey])||probability&&(row[yKey]<0||row[yKey]>1)){missing++;segment=null;continue;}
      if(!segment){segment=[];segments.push(segment);}segment.push(row);count++;
      xMin=Math.min(xMin,row[xKey]);xMax=Math.max(xMax,row[xKey]);yMin=Math.min(yMin,row[yKey]);yMax=Math.max(yMax,row[yKey]);
    }
    return {segments,count,missing,xMin,xMax,yMin,yMax};
  },[rows,xKey,yKey,probability]);
  const availability=label+' data availability';
  if(!data)return <p role="status" aria-label={availability}>Recorded chart preview unavailable. Original rows remain in Full run output and export.</p>;
  if(!data.count)return <p role="status" aria-label={availability}>No available chart points. Original rows remain in Full run output and export.</p>;
  const {xMin,xMax,yMin,yMax}=data;
  // Normalize before subtraction so finite, opposite extreme values cannot
  // overflow their axis span. No source value is coerced, sorted or replaced.
  const fraction=(value,min,max)=>{const scale=Math.max(1,Math.abs(min),Math.abs(max));return Math.max(0,Math.min(1,(value/scale-min/scale)/(max/scale-min/scale)));};
  const x=value=>35+fraction(value,xMin,xMax)*410,y=value=>135-fraction(value,yMin,yMax)*115;
  return (
    <div className="research-chart">
      <strong>{label}</strong>
      <p role="status" aria-label={availability}>{data.count} available point{data.count===1?'':'s'}{data.missing?`; ${data.missing} unavailable row${data.missing===1?'':'s'} break the plotted line.`:'.'}</p>
      <svg viewBox="0 0 460 160" role="img" aria-label={label}>
        <line x1="35" x2="445" y1={y(0)} y2={y(0)} stroke="#36515d" />
        <line x1={x(0)} x2={x(0)} y1="12" y2="135" stroke="#36515d" />
        {data.segments.map((segment,index)=>segment.length===1?<circle key={index} cx={x(segment[0][xKey])} cy={y(segment[0][yKey])} r="3" fill="#66dfb1" />:<polyline
          key={index}
          fill="none"
          stroke="#66dfb1"
          strokeWidth="2"
          points={segment.map(row=>`${x(row[xKey])},${y(row[yKey])}`).join(' ')}
        />)}
        <text x="35" y="154" fill="#7e9eaf" fontSize="10">
          {xMin.toFixed(0)}
        </text>
        <text x="435" y="154" fill="#7e9eaf" fontSize="10">
          {xMax.toFixed(0)}
        </text>
        <text x="4" y="16" fill="#7e9eaf" fontSize="9">
          {yMax.toFixed(2)}
        </text>
        {yMin<0&&<text x="4" y="138" fill="#7e9eaf" fontSize="9">{yMin.toFixed(2)}</text>}
        <text x="200" y="154" fill="#7e9eaf" fontSize="10">
          {xKey}
        </text>
      </svg>
    </div>
  );
}
import {useToolMutationPermission} from './use-tool-mutation-permission.js';
import {useScopedFileImport} from './use-scoped-file-import.js';
import {useResearchArtifactCatalog} from './use-research-artifact-catalog.js';
export default function ResearchPanel({ state, onRecord, onError, workspaceId, actorId=null, onPublishSimulation, onInputIntent:notifyInputIntent, onFocus, onInspectRun, readOnly = false,mutationsAllowed=true,replayRevision=null,recordedInspection,readRecordedWorkspace,requireOwnedInspection=false }) {
  const mutationBlocked=readOnly||!mutationsAllowed;
  const ownedInspectionRequired=requireOwnedInspection||recordedInspection!==undefined;
  if(recordedInspection!=null&&(!isOwnedRecordedInspectionPublisher(recordedInspection)||recordedInspection.panel!=='research'||recordedInspection.workspaceId!==workspaceId||typeof readRecordedWorkspace!=='function'))throw TypeError('Exact admitted research inspection capability required.');
  const capturePermission=useToolMutationPermission(workspaceId,!mutationBlocked);
  const [authorization, setAuthorization] = useState({trigger:'user'});
  const panelScope=historicalPanelScope('research',readOnly,replayRevision,state.researchRuns);
  const actorEpoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
  const latestHistorical=readOnly?state.researchRuns?.findLast(record=>researchProjects.some(project=>project[0]===record.kind)):null;
  const [draftKind,setKind]=useWorkspaceField(workspaceId,panelScope,'kind',latestHistorical?.kind||'rare');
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
    const resolved=resolveSavedInspectionHint(hint,state,state.researchRuns,resumeContext);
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
  function returnToDraft(){if(!ownsInspectionCommand())return;workspaceFieldStore.set(resumeEntry,null);if(admittedCoordinator){if(ownsDispatch()&&workspaceFieldStore.value(inspectionEntry)===currentInspection){clearPendingReadDraft();admittedCoordinator.returnToDraft();inspectionReceipt.current=null;inspectionValue.current=null;returnFocus.restore(currentInspection);}return;}const receipt=inspectionReceipt.current;if(ownsDispatch()&&workspaceFieldStore.value(inspectionEntry)===currentInspection&&receipt&&workspaceFieldStore.receiptCurrent(receipt)){workspaceFieldStore.set(inspectionEntry,null);inspectionReceipt.current=null;inspectionValue.current=null;returnFocus.restore(currentInspection);}}
  useLayoutEffect(()=>()=>{const value=inspectionValue.current;if(value?.owner===dispatchOwner)workspaceFieldStore.releaseTransient(inspectionEntry,value);inspectionReceipt.current=null;inspectionValue.current=null;},[dispatchOwner,inspectionEntry]);
  function inspectRecorded(record){
    if(ownedInspectionRequired||!ownsInspectionCommand())return false;
    try{
      const value={owner:dispatchOwner,recordId:record.id??record.manifest?.id??null,kind:record.kind,input:JSON.stringify(record.input,null,2),result:record.result,resultInput:record.resultInput??record.input,manifest:record.manifest??null,readIndex:0};
      JSON.stringify(value); // Fail before publishing if an original is not serializable.
      inspectionReceipt.current=workspaceFieldStore.setWithReceipt(inspectionEntry,value);
      if(inspectionReceipt.current){inspectionValue.current=value;rememberSavedInspection(record);}
      return !!inspectionReceipt.current;
    }catch(error){onError?.('Recorded inspection could not be opened. Current draft and previous inspection were retained. '+error.message);return false;}
  }
  const ownsDisplayedRun=()=>ownsDispatch()&&workspaceFieldStore.value(inspectionEntry)===currentInspection;
  const kind=currentInspection?.kind||draftKind;
  const field = (key, value) => useWorkspaceToolField(workspaceId,panelScope,draftKind,key,value);
  const [historicalId]=field('historicalId',null),historical=historicalToolSnapshot(state.researchRuns,draftKind,historicalId);
  const [storedInput, setInput] = field('input',
      JSON.stringify(researchExamples[draftKind], null, 2),
    ),
    [storedResult, setResult] = field('result', null),
    [storedManifest,setRunManifest]=field('runManifest', null),
    [storedReadIndex,setStoredReadIndex]=field('readIndex',0),
    [obsoleteCancelPending,retireCancelPending]=field('cancelPending',false),
    [obsoleteBusy, retireBusy] = field('busy', false),
    [showPlots, setShowPlots] = useState(false);
  const [pendingReadDraft,setPendingReadDraft]=useState(null),pendingReadDraftRef=useRef(null);
  function clearPendingReadDraft(){if(pendingReadDraftRef.current){pendingReadDraftRef.current=null;setPendingReadDraft(null);}}
  const readIndex=currentInspection?currentInspection.readIndex:storedReadIndex;
  function setReadIndex(value){if(!ownsDispatch())return;if(currentInspection){if(workspaceFieldStore.value(inspectionEntry)!==currentInspection)return;if(admittedCoordinator){try{return admittedCoordinator.openReadIndex(currentInspection,value,recordedSourceIntent(readRecordedWorkspace())).then(acceptAdmitted);}catch(error){refuseAdmitted(error);return Promise.resolve(false);}}const next={...currentInspection,readIndex:value};inspectionReceipt.current=workspaceFieldStore.setWithReceipt(inspectionEntry,next);if(inspectionReceipt.current)inspectionValue.current=next;}else if(!workspaceFieldStore.value(inspectionEntry))setStoredReadIndex(value);}
  const [flight,setFlight]=useState(null),currentFlight=flight?.owner===dispatchOwner?flight:null;
  const busy=!!currentFlight?.busy,cancelPending=!!currentFlight?.cancelPending;
  function updateFlight(key,value){if(ownsDispatch())setFlight(previous=>ownsDispatch()?{...(previous?.owner===dispatchOwner?previous:{owner:dispatchOwner}),[key]:value}:previous);}
  const setBusy=value=>updateFlight('busy',value),setCancelPending=value=>updateFlight('cancelPending',value);
  useLayoutEffect(()=>{if(!ownsDispatch())return;if(obsoleteBusy)retireBusy(false);if(obsoleteCancelPending)retireCancelPending(false);},[dispatchOwner]);
  const catalog=useResearchArtifactCatalog({actorId,workspaceId,panelScope,kind,readOnly,request:api});
  const artifacts=catalog.files;
  const input=currentInspection?currentInspection.input:readOnly?JSON.stringify(historical.input,null,2):storedInput,result=currentInspection?currentInspection.result:readOnly?historical.result:storedResult,
    runManifest=currentInspection?currentInspection.manifest:readOnly?historical.manifest:storedManifest;
  const historyIntent=useHistoryInspectionIntent([actorId,workspaceId,panelScope,kind,kindIntent,readOnly,mutationsAllowed,input,state.genome,state.chrom,state.start,state.sequence,state.sequenceRevision?.id],notifyInputIntent,[actorId,workspaceId,panelScope,kind,kindIntent,readOnly,mutationsAllowed]);
  const onInputIntent=(...args)=>{admittedCoordinator?.cancelPending();clearPendingReadDraft();return historyIntent.invalidate(...args);};
  const timelineOwner=useMemo(()=>({}),[dispatchOwner,currentInspection,result,runManifest]),committedTimeline=useRef(null);
  useInsertionEffect(()=>{committedTimeline.current=timelineOwner;return()=>{if(committedTimeline.current===timelineOwner)committedTimeline.current=null;};},[timelineOwner]);
  const timelineCurrent=()=>ownsDisplayedRun()&&committedTimeline.current===timelineOwner;
  function changeTimeline(event){if(!timelineCurrent())return false;onInputIntent?.();return setReadIndex(Number(event.target.value));}
  const timelineDraft=useOwnedNumericDraft({value:readIndex+1,owner:timelineOwner,context:timelineOwner,min:1,max:result?.reads?.length||1,integer:true,label:'Simulation read number',operation:'Read navigation',onCommit:value=>{
    const raw=timelineDraft.raw,operation=changeTimeline({target:{value:String(value-1)}});
    if(!admittedCoordinator)return operation;
    const pending={owner:timelineOwner,raw};pendingReadDraftRef.current=pending;setPendingReadDraft(pending);
    Promise.resolve(operation).then(accepted=>{if(pendingReadDraftRef.current!==pending)return;if(!accepted&&timelineCurrent())timelineDraft.onChange({target:{value:raw}});pendingReadDraftRef.current=null;setPendingReadDraft(null);});
  }});
  const preparationInput=readOnly?JSON.stringify(historical.input,null,2):storedInput;
  const preparationSource=useMemo(()=>({actorId,workspaceId,kind:draftKind,panelScope,genome:state.genome,chrom:state.chrom,start:state.start,sequenceRevision:state.sequenceRevision?.id,replayRevision}),[actorId,workspaceId,draftKind,panelScope,state.genome,state.chrom,state.start,state.sequenceRevision?.id,replayRevision]);
  const preparationScope=useMemo(()=>({}),[actorEpoch,workspaceId,panelScope,draftKind,readOnly,preparationSource,state.sequence]),preparationOwner=useMemo(()=>({}),[preparationScope,preparationInput]),committedPreparation=useRef(null),preparationSlot=useRef(null),[,preparationChanged]=useState(0);
  useInsertionEffect(()=>{committedPreparation.current=preparationOwner;return()=>{if(committedPreparation.current===preparationOwner)committedPreparation.current=null;};},[preparationOwner]);
  const preparationCurrent=()=>ownsDispatch()&&!workspaceFieldStore.value(inspectionEntry)&&committedPreparation.current===preparationOwner&&!readOnly&&workspaceFieldStore.actorAvailable(actorId);
  const registerPreparationGuard=useMemo(()=>read=>{
    const slot={owner:preparationOwner,read};preparationSlot.current=slot;
    if(preparationCurrent())preparationChanged(value=>value+1);
    return()=>{if(preparationSlot.current===slot){preparationSlot.current=null;if(preparationCurrent())preparationChanged(value=>value+1);}};
  },[preparationOwner]);
  const preparationReady=()=>{
    if(!['rare','tissue','nanopore'].includes(kind))return true;
    const slot=preparationSlot.current;if(!preparationCurrent()||slot?.owner!==preparationOwner)return false;
    let ready=false;try{ready=slot.read()?.status==='ready';}catch{}
    return ready&&preparationCurrent()&&preparationSlot.current===slot;
  };
  const changePreparedInput=next=>{if(!preparationCurrent())return false;onInputIntent?.();importJson.invalidate();writeWorkspaceToolUserDraft(setInput,next);return true;};
  const candidateInputEntry=useMemo(()=>acquireToolField(workspaceFieldStore,workspaceId,panelScope,draftKind,'input',storedInput).entry,[dispatchOwner]);
  const candidateProviderOwner=useMemo(()=>({}),[preparationScope,mutationBlocked,setInput]),committedCandidateProvider=useRef(null);
  useInsertionEffect(()=>{committedCandidateProvider.current=candidateProviderOwner;return()=>{if(committedCandidateProvider.current===candidateProviderOwner)committedCandidateProvider.current=null;};},[candidateProviderOwner]);
  const candidateProviderCurrent=()=>ownsDispatch()&&!workspaceFieldStore.value(inspectionEntry)&&committedCandidateProvider.current===candidateProviderOwner&&!mutationBlocked&&workspaceFieldStore.actorAvailable(actorId)&&workspaceToolFieldWriterMatches(setInput,candidateInputEntry);
  const readInputReceipt=expected=>candidateProviderCurrent()&&workspaceFieldStore.value(candidateInputEntry)===expected?workspaceFieldStore.receipt(candidateInputEntry):null;
  const isInputReceiptCurrent=receipt=>candidateProviderCurrent()&&workspaceFieldStore.receiptCurrent(receipt);
  const onCandidateInputIntent=receipt=>isInputReceiptCurrent(receipt)?onInputIntent?.():false;
  const writeCandidateInput=(text,receipt)=>{
    if(typeof text!=='string'||!isInputReceiptCurrent(receipt))return {accepted:false};
    importJson.invalidate();
    if(!isInputReceiptCurrent(receipt))return {accepted:false};
    const original=workspaceFieldStore.setUserWithReceipt(candidateInputEntry,text);
    return {accepted:original!==null,receipt:original};
  };
  const preparationDraftChanged=()=>{if(preparationCurrent())preparationChanged(value=>value+1);};
  const emptyGuidance=toolRunEmptyState({run:runManifest,busy,result,readOnly,hasHistory:!!workspaceId});
  const originalStatusMessage=useOriginalToolRunStatus({actorId,workspaceId,action:'research',provider:'local-research',manifest:runManifest,readOnly:readOnly||!!currentInspection,busy,monitored:useWorkspaceJobs(workspaceId),request:api,captureOwner:historyIntent.captureOwner,setManifest:setRunManifest});
  const activeTool=useRef(null);if(!activeTool.current)activeTool.current=createToolOwnerGuard(null);activeTool.current.owner=JSON.stringify([workspaceId,kind]);
  useEffect(()=>{activeTool.current.mount();return()=>activeTool.current.unmount();},[]);
  const importJson=useScopedFileImport({scope:JSON.stringify([workspaceId,panelScope,kind]),readOnly:readOnly||!!currentInspection,isOwnerCurrent:()=>ownsDispatch()&&!workspaceFieldStore.value(inspectionEntry)&&activeTool.current.matches(JSON.stringify([workspaceId,kind])),onImport:text=>writeWorkspaceToolUserDraft(setInput,text),onError});
  let policyInput=null;try{const parsed=JSON.parse(input);if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))policyInput={kind,input:parsed};}catch{/* Keep invalid draft editable. */}
  async function run() {
    if (!ownsDispatch() || workspaceFieldStore.value(inspectionEntry) || mutationBlocked || busy || !preparationReady()) return;
    const canSubmit=capturePermission();
    if(!canSubmit())return;
    let manifest=null,completed=null,dispatched=false;
    try{if(unresolvedRunBlocksSubmission(runManifest,JSON.parse(input)))return;}catch{/* Parsing error is reported below. */}
    const presentation=onInputIntent?.();
    const presentationCurrent=historyIntent.capture();
    const ownsPresentation=()=>ownsDispatch()&&presentationCurrent();
    const ownerCurrent=historyIntent.captureOwner();
    const settleStatus=observed=>{if(ownerCurrent()&&manifest?.id===observed?.id)setRunManifest(current=>ownerCurrent()?settleOriginalTerminalStatus(current,observed):current);};
    setBusy(true);
    setResult(null);
    setRunManifest(null);
    setReadIndex(0);
    try {
      const data = JSON.parse(input);
      if(workspaceId){
        const existing=await findOutstandingAnalysis({workspaceId,action:'research',provider:'local-research',module:kind,input:data,readSummaries:()=>api(`/workspaces/${workspaceId}/computation-policies`),readRun:id=>api(`/workspaces/${workspaceId}/computation-runs/${id}`)});
        if(existing){if(ownsPresentation()){setRunManifest(existing);setResult(existing.output||null);}return;}
      }
      manifest=await createAnalysisRun({module:kind,input:data,workspaceId,scope:'scenario',valueKind:'simulated',outputType:kind==='rare'?'cohort-allocation':'report',modelVersion:'biolens-research 0.1.0'});
      if(!ownsDispatch()||!canSubmit()||!ownerCurrent())return;
      if(ownsPresentation())setRunManifest(manifest);
      dispatched=true;
      const operation=api(workspaceId?`/workspaces/${workspaceId}/research/${kind}`:"/research/" + kind, workspaceId?{runId:manifest.id,input:data,computation:authorization}:data);
      if(ownsDispatch()&&workspaceId)workspaceJobs.refresh(workspaceId);
      const r = await operation;
      completed=finishAnalysisRun(r.manifest||manifest,analysisExecutionStatus(r),{workspaceId,output:r,solver:r.method||null,feasible:r.feasible??null,limitations:[r.explanation||'Simulation model with declared assumptions; not clinical validation.']});
      if(ownsPresentation()){
        setRunManifest(completed);setResult(r);
        if(activeTool.current.matches(JSON.stringify([workspaceId,kind])))onInspectRun?.(completed,r);
      }else settleStatus(completed);
      await onRecord("research", { kind, input: data, result: r,manifest:completed }, workspaceId);
      if(ownsPresentation())void catalog.refresh();
    } catch (e) {
      const recovered=completed?{...completed,recordingError:e.message}:await reconcileAnalysisFailure({run:manifest,error:e,dispatched,action:'research',readRun:id=>api(`/workspaces/${workspaceId}/computation-runs/${id}`)});
      if(ownsPresentation())setRunManifest(recovered);else settleStatus(recovered);
      if(ownsPresentation()&&!completed&&recovered?.reconciliation==='durable-ledger'){
        setResult(recovered.output||null);
        if(recovered.status==='completed'&&recovered.output&&activeTool.current.matches(JSON.stringify([workspaceId,kind])))onInspectRun?.(recovered,recovered.output);
      }
      if(ownsPresentation()&&activeTool.current.matches(JSON.stringify([workspaceId,kind])))onError(e.message,presentation);
    } finally {
      setBusy(false);
      setCancelPending(false);
      if(ownsDispatch()&&workspaceId)workspaceJobs.refresh(workspaceId);
    }
  }
  const prefix = kind === "tissue" ? "tissue" : kind,
    files = artifacts.filter((a) => a.module?a.module===kind:a.name.startsWith(prefix)),
    metrics = result?.metrics || result,
    solverWarning=researchSolverWarning(result);
  let activeInput;try{activeInput=JSON.parse(input);}catch{activeInput=null;}
  const currency=analysisCurrency(runManifest,state,activeInput);
  async function publishSimulation(options={}){try{await onPublishSimulation?.(nanoporeSceneWindow(result,runManifest,options));}catch(error){onError(error.message);}}
  async function cancel(){if(!ownsDispatch()||mutationBlocked||!capturePermission()()||!workspaceId||!runManifest)return;setCancelPending(true);try{await api(`/workspaces/${workspaceId}/research/${runManifest.id}/cancel`,{});}catch(error){if(ownsDispatch()){setCancelPending(false);onError(error.message);}}}
  return (
    <section className="optimization">
      {!readOnly&&!mutationsAllowed&&<p role="status" aria-label="Live project permissions">Read-only shared project: use an editable copy to run or save analyses. Inspection and exports remain available.</p>}
      <ToolDraftStatus workspaceId={workspaceId} />
      <div className="section-title">
        <div>
          <span className="eyebrow">REPRODUCIBLE GENETICS RESEARCH</span>
          <h2>Research prototypes</h2>
          <p>
            Run the models, inspect assumptions, and compare measured simulation
            results.
          </p>
        </div>
        <span className="chip">
          <FlaskConical size={14} />
          Python · Pyomo · HiGHS
        </span>
      </div>
      {currentInspection&&<section aria-label="Recorded research run inspection"><p>Inspecting original recorded research input and output. Your current preparation and draft are retained; Return to current draft to continue editing.</p><button type="button" onClick={returnToDraft}>Return to current draft</button><button type="button" disabled={recordedDownloads.waiting} onClick={()=>{if(ownedInspectionRequired)return recordedDownloads.exportRecorded(currentInspection,recordedInspection,'input',kind+'-input.json');if(ownsDispatch()&&workspaceFieldStore.value(inspectionEntry)===currentInspection)download(kind+'-input.json',input);}}>Export original run input</button></section>}
      {recordedDownloads.waiting&&<p role="status">Preparing download.</p>}
      <div className="tool-strip">
        {researchProjects.map(([id, name]) => (
          <button
            key={id}
            disabled={busy&&!currentInspection}
            className={kind === id ? "active" : ""}
            onClick={() => {
              if(!ownsDisplayedRun()||id===kind)return;
              onInputIntent?.();
              importJson.invalidate();if(currentInspection)returnToDraft();setKind(id);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <p className="assumption">
        These are experimental research prototypes. Example data and benchmark
        cohorts are simulated and labelled as such. No clinical validity is
        claimed. The standalone Python package includes experiment runners,
        tests, mathematical formulations, sensitivity analysis, CSV results and
        publication figures.
      </p>
      <div className="studio-grid">
        <div className="studio-input"><fieldset className="tool-preparation" hidden={!!currentInspection} disabled={!!currentInspection} style={{border:0,padding:0,margin:0,minWidth:0}}>
          <div className="panel-header">
            <h3>{researchProjects.find((p) => p[0] === kind)[1]}</h3>
            <button
              disabled={readOnly} onClick={() => {if(readOnly||!ownsDispatch()||workspaceFieldStore.value(inspectionEntry))return;onInputIntent?.();importJson.invalidate();writeWorkspaceToolUserDraft(setInput,JSON.stringify(researchExamples[kind], null, 2));}}
            >
              Reset example
            </button>
          </div>
          <p>{researchProjects.find((p) => p[0] === kind)[2]}</p>
          <div className="inline-actions">
            <label className="button">
              Import JSON
              <input
                type="file"
                accept=".json"
                hidden
                disabled={readOnly}
                onChange={event=>{if(!ownsDispatch()||workspaceFieldStore.value(inspectionEntry))return;onInputIntent?.();return importJson(event);}}
              />
            </label>
            <button disabled={recordedDownloads.waiting} onClick={() => {if(!ownsDispatch())return;if(ownedInspectionRequired&&currentInspection)return recordedDownloads.exportRecorded(currentInspection,recordedInspection,'input',kind+'-input.json');if(ownedInspectionRequired&&!readOnly)return recordedDownloads.exportEditable({workspaceId,panel:'research',kind:draftKind,receipt:workspaceFieldStore.receipt(candidateInputEntry),publisher:recordedInspection,isInputCurrent:()=>!workspaceFieldStore.value(inspectionEntry)});download(kind + "-input.json", input);}}>
              Export input
            </button>
          </div>
          {draftKind==='rare'&&<RareResearchPreparationFields input={preparationInput} owner={preparationScope} sourceContext={preparationSource} readOnly={readOnly} onChange={changePreparedInput} registerPreparationGuard={registerPreparationGuard} onDraftStateChange={preparationDraftChanged}/>}
          {draftKind==='tissue'&&<TissuePreparationPreview input={preparationInput} owner={preparationScope} sourceContext={preparationSource} readOnly={readOnly} onChange={changePreparedInput} readInputReceipt={readInputReceipt} isInputReceiptCurrent={isInputReceiptCurrent} writeCandidateInput={writeCandidateInput} onCandidateInputIntent={onCandidateInputIntent} registerPreparationGuard={registerPreparationGuard} onDraftStateChange={preparationDraftChanged} onExport={text=>download('tissue-input.json',text)}/>}
          {draftKind==='nanopore'&&<NanoporePreparation input={preparationInput} owner={preparationScope} sourceContext={preparationSource} readOnly={readOnly} onChange={changePreparedInput} registerPreparationGuard={registerPreparationGuard} onDraftStateChange={preparationDraftChanged} onExport={text=>download('nanopore-input.json',text)}/>}
          </fieldset>
          <label className="field-label" htmlFor="research-input">
            Input configuration & model assumptions
          </label>
          <textarea
            readOnly={readOnly||!!currentInspection}
            ref={returnFocus.inputRef} id="research-input"
            className="json-editor"
            spellCheck="false"
            value={input}
            onChange={(e) => {if(!ownsDispatch()||workspaceFieldStore.value(inspectionEntry)||readOnly)return;onInputIntent?.();importJson.invalidate();writeWorkspaceToolUserDraft(setInput,e.target.value);}}
          />
          {readOnly&&<p role="status">{currentInspection?`Historical saved event ${currentInspection.recordId??'identity unavailable'} at revision ${replayRevision??'unknown'}; original recorded input and output.`:historical.record?`Historical saved event ${historical.record.id} at revision ${replayRevision??'unknown'}; original recorded input and output.`:'No recorded result for this tool at this historical revision.'}</p>}
          <LocalComputationPolicyControls workspaceId={workspaceId} action="research" provider="local-research" input={policyInput} readOnly={readOnly||!!currentInspection} mutationsAllowed={mutationsAllowed} onAuthorization={setAuthorization} onError={onError}/>
          <button className="primary run-solver" onClick={run} disabled={!!currentInspection || busy || mutationBlocked || !preparationReady() || unresolvedRunBlocksSubmission(runManifest,activeInput)}>
            {busy ? <Loader2 size={15} className="spin" /> : <Play size={15} />}{" "}
            {busy ? "Running research model…" : "Run research model"}
          </button>
          <small>
            Uses a separate Python process. Large cohort sweeps are available
            through the standalone command-line runner.
          </small>
        </div>
        <div className="studio-output">
          <div className="panel-header">
            <h3>Results</h3>
            {result && (
              <button
                aria-label="Export research result"
                title="Export research result"
                disabled={recordedDownloads.waiting}
                onClick={() => {if(ownedInspectionRequired&&currentInspection)return recordedDownloads.exportRecorded(currentInspection,recordedInspection,'research',kind+'-result.json');if(ownedInspectionRequired&&!readOnly)return recordedDownloads.exportPrivate({workspaceId,panel:'research',kind:draftKind,publisher:recordedInspection,name:kind+'-result.json'});return ownsDispatch() && (!currentInspection||workspaceFieldStore.value(inspectionEntry)===currentInspection) && download(
                    kind + "-result.json",
                    JSON.stringify({manifest:runManifest,input:currentInspection?currentInspection.resultInput:readOnly?historical.input:runManifest?.inputs,result}, null, 2),
                  );}}
              >
                <Download size={15} />
              </button>
            )}
          </div>
          {runManifest&&<p className="assumption" role="status">Run {runManifest.status} · {currency} · simulated scenario · seed {runManifest.randomSeed??'not declared'}. Input SHA-256 {typeof runManifest.inputHash==='string'&&runManifest.inputHash?runManifest.inputHash.slice(0,16)+'\u2026':'not recorded'}. This scenario has no verified assembly mapping.</p>}
          {busy&&workspaceId&&runManifest&&<button disabled={mutationBlocked||cancelPending} onClick={cancel}>{cancelPending?'Cancelling experiment…':'Cancel experiment'}</button>}
          {!result ? (
            <div className="empty-solution">
              <LineChart size={38} />
              <h3>
                {busy
                  ? "Computing the experiment"
                  : emptyGuidance?.title||"Ready to test a hypothesis"}
              </h3>
              <p>
                {emptyGuidance?.description||'Results include actual metrics, allocations or designs, and model provenance.'}
              </p>
            </div>
          ) : (
            <>
              <div className="solver-status">
                {solverWarning?<AlertTriangle size={18}/>:<CheckCircle2 size={18} />}
                <div>
                  <strong>
                    {solverWarning?.title || result.status || metrics.status || "Complete"}
                  </strong>
                  <span>
                    {result.method || metrics.policy || "Simulation model"} ·{" "}
                    {result.data_source ||
                      metrics.data_source ||
                      "Research input"}
                  </span>
                </div>
              </div>
              {solverWarning&&<p role="alert">{solverWarning.message}</p>}
              <div className="research-metrics">
                {Object.entries(metrics)
                  .filter(
                    ([k, v]) =>
                      ["number", "string"].includes(typeof v) &&
                      ![
                        "policy",
                        "status",
                        "method",
                        "data_source",
                        "explanation",
                      ].includes(k),
                  )
                  .slice(0, 20)
                  .map(([k, v]) => (
                    <div key={k}>
                      <span>{k.replaceAll("_", " ")}</span>
                      <strong>{format(v)}</strong>
                    </div>
                  ))}
              </div>
              {result.explanation && (
                <p className="assumption">{result.explanation}</p>
              )}
              {result.sampling&&<p className="assumption">Displayed samples: {Object.entries(result.sampling).map(([name,sample])=>`${name} ${sample.returned}/${sample.total}${sample.partial?' (partial)':''}`).join(' · ')}. Exports retain the declared sampling method.</p>}
              {result.synthetic_reference&&<section aria-label="Synthetic nanopore timeline">
                <h3>Synthetic nanopore timeline</h3><p>{result.limitations}</p>
                {onPublishSimulation&&<button disabled={currency!=='current'} onClick={()=>publishSimulation()}>Open synthetic experiment in 3D</button>}
                {!!result.reads?.length&&<>
                  <label>Read timeline · {readIndex+1}/{result.reads.length}<input aria-label="Simulation read timeline" type="range" min="0" max={result.reads.length-1} value={readIndex} onChange={changeTimeline}/></label><details><summary>Read precision</summary><label>Read number (1-based) <input aria-label="Simulation read number" type="text" inputMode="numeric" value={pendingReadDraft?.owner===timelineOwner?pendingReadDraft.raw:timelineDraft.raw} aria-invalid={!timelineDraft.valid||undefined} aria-describedby="simulation-read-precision-help" onChange={event=>{if(timelineCurrent()){admittedCoordinator?.cancelPending();clearPendingReadDraft();timelineDraft.onChange(event);}}} onKeyDown={event=>{if(!timelineCurrent())return;const owned=!event.defaultPrevented&&event.target===event.currentTarget&&!event.isComposing&&!event.nativeEvent?.isComposing&&event.keyCode!==229&&event.nativeEvent?.keyCode!==229&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.shiftKey;if(owned&&event.key==='Escape'){admittedCoordinator?.cancelPending();clearPendingReadDraft();}if(owned&&event.key==='Enter'&&pendingReadDraftRef.current){event.preventDefault();return;}timelineDraft.onKeyDown(event);}}/></label><small id="simulation-read-precision-help" role={!timelineDraft.valid?'status':undefined}>{timelineDraft.error||timelineDraft.guidance||`1 to ${result.reads.length} reads. Enter applies; Escape restores.`}</small></details>
                  <p>Time {format(result.reads[readIndex]?.time)} s · {result.reads[readIndex]?.accepted?'accepted':'rejected'}</p>
                  <h4>Information available at the decision</h4><pre>{JSON.stringify(result.reads[readIndex]?.decision||{status:'Decision observations unavailable in this older result'},null,2)}</pre>
                  {onPublishSimulation&&<button disabled={currency!=='current'} onClick={()=>publishSimulation({readIndex})}>Show this read and prior reads in 3D</button>}
                </>}
                {onPublishSimulation&&result.hypotheses?.map((hypothesis,index)=><button key={index} disabled={currency!=='current'} onClick={()=>publishSimulation({hypothesisIndex:index})}>Focus simulated {hypothesis.kind} hypothesis · {hypothesis.start}–{hypothesis.end}</button>)}
              </section>}
              {onFocus&&[...(runManifest?.inputs?.cases||[]),...(runManifest?.inputs?.patient?.candidate_genes||[])].filter(suppliedResearchAnchor).map((item,index)=><button key={index} onClick={()=>onFocus(suppliedResearchAnchor(item),runManifest,result)}>Focus source anchor: {item.id||item.gene||index+1}</button>)}
              {result.per_gene !== undefined &&
                (result.per_gene && typeof result.per_gene === 'object' && !Array.isArray(result.per_gene) ? Object.entries(result.per_gene).map(([gene, p]) => (
                  <div className="ancestry-row" key={gene}>
                    <span>{gene}</span>
                    <strong>
                      {Number.isFinite(p) && p >= 0 && p <= 1 ? `${(p * 100).toFixed(1)}% detection probability` : 'Detection probability unavailable'}
                    </strong>
                    {Number.isFinite(p) && p >= 0 && p <= 1 && <div style={{ width: p * 100 + "%" }} />}
                  </div>
                )) : <p role="status">Recorded detection-probability preview unavailable. Original values remain in Full run output and export.</p>)}
              {result.monthly !== undefined && (
                <LinePlot
                  rows={result.monthly}
                  xKey="month"
                  yKey="expected_benefit"
                  label="Expected diagnostic benefit by month"
                />
              )}
              {result.trace !== undefined && (
                <LinePlot
                  rows={result.trace}
                  xKey="time"
                  yKey="correct_posterior"
                  probability
                  label="Posterior probability of the correct SV"
                />
              )}
              {[
                "monthly",
                "selected",
                "groups",
                "breakpoint_coverage",
                "allocations",
                "reads",
              ]
                .filter((k) => result[k])
                .map((k) => (
                  <ToolResultDisclosure key={k} owner={runManifest} value={result[k]}>
                    <summary>{k.replaceAll("_", " ")}</summary>
                  </ToolResultDisclosure>
                ))}
              <ToolResultDisclosure owner={runManifest} value={result}>
                <summary>Full run output</summary>
              </ToolResultDisclosure>
            </>
          )}
        </div>
      </div>
      <section className="benchmark-section">
        <div className="panel-header">
          <h2>Benchmark artifacts</h2>
          <button onClick={() => setShowPlots(!showPlots)}>
            {showPlots ? "Hide figures" : "Preview figures"}
          </button>
        </div>
        <p>
          Published synthetic experiment snapshots, not patient observations.
          A historical snapshot is not evidence for the currently running engine.
          Manifests describe configurations, seeds and available source provenance.
        </p>
        <div className="artifact-links">
          {catalog.status==='pending'&&<p role="status">Loading published artifact catalog…</p>}
          {catalog.status==='failed'&&<div role="status"><p>Published artifact catalog unavailable: {catalog.error}</p><button onClick={catalog.retry}>Retry artifact catalog</button></div>}
          {readOnly&&<p>This is the current published artifact catalog, not the catalog captured by this historical run.</p>}
          {catalog.status==='ready'&&!artifacts.length&&<p>No published artifacts are available in this catalog. This is not a count of scientific evidence.</p>}
          {catalog.status==='ready'&&artifacts.length>0&&!files.length&&<p>No published artifacts for this research module. Other modules have catalog entries.</p>}
          {[...new Set(files.map(file=>file.setId||'unversioned'))].map(setId=>{
            const group=files.filter(file=>(file.setId||'unversioned')===setId),first=group[0];
            return <section key={setId} aria-label={first.label||'Unversioned artifacts'}>
              <h3>{first.label||'Unversioned artifacts'}</h3>
              <p>{first.status||'Version metadata unavailable'} · {first.modelVersion||'Model version unavailable'}</p>
              {first.source&&<p>Source: {first.source}</p>}
              {first.limitations&&<p>{first.limitations}</p>}
              {first.manifestUrl?<a href={first.manifestUrl} target="_blank" rel="noreferrer">View experiment manifest</a>:<p>Manifest unavailable.</p>}
              <div>{group.map((file) => (
            <a
              className="button"
              key={file.name}
              href={file.url}
              target="_blank"
              rel="noreferrer"
            >
              <Download size={12} />
              {file.name}
            </a>
              ))}</div>
            </section>;
          })}
        </div>
        {showPlots && (
          <div className="benchmark-figures">
            {files
              .filter((f) => f.name.endsWith(".png"))
              .slice(0, 12)
              .map((file) => (
                <figure key={file.url}>
                  <img src={file.url} alt={file.name.replaceAll("_", " ")} />
                  <figcaption>{file.label||'Unversioned artifact'} · {file.name}</figcaption>
                </figure>
              ))}
          </div>
        )}
      </section>
      <div className="saved-analyses">
        {ownedInspectionRequired&&!recordedInspection&&<p role="status">Preparing recorded output inspection.</p>}
        {admissionStatus?.owner===dispatchOwner&&admissionStatus.status.phase==='waiting'&&<p role="status">Waiting to open recorded output.</p>}
        {admissionStatus?.owner===dispatchOwner&&admissionStatus.status.phase==='refused'&&<p role="status">Recorded output could not be opened. The current draft and previous inspection are retained. {admissionStatus.status.reason}</p>}
        {originalStatusMessage&&<p role="status" aria-label="Original run status verification">{originalStatusMessage}</p>}
        {workspaceId&&<RecoveredComputationRuns workspaceId={workspaceId} actorId={actorId} action="research" readOnly={readOnly} onError={onError} recordedInspection={ownedInspectionRequired?recordedInspection??null:undefined} onInspectStart={historyIntent.begin} inspectionWaiting={ownedInspectionRequired&&!recordedInspection} onOpenRecorded={ownedInspectionRequired?inspectAdmittedRecovered:undefined} onRestore={async(record,{inspectionCurrent}={})=>{
          if(ownedInspectionRequired||!ownsInspectionCommand())return;
          const current=inspectionCurrent||historyIntent.begin();if(!current())return;
          const owner=JSON.stringify([workspaceId,kind]),manifest=await restoreComputationManifest(record);
          if(!current()||!activeTool.current.matches(owner))return;
          importJson.invalidate();
          if(inspectRecorded({id:record.id,kind:manifest.module,input:manifest.inputs,result:record.output,manifest}))onInspectRun?.(manifest,record.output);
        }} />}
        <h3>Saved research runs</h3>
        {(state.researchRuns || [])
          .slice()
          .reverse()
          .map((r,reverseIndex) => (
            <button
              key={r.id}
              disabled={ownedInspectionRequired&&!recordedInspection}
              onClick={async(event) => {
                if(!ownsInspectionCommand()||ownedInspectionRequired&&!recordedInspection)return;const focusInvoker=returnFocus.captureInvoker(event?.currentTarget);onInputIntent?.();
                importJson.invalidate();
                if(ownedInspectionRequired){if(await inspectAdmittedSaved(r,(state.researchRuns||[]).length-1-reverseIndex))returnFocus.bindInvoker(focusInvoker,workspaceFieldStore.value(inspectionEntry));return;}
                if(inspectRecorded({id:r.id,kind:r.kind,input:r.input??r.manifest?.inputs,resultInput:readOnly?r.input??r.manifest?.inputs:r.manifest?.inputs??r.input,result:r.result,manifest:r.manifest})){returnFocus.bindInvoker(focusInvoker,workspaceFieldStore.value(inspectionEntry));onInspectRun?.(r.manifest||null,r.result);}
              }}
            >
              {researchProjects.find((p) => p[0] === r.kind)?.[1]}
              <span>{r.result?.status||r.manifest?.status||'Status unavailable'}</span>
            </button>
          ))}
      </div>
    </section>
  );
}
