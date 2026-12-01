import React, { useState, useEffect, useRef, useLayoutEffect,useMemo,useInsertionEffect,useSyncExternalStore } from "react";
import {workspaceFieldStore} from './workspace-field-owner.js';
import {useOwnedNumericDraft} from './use-owned-numeric-draft.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import TrainingDatasetPreview from './TrainingDatasetPreview.jsx';
import {
  BrainCircuit,
  Play,
  Download,
  Dna,
  CheckCircle2,
  Loader2,
  Check,
  Circle,
  Clock,
  AlertTriangle,
} from "lucide-react";
import { api, download } from "./api.js";
import { trainingExample } from "../shared/training-example.js";
import {completedModelPresentation} from '../shared/completed-model-presentation.js';
import {createAnalysisRun,finishRemoteAnalysisRun,analysisCurrency,canonicalInput} from '../shared/analysis-run.js';
import { useWorkspaceJobs, workspaceJobs } from './use-workspace-jobs.js';
import { useWorkspaceField,writeWorkspaceToolUserDraft,writeWorkspaceToolDerivedDraft } from './use-workspace-field.js';
import ComputationPolicyControls from './ComputationPolicyControls.jsx';
import { useSubmissionIdentity } from './use-submission-identity.js';
import ToolDraftStatus from './ToolDraftStatus.jsx';
import JobMonitoringControls from './JobMonitoringControls.jsx';
import LocalComputationPolicyControls from './LocalComputationPolicyControls.jsx';
import {trainingHistory} from '../shared/training-history.js';
import {validatePretrained,pretrainedHistory} from '../shared/pretrained-input.js';
import {applicationLineage} from '../shared/application-lineage.js';
import RecoveredComputationRuns from './RecoveredComputationRuns.jsx';
import GenerationRecoveryQuarantines from './GenerationRecoveryQuarantines.jsx';
import {refreshGenerationHistory} from '../shared/generation-history-monitor.js';
import {useToolMutationPermission} from './use-tool-mutation-permission.js';
import {useScopedFileImport} from './use-scoped-file-import.js';
import {useScientificDestination,useScientificDestinationContext} from './scientific-destination-context.js';
import {readGenerationSubmission,readGenerationSubmissions,saveGenerationSubmission,prepareGenerationSubmission,executeGenerationSubmission,generationSubmissionRaw,reauthorizePreparedGeneration,archiveGenerationSubmission,quarantineGenerationRecovery,inspectGenerationRun} from '../shared/generation-submission.js';
import {MODEL_STEPS,datasetSummary,generationChecklist} from '../shared/model-task-clarity.js';
// Prototype A: presentation only, and kept in this file so the panel has no
// child-component import to resolve. Every control described already exists.
const READINESS_ICON={done:Check,todo:Circle,blocked:Clock};
function ReadinessChecklist({checklist}){
  return <section className="readiness" aria-label="Before this can run">
    <p className="readiness-summary" role="status">{checklist.summary}</p>
    <ul>{checklist.items.map(item=>{
      const Icon=READINESS_ICON[item.state]||Circle;
      return <li key={item.id} data-state={item.state}>
        <Icon size={14} aria-hidden="true"/>
        <span><strong>{item.label}</strong><small>{item.detail}</small></span>
      </li>;
    })}</ul>
  </section>;
}
function DatasetSummaryCard({summary}){
  return <section className="dataset-summary" data-status={summary.status} aria-label="What this dataset contains">
    <p className="dataset-summary-headline"><strong>{summary.headline}</strong></p>
    <p className="dataset-summary-detail">{summary.detail}</p>
    {summary.tasks.length>0&&<details className="dataset-summary-tasks">
      <summary>{summary.tasks.length===1?'The one thing it teaches':`The ${summary.tasks.length} things it teaches`}</summary>
      <ul>{summary.tasks.map(task=><li key={task}>{task}</li>)}</ul>
    </details>}
    {summary.problems.length>0&&<ul className="dataset-summary-problems">
      {summary.problems.map(problem=><li key={problem}><AlertTriangle size={13} aria-hidden="true"/>{problem}</li>)}
    </ul>}
  </section>;
}
import FunctionRequestChat from './FunctionRequestChat.jsx';
import GeneratedDnaScene from './GeneratedDnaScene.jsx';
const metricText=(value,digits)=>Number.isFinite(value)?value.toFixed(digits):'Unavailable';
const countText=value=>Number.isSafeInteger(value)&&value>=0?value.toLocaleString():'Unavailable';
function trainingLossPoints(losses){
  if(!Array.isArray(losses)||!losses.length||losses.length>10000||!losses.every(value=>Number.isFinite(value)&&value>=0))return null;
  const maximum=losses.reduce((max,value)=>Math.max(max,value),1);
  return losses.map((loss,index)=>`${10+(index/Math.max(1,losses.length-1))*340},${80-(loss/maximum)*70}`).join(' ');
}
export default function TrainingPanel({ work, userId, onError, onCreate, readOnly = false, mutationsAllowed = true, replaySnapshot = null }) {
  const destinationContext=useScientificDestinationContext();
  const mutationBlocked=readOnly||!mutationsAllowed;
  const capturePermission=useToolMutationPermission(work.id,!mutationBlocked);
  const actorEpoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
  const dispatchOwner=useMemo(()=>({}),[actorEpoch,work.id,readOnly,replaySnapshot?.key]),committedDispatch=useRef(null);
  useInsertionEffect(()=>{committedDispatch.current=dispatchOwner;return()=>{if(committedDispatch.current===dispatchOwner)committedDispatch.current=null;};},[dispatchOwner]);
  const ownsDispatch=()=>committedDispatch.current===dispatchOwner&&workspaceFieldStore.actorAvailable()&&workspaceFieldStore.actorVersion()===actorEpoch;
  const field = (key, value) => useWorkspaceField(work.id, 'training'+(readOnly?':replay:'+replaySnapshot?.key:''), key, value);
  const [taskChoice,setTaskChoice]=field('taskChoice','pretrained');
  const selectedTask=['pretrained','train','generate'].includes(taskChoice)?taskChoice:'pretrained',committedTask=useRef(null);
  useLayoutEffect(()=>{committedTask.current=selectedTask;return()=>{committedTask.current=null;};},[selectedTask,dispatchOwner]);
  useEffect(()=>{const task={'models.pretrained':'pretrained','models.train':'train','models.generate':'generate'}[destinationContext?.id];if(task&&ownsDispatch()&&destinationContext.controller.pending(destinationContext.scope,destinationContext.id))setTaskChoice(task);},[destinationContext,dispatchOwner]);
  function chooseTask(task){if(!ownsDispatch())return;destinationContext?.controller.cancel(destinationContext.scope,destinationContext.token);setTaskChoice(task);}
  const ownsTask=task=>ownsDispatch()&&committedTask.current===task;
  const destinations={pretrained:useScientificDestination('models.pretrained',{ready:selectedTask==='pretrained'}),train:useScientificDestination('models.train',{ready:selectedTask==='train'}),generate:useScientificDestination('models.generate',{ready:selectedTask==='generate'})};
  const [draftConfig, setConfig] = field('config',
      JSON.stringify(trainingExample, null, 2),
    ),
    [draftModelId, setModelId] = field('modelId', ""),
    [draftFunctionText, setFunctionText] = field('functionText',
      "DNA containing the EcoRI recognition site GAATTC",
    ),
    [requestTurns, setRequestTurns] = field('requestTurns', []),
    [draftResult, setResult] = field('result', null),
    [obsoleteBusy, retireBusy] = field('busy', false),
    [draftTemperature, setTemperature] = field('temperature', 0);
  const historical = readOnly ? trainingHistory(work.state) : null;
  const config = historical ? (historical.config === null ? '' : JSON.stringify(historical.config,null,2)) : draftConfig;
  const modelId = historical ? historical.modelId : draftModelId;
  const functionText = historical ? historical.functionText : draftFunctionText;
  const result = historical ? historical.result : draftResult;
  const temperature = historical ? historical.temperature : draftTemperature;
  const trainingPreviewOwner=useMemo(()=>({}),[work.id,userId,readOnly,replaySnapshot?.key]);
  const importDataset=useScopedFileImport({scope:JSON.stringify([work.id,'training-dataset',readOnly?replaySnapshot?.key:null]),readOnly,isOwnerCurrent:ownsDispatch,onImport:text=>writeWorkspaceToolUserDraft(setConfig,text),onError});
  const monitored = useWorkspaceJobs(work.id);
  const [trainingConsent,setTrainingConsent]=useState(false),[authorization,setAuthorization]=useState({trigger:'user'});
  const [generationAuthorization,setGenerationAuthorization]=useState({trigger:'user'});
  const [generationRecovery,setGenerationRecovery]=useState(null),[generationMessage,setGenerationMessage]=useState(''),[generationInventory,setGenerationInventory]=useState([]);
  const [unreadableGeneration,setUnreadableGeneration]=useState(null);
  const [generationLedgerInspection,setGenerationLedgerInspection]=useState(null);
  const [generationMonitorMessage,setGenerationMonitorMessage]=useState(null);
  const generationContext=useRef(null),generationFlight=useRef(null),generationIntent=useRef(0);
  const generationInput={modelId,function:functionText,maxTokens:100,temperature};
  const temperatureContext=useMemo(()=>({}),[dispatchOwner,modelId,functionText,work.state.genome,work.state.chrom,work.state.start,work.state.sequence,work.state.reference,work.state.sequenceRevision?.id,work.state.source,declaredSourceVersion(work.state)]);
  const temperatureDraft=useOwnedNumericDraft({value:temperature,owner:dispatchOwner,context:temperatureContext,readOnly:mutationBlocked,onCommit:next=>writeWorkspaceToolUserDraft(setTemperature,next),min:0,max:2,label:'Temperature'});
  const generationKey=JSON.stringify([userId,work.id,readOnly?replaySnapshot?.key:'live']);
  function refreshGenerationJobs(scope=generationKey){return refreshGenerationHistory({workspaceId:work.id,scope,readContext:()=>generationContext.current,service:workspaceJobs,onStatus:message=>setGenerationMonitorMessage(message?{key:scope,message}:null)});}
  useLayoutEffect(()=>{generationIntent.current++;const context={key:generationKey,input:canonicalInput(generationInput),allowed:!mutationBlocked};generationContext.current=context;return()=>{if(generationContext.current===context)generationContext.current=null;};},[generationKey,mutationBlocked,modelId,functionText,temperature,work.state.genome,work.state.chrom,work.state.start,work.state.sequence,work.state.sequenceRevision?.id]);
  useEffect(()=>{
    if(readOnly||!userId)return;
    let active=true;const initialInput=canonicalInput(generationInput),intent=generationIntent.current;
    try{
      const records=readGenerationSubmissions({userId,workspaceId:work.id}),record=records.at(-1)||null;setUnreadableGeneration(null);setGenerationInventory(records);setGenerationRecovery(record);
      if(record&&record.status!=='prepared')executeGenerationSubmission(record,{request:api}).then(outcome=>{if(active&&outcome&&intent===generationIntent.current){setGenerationRecovery(outcome.record);if(generationContext.current?.key===generationKey&&generationContext.current.allowed&&generationContext.current.input===initialInput&&!generationFlight.current)setResult(outcome.result);setGenerationMessage('Original generation reconciled from its durable identity; no new computation submitted.');}}).catch(error=>{if(active&&intent===generationIntent.current)setGenerationMessage(error.message);}).finally(()=>{if(active)return refreshGenerationJobs(generationKey);});
    }catch(error){setUnreadableGeneration({key:generationKey});setGenerationInventory([]);setGenerationRecovery(null);setGenerationMessage(`Generation recovery unavailable: ${error.message}`);}
    return()=>{active=false;};
  },[generationKey]);
  useEffect(()=>{if(!readOnly&&userId)try{setGenerationInventory(readGenerationSubmissions({userId,workspaceId:work.id}));}catch{/* The recovery effect preserves and reports unrecognized raw storage. */}},[generationRecovery,generationKey]);
  useEffect(()=>{
    if(readOnly||!userId)return;
    const changed=event=>{
      if(event.key!==`biolens:generation-submission:v1:${JSON.stringify([userId,work.id])}`)return;
      generationIntent.current++;
      try{const records=readGenerationSubmissions({userId,workspaceId:work.id});setGenerationInventory(records);setGenerationRecovery(previous=>records.find(record=>record.manifest.id===previous?.manifest.id)||null);setUnreadableGeneration(null);setGenerationMessage('Generation recovery changed in another tab. Original identities were reread; no computation submitted.');}
      catch(error){setGenerationInventory([]);setGenerationRecovery(null);setUnreadableGeneration({key:generationKey});setGenerationMessage(error.message);}
    };
    window.addEventListener('storage',changed);return()=>window.removeEventListener('storage',changed);
  },[generationKey,readOnly,userId,work.id]);
  async function archiveOriginalGeneration(record){
    if(mutationBlocked||busy||generationFlight.current)return;
    const context=generationContext.current,permission=capturePermission(),intent=++generationIntent.current,flight={};
    const owns=()=>intent===generationIntent.current&&generationContext.current===context&&context?.allowed&&permission();
    if(!owns())return;generationFlight.current=flight;setBusy(true);
    try{
      const outcome=await archiveGenerationSubmission(record,{request:api,isCurrent:owns});
      if(owns()){setGenerationInventory(outcome.records);setGenerationRecovery(previous=>outcome.records.find(item=>item.manifest.id===previous?.manifest.id)||null);setGenerationMessage('Original preparation and source verified in durable computation history; only this acknowledged local entry was archived. Unresolved identities remain local.');await workspaceJobs.refresh(work.id);}
    }catch(error){if(owns())setGenerationMessage(error.message);}
    finally{if(generationFlight.current===flight){generationFlight.current=null;setBusy(false);}}
  }
  async function preserveUnreadableGeneration(){
    if(mutationBlocked||busy||generationFlight.current)return;
    const context=generationContext.current,permission=capturePermission(),intent=++generationIntent.current,flight={};
    const owns=()=>intent===generationIntent.current&&generationContext.current===context&&context?.allowed&&permission();
    if(!owns())return;generationFlight.current=flight;setBusy(true);
    try{
      await quarantineGenerationRecovery({userId,workspaceId:work.id},{request:api,isCurrent:owns});
      if(owns()){setGenerationInventory([]);setGenerationRecovery(null);setUnreadableGeneration(null);setGenerationMessage('Unreadable original content verified in durable quarantine; the authenticated ledger was reconciled before resetting local recovery. Original client provenance cannot be reconstructed from unreadable content. Later remote work can still appear; server duplicate protections remain active.');await workspaceJobs.refresh(work.id);}
    }catch(error){if(owns())setGenerationMessage(error.message);}
    finally{if(generationFlight.current===flight){generationFlight.current=null;setBusy(false);}}
  }
  const trainingSubmission=useSubmissionIdentity(work.id,'training');
  const models = readOnly ? work.state.models || [] : monitored.models;
  const completedModelOptions=models.filter((m)=>m.status==='complete').map(record=>({record,presentation:completedModelPresentation(record)}));
  const selectedModelChoices=completedModelOptions.filter(item=>item.record.id===modelId);
  const selectedModelMetadata=selectedModelChoices.length===1?selectedModelChoices[0].presentation:null;
  // Admission for NEW generation only. Issued immutable requests keep their
  // existing flight/recovery ownership when the displayed model list refreshes.
  const generationSelection=useMemo(()=>({models,modelId,record:selectedModelChoices.length===1?selectedModelChoices[0].record:null}),[dispatchOwner,models,modelId,selectedModelChoices.length,selectedModelChoices[0]?.record]),committedGenerationSelection=useRef(null);
  useInsertionEffect(()=>{committedGenerationSelection.current=generationSelection;return()=>{if(committedGenerationSelection.current===generationSelection)committedGenerationSelection.current=null;};},[generationSelection]);
  const ownsGenerationSelection=()=>{if(committedGenerationSelection.current!==generationSelection||!generationSelection.record)return false;const current=generationSelection.models.filter(model=>model.id===generationSelection.modelId&&model.status==='complete');return current.length===1&&current[0]===generationSelection.record;};
  const [obsoleteCancellation,retireCancellation]=field('cancellingModel',null),[cancelMessage,setCancelMessage]=field('cancelMessage','');
  async function cancelModel(model){if(!ownsDispatch()||mutationBlocked||!capturePermission()()||cancellingModel)return;setCancellingModel(model.id);try{const job=await api(`/workspaces/${work.id}/models/${model.id}/cancel`,{});if(!ownsDispatch())return;setCancelMessage(`Training ${job.status}; cancellation ${job.cancellation?.status||'not requested'}. Only confirmed process termination counts as cancelled.`);await workspaceJobs.refresh(work.id);}catch(error){if(ownsDispatch())onError(error.message);}finally{if(ownsDispatch())setCancellingModel(null);}}
  const [pretrainedMode, setPretrainedMode] = field('pretrainedMode',"chat"), [pretrainedPrompt, setPretrainedPrompt] = field('pretrainedPrompt',"Explain what a gene is in two sentences."),
    [pretrainedResult, setPretrainedResult] = field('pretrainedResult',null), [obsoletePretrainedBusy,retirePretrainedBusy] = field('pretrainedBusy',false), [pretrainedMessages, setPretrainedMessages] = field('pretrainedMessages',[]);
  // A local request lock is not durable evidence that a server job is running.
  // Retire old cached flags only for the currently committed actor/field entry.
  useLayoutEffect(()=>{
    if(!ownsDispatch())return;
    if(obsoleteBusy)retireBusy(false);
    if(obsoletePretrainedBusy)retirePretrainedBusy(false);
    if(obsoleteCancellation!==null)retireCancellation(null);
  },[dispatchOwner]);
  const [localFlight,setLocalFlight]=useState(null);
  const currentFlight=localFlight?.owner===dispatchOwner?localFlight:null;
  const busy=!!currentFlight?.busy,pretrainedBusy=!!currentFlight?.pretrainedBusy,cancellingModel=currentFlight?.cancellingModel??null;
  function setFlight(key,value){
    if(!ownsDispatch())return;
    setLocalFlight(previous=>ownsDispatch()?{...(previous?.owner===dispatchOwner?previous:{owner:dispatchOwner}),[key]:value}:previous);
  }
  const setBusy=(value,operation='Generation recovery')=>{if(!ownsDispatch())return;setLocalFlight(previous=>ownsDispatch()?{...(previous?.owner===dispatchOwner?previous:{owner:dispatchOwner}),busy:value,operation:value?operation:null}:previous);},setPretrainedBusy=value=>setFlight('pretrainedBusy',value),setCancellingModel=value=>setFlight('cancellingModel',value);
  const pretrainedSubmission=useSubmissionIdentity(work.id,'pretrained');
  const pretrainedOwnerKey=JSON.stringify([userId,work.id,readOnly?replaySnapshot?.key:'live']),pretrainedOwner=useRef({key:pretrainedOwnerKey,mounted:true,generation:0});
  if(pretrainedOwner.current.key!==pretrainedOwnerKey){pretrainedOwner.current.mounted=false;pretrainedOwner.current={key:pretrainedOwnerKey,mounted:true,generation:0};}
  useEffect(()=>{const owner=pretrainedOwner.current;owner.mounted=true;return()=>{owner.mounted=false;setPretrainedBusy(false);};},[pretrainedOwnerKey]);
  useLayoutEffect(()=>{pretrainedOwner.current.generation++;},[pretrainedOwnerKey,mutationBlocked,pretrainedMode,pretrainedPrompt,pretrainedMessages]);
  function pretrainedInputIntent(){if(ownsDispatch())pretrainedOwner.current.generation++;}
  function beginPretrainedInspection(){
    if(!ownsDispatch())return()=>false;
    const owner=pretrainedOwner.current,generation=++owner.generation;
    return()=>ownsDispatch()&&owner.mounted&&pretrainedOwner.current===owner&&owner.generation===generation;
  }
  const storedPretrained=pretrainedHistory(work.state);
  async function runPretrained() {
    if (!ownsTask('pretrained') || mutationBlocked || !capturePermission()() || pretrainedBusy || busy || active) return;
    const owner=pretrainedOwner.current,generation=++owner.generation,isCurrent=()=>ownsDispatch()&&owner.mounted&&pretrainedOwner.current===owner&&owner.generation===generation;
    setPretrainedBusy(true); setPretrainedResult(null);
    try {
      const input=validatePretrained({mode:pretrainedMode,prompt:pretrainedPrompt,...(pretrainedMode==='chat'?{messages:pretrainedMessages}:{}),maxTokens:128,temperature:0});
      const response = await api(`/workspaces/${work.id}/pretrained-generate`, {...input,computation:pretrainedSubmission.begin(input),requesterApplication:applicationLineage()});
      if(isCurrent()){
        pretrainedSubmission.acknowledged();
        setPretrainedResult(response);
        if(input.mode==='chat'&&response.text)setPretrainedMessages(previous=>canonicalInput(previous)===canonicalInput(input.messages)?[...input.messages,{role:'user',content:input.prompt},{role:'assistant',content:response.text}]:previous);
      }
    } catch (error) { if(isCurrent()){pretrainedSubmission.rejected(error);onError(error.message);} }
    finally { if(ownsDispatch()&&owner.mounted&&pretrainedOwner.current===owner){setPretrainedBusy(false);try{await workspaceJobs.refresh(work.id);}catch(error){if(isCurrent())onError(error.message);}} }
  }
  useEffect(() => {
    if (readOnly) {
      return;
    }
    workspaceJobs.ensure(work.id);
  }, [work.id, readOnly, readOnly ? work.state : null]);
  useEffect(() => { const done = models.findLast(m => m.status === 'complete'); if (done) writeWorkspaceToolDerivedDraft(setModelId,id => id || done.id); }, [models]);
  async function train() {
    if (!ownsTask('train') || mutationBlocked || !capturePermission()() || pretrainedBusy || busy || active) return;
    setBusy(true,'Supervised training request');
    try {
      const parsed=JSON.parse(config);
      await api(
        "/workspaces/" + work.id + "/train",
        {...parsed,computation:trainingSubmission.begin(parsed,authorization)},
      );
      if(ownsDispatch()){
        trainingSubmission.acknowledged();
        await workspaceJobs.refresh(work.id);
      }
    } catch (e) {
      if(ownsDispatch()){
        trainingSubmission.rejected(e);
        onError(e.message);
      }
    } finally {
      if(ownsDispatch())setBusy(false);
    }
  }
  async function generate() {
    if (!ownsTask('generate') || !ownsGenerationSelection() || !temperatureDraft.canRun() || mutationBlocked || pretrainedBusy || busy || active) return;
    const canSubmit=capturePermission();
    if(!canSubmit())return;
    if(generationFlight.current)return;
    const capturedKey=generationKey,capturedInput=canonicalInput(generationInput),flight={},intent=++generationIntent.current;generationFlight.current=flight;
    const owns=()=>intent===generationIntent.current&&generationContext.current?.key===capturedKey&&generationContext.current.allowed&&generationContext.current.input===capturedInput;
    let refreshNeeded=false;
    setBusy(true,'DNA generation request');setGenerationMessage('');
    try {
      let record=readGenerationSubmission({userId,workspaceId:work.id},undefined,capturedInput);
      if(!record||record.status==='acknowledged'){
        record=await prepareGenerationSubmission({userId,workspaceId:work.id,input:generationInput,state:work.state,authorization:generationAuthorization});
        if(!owns()||!canSubmit())return;
        await saveGenerationSubmission(record);
      }
      if(owns()){setGenerationRecovery(record);setGenerationInventory(readGenerationSubmissions({userId,workspaceId:work.id}));}
      refreshNeeded=true;
      const outcome=await executeGenerationSubmission(record,{request:api,allowSubmit:true,isCurrent:()=>owns()&&canSubmit()});
      if(owns()&&outcome){setGenerationLedgerInspection(null);setGenerationRecovery(outcome.record);setGenerationInventory(readGenerationSubmissions({userId,workspaceId:work.id}));setResult(outcome.result);setGenerationMessage('Generation acknowledged; the next explicit run can use a new identity.');}
    } catch (e) {
      if(owns()){setGenerationMessage(e.message);onError(e.message);try{setGenerationRecovery(readGenerationSubmission({userId,workspaceId:work.id}));}catch{/* Original raw recovery remains untouched. */}}
    } finally {
      if(generationFlight.current===flight){generationFlight.current=null;setBusy(false);}
      if(refreshNeeded)await refreshGenerationJobs(capturedKey);
    }
  }
  const activeModels=models.filter(model=>['training','loading','cancelling'].includes(model.status)),active=activeModels.length>0;
  const activeReason=active?`Model run ${activeModels[0].id} is ${activeModels[0].status}.${activeModels.length>1?` ${activeModels.length-1} additional active model runs are listed in Training runs.`:''} Wait for completion or inspect its current status.`:null;
  const flightReason=pretrainedBusy?'Pretrained response request is pending. Wait for this original request.':busy?`${currentFlight.operation||'Model operation'} is pending. Wait for this original operation.`:activeReason;
  const sharedReason=mutationBlocked?(readOnly?'Historical snapshot: return to live to run a new model computation.':'Edit permission is required to run a model computation. Use an editable copy.'):flightReason;
  const pretrainedReason=sharedReason||(!pretrainedPrompt.trim()?'Enter a pretrained prompt.':pretrainedMode==='chat'&&pretrainedMessages.length>16?'Clear or shorten the conversation before another chat turn.':null);
  const trainReason=sharedReason;
  const generateReason=sharedReason||(temperatureDraft.dirty?'Commit or discard the temperature draft before generation.':!temperatureDraft.valid?temperatureDraft.error||'Enter a valid generation temperature.':!modelId?'Choose a completed model run before generation.':selectedModelChoices.length===0?'The selected completed model is unavailable. Choose a current completed run before generation.':selectedModelChoices.length>1?'The selected model identity is ambiguous. Inspect the recorded runs and choose a unique completed model before generation.':null);
  const generationReadiness=generationChecklist({modelId,modelChoices:selectedModelChoices.length,functionText,
    temperatureReady:temperatureDraft.valid&&!temperatureDraft.dirty,temperatureNote:temperatureDraft.error||temperatureDraft.guidance||'',blockedReason:sharedReason});
  const availabilityId=React.useId();
  const parsedTrainingConfig=useMemo(()=>{try{return JSON.parse(config);}catch{return null;}},[config]);
  const resultCurrency=result?.manifest?analysisCurrency(result.manifest,work.state,{modelId,function:functionText,maxTokens:100,temperature}):'incompatible';
  const modelTaskEyebrow=readOnly?'RECORDED MODEL CONTEXT':selectedTask==='pretrained'?'PRETRAINED LANGUAGE MODEL':selectedTask==='train'?'FUNCTION → DNA TRAINING':'UNAPPLIED DNA CANDIDATE';
  let modelTaskContext=readOnly?'Recorded task context':selectedTask==='pretrained'?'No training required':'Dataset and training settings';
  if(selectedTask==='generate'){
    if(!modelId)modelTaskContext=readOnly?'No recorded model selection':'Choose a completed model';
    else if(selectedModelChoices.length>1)modelTaskContext='Selected model is ambiguous';
    else if(!selectedModelMetadata)modelTaskContext='Selected model unavailable';
    else modelTaskContext=selectedModelMetadata.baseModel?`Recorded base: ${selectedModelMetadata.baseModel}`:'Recorded base unavailable';
  }
  return (
    <section className="optimization">
      {!readOnly&&!mutationsAllowed&&<p role="status" aria-label="Live project permissions">Read-only shared project: use an editable copy to run or save analyses. Inspection and exports remain available.</p>}
      <div className="section-title models-heading" data-model-heading-task={selectedTask}>
        <div>
          <span className="eyebrow">{modelTaskEyebrow}</span>
          <h2>Models</h2>
          <p>
            Use pretrained weights without training, fine-tune paired examples,
            or generate an unapplied DNA candidate.
          </p>
        </div>
        <span className="chip model-task-chip" aria-label="Model task context">
          <BrainCircuit size={15} />
          {modelTaskContext}
        </span>
      </div>
      {/* The numbered rail stays inline: these three buttons are this panel's
          own task controls, and their labels are unchanged. */}
      <div role="group" aria-label="Model task" className="model-steps">{MODEL_STEPS.map((step,index)=>
        <span key={step.id} className="model-step" data-active={selectedTask===step.id?true:undefined}>
          <span className="model-step-number" aria-hidden="true">{index+1}</span>
          <button type="button" aria-pressed={selectedTask===step.id} aria-describedby={`${availabilityId}-step-${step.id}`} onClick={()=>chooseTask(step.id)}>{step.label}</button>
          <small id={`${availabilityId}-step-${step.id}`} className="model-step-summary">{step.summary}</small>
        </span>)}</div>
      {[['pretrained',pretrainedReason],['train',trainReason],['generate',generateReason]].filter(([,reason])=>reason).map(([task,reason])=><p key={task} id={`${availabilityId}-${task}`} role="status" hidden={selectedTask!==task}>{reason}</p>)}
      {!readOnly&&flightReason&&<p role="status" aria-label="Model computation status">{flightReason}</p>}
      {active&&<button type="button" onClick={()=>chooseTask('train')}>View training runs</button>}
      <JobMonitoringControls workspaceId={work.id} readOnly={readOnly} compact/>
      <ToolDraftStatus workspaceId={work.id} compact/>
      <p className="assumption" hidden={selectedTask!=='train'}>
        {readOnly && "Historical snapshot: training and generation are disabled. "}
        The included examples teach restriction-site and peptide encoding tasks.
        They verify the training workflow; they do not establish general
        biological design capability. Upload curated function/DNA pairs and an
        independent validation set for your intended task.
      </p>
      <div data-model-task="pretrained" hidden={selectedTask!=='pretrained'}>
      {readOnly ? <section aria-label="Historical pretrained model context"><h3 ref={destinations.pretrained.headingRef} tabIndex={-1} data-scientific-destination="models.pretrained" data-scientific-unavailable="true">Pretrained model · historical results only</h3><p role="status">{storedPretrained.length?'Only pretrained results recorded in this historical snapshot are shown below.':'No recorded pretrained result in this snapshot; legacy panel-only conversations are unavailable.'} No current conversation is shown or executed in replay. Pretrained execution is unavailable in historical replay.</p></section> : <section className="studio-input pretrained-playground" aria-label="Pretrained model playground">
        <h3 ref={destinations.pretrained.headingRef} tabIndex={-1} data-scientific-destination="models.pretrained">Pretrained model playground · no training required</h3>
        <p>Run the original pretrained weights locally on the server. Chat uses SmolLM2-135M-Instruct; base completion uses SmolLM2-135M. These are small language models, not DNA design validators.</p>
        <label className="field-label" htmlFor="pretrained-mode">Pretrained mode</label>
        <select id="pretrained-mode" value={pretrainedMode} disabled={pretrainedBusy} onChange={event => { pretrainedInputIntent();writeWorkspaceToolUserDraft(setPretrainedMode,event.target.value); setPretrainedResult(null); setPretrainedMessages([]); }}>
          <option value="chat">Pretrained chat · SmolLM2-135M-Instruct</option><option value="base">Base text completion · SmolLM2-135M</option>
        </select>
        <label className="field-label" htmlFor="pretrained-prompt">Pretrained model prompt</label>
        <textarea ref={destinations.pretrained.fieldRef} id="pretrained-prompt" aria-label="Pretrained model prompt" rows={4} maxLength={12000} value={pretrainedPrompt} disabled={pretrainedBusy || readOnly} onChange={event => {pretrainedInputIntent();writeWorkspaceToolUserDraft(setPretrainedPrompt,event.target.value);}} />
        <button type="button" className="pretrained-run" disabled={Boolean(pretrainedReason)} aria-describedby={pretrainedReason?`${availabilityId}-pretrained`:undefined} onClick={runPretrained}>{pretrainedBusy ? "Loading / generating pretrained response…" : "Run pretrained model"}</button>
        {pretrainedMode === "chat" && pretrainedMessages.length > 0 && <><button type="button" disabled={pretrainedBusy} onClick={() => { pretrainedInputIntent();setPretrainedMessages([]); setPretrainedResult(null); }}>Clear pretrained conversation</button>
          <small>{pretrainedMessages.length / 2} turns in the local conversation draft. Successful runs are recorded separately with their exact input history; clearing this draft does not delete recorded runs.</small></>}
        <p>First use downloads and caches public Hugging Face weights; later runs reuse them. CUDA is used if available, otherwise CPU. One model job runs at a time, with a five-minute limit. Prompts exceeding model context are rejected, never silently truncated.</p>
        {pretrainedResult && <PretrainedResponse result={pretrainedResult} manifest={pretrainedResult.manifest}/>}

      </section>}
      {storedPretrained.length>0&&<section aria-label="Recorded pretrained runs"><h3>Recorded pretrained runs</h3>{storedPretrained.map(record=><details key={record.id}><summary>{record.manifest.inputs.mode} · {record.manifest.modelVersion} · {record.manifest.finishedAt}</summary><PretrainedResponse result={record.result} manifest={record.manifest}/></details>)}</section>}
      </div>
        <RecoveredComputationRuns workspaceId={work.id} actorId={userId} action="pretrained" readOnly={readOnly} onError={onError} onInspectStart={beginPretrainedInspection} onRestore={(record,{inspectionCurrent}={})=>{const current=inspectionCurrent||beginPretrainedInspection();if(current()&&pretrainedOwner.current.mounted&&pretrainedOwner.current.key===pretrainedOwnerKey)setPretrainedResult(record.output||{text:'No recorded output for this status.',limitations:record.error});}}/>
      {(pretrainedResult||pretrainedBusy)&&<button type="button" onClick={()=>chooseTask('pretrained')}>View pretrained response</button>}
      {readOnly && <p role="status">Historical inputs: {historical.config===null?'training dataset unavailable in this snapshot.':'recorded training dataset.'} {historical.input===null?'Generation request unavailable; example defaults are not substituted.':'Recorded generation request.'}</p>}
      <section data-model-task="train" hidden={selectedTask!=='train'}><div className="studio-grid">
        <div className="studio-input">
          <div className="panel-header">
            <h3 ref={destinations.train.headingRef} tabIndex={-1} data-scientific-destination="models.train">Train a model</h3>
            <button
              disabled={readOnly && historical.config===null}
              onClick={() => download("function-dna-dataset.json", config)}
            >
              Export dataset
            </button>
          </div>
          <div className="inline-actions">
            <label className="button">
              Import paired dataset
              <input
                type="file"
                disabled={readOnly}
                accept=".json"
                hidden
                onChange={importDataset}
              />
            </label>
            <button
              disabled={readOnly}
              onClick={() => {if(readOnly)return;importDataset.invalidate();writeWorkspaceToolUserDraft(setConfig,JSON.stringify(trainingExample, null, 2));}}
            >
              Reset example
            </button>
          </div>
          <DatasetSummaryCard summary={datasetSummary(config)}/>
          <TrainingDatasetPreview config={config} actorId={userId} owner={trainingPreviewOwner} readOnly={readOnly} sourceContext={{workspaceId:work.id,history:readOnly?replaySnapshot?.key:null}}/>
          <label className="field-label" htmlFor="training-config">
            Training configuration & function/DNA pairs
          </label>
          <label><input type="checkbox" checked={trainingConsent} onChange={event=>setTrainingConsent(event.target.checked)} /> Allow creating a training policy for this prepared dataset.</label>
          <small>Checking this box alone does not start training. A manual policy still requires Start supervised fine-tuning; an explicitly armed one-time automatic policy may start after server acceptance and continue after this panel closes. The separate Start supervised fine-tuning action does not require this policy-creation checkbox.</small>
          <ComputationPolicyControls workspaceId={work.id} action="training" provider="local-training" input={parsedTrainingConfig} readOnly={readOnly} mutationsAllowed={mutationsAllowed} consentGranted={trainingConsent && Boolean(parsedTrainingConfig)} onAuthorization={setAuthorization} onError={onError} />
          <textarea
            ref={destinations.train.fieldRef}
            id="training-config"
            className="json-editor"
            spellCheck="false"
            value={config}
            readOnly={readOnly}
            onChange={(e) => {importDataset.invalidate();writeWorkspaceToolUserDraft(setConfig,e.target.value);}}
          />
          <button
            className="primary run-solver"
            disabled={Boolean(trainReason)}
            aria-describedby={trainReason?`${availabilityId}-train`:undefined}
            onClick={train}
          >
            <Play size={15} />
            Start supervised fine-tuning
          </button>
          <small>
            Runs in a separate Python process. Downloads the pretrained model
            once, trains LoRA adapters, and saves checkpoints and metrics to
            your workspace. CPU and CUDA are supported.
          </small>
        </div>
        <div className="studio-output">
          <div className="panel-header">
            <h3>Training runs</h3>
          </div>
          {!models.length && (
            <div className="empty-solution">
              <BrainCircuit size={38} />
              <h3>A model built from your evidence</h3>
              <p>
                Training progress, losses and held-out evaluation will appear
                here. All runs are saved in version history.
              </p>
            </div>
          )}
          {cancelMessage&&<p role="status">{cancelMessage}</p>}
          {models
            .slice()
            .reverse()
            .map((m) => (
              <div className="training-run" key={m.id}>
                {['loading','training','cancelling'].includes(m.status)&&<button disabled={mutationBlocked||!!cancellingModel||m.status==='cancelling'} onClick={()=>cancelModel(m)}>Request training cancellation</button>}
                {m.cancellation&&<p>Cancellation {m.cancellation.status}. {m.cancellation.error}</p>}
                <div className="solver-status">
                  <CheckCircle2 size={18} />
                  <div>
                    <strong>{m.status}</strong>
                    <span>
                      {m.baseModel} ·{" "}
                      {typeof m.metrics?.device==='string'&&m.metrics.device?m.metrics.device:typeof m.device==='string'&&m.device?m.device:'Runtime device unavailable'}
                    </span>
                  </div>
                </div>
                {m.status === "failed" || m.status === "interrupted" ? (
                  <p>{m.error}</p>
                ) : null}
                {Number.isFinite(m.step)&&m.step>0&&Number.isFinite(m.steps)&&m.steps>0 && (
                  <div className="training-progress">
                    <progress max={m.steps} value={m.step} />
                    <span>
                      Step {m.step} / {m.steps} · loss {metricText(m.loss,4)}
                    </span>
                  </div>
                )}
                {m.metrics && (
                  <>
                    <div className="result-metric">
                      <span>
                        TRAINING LOSS ·{" "}
                        {countText(m.metrics.trainableParameters)}{" "}
                        TRAINABLE PARAMETERS
                      </span>
                      <strong>{metricText(m.metrics.trainLoss,4)}</strong>
                    </div>
                    {(
                      <p>
                        Held-out loss {metricText(m.metrics.validationLoss,4)} ·
                        perplexity {metricText(m.metrics.validationPerplexity,2)} ·{" "}
                        {countText(m.metrics.validationPairs)} pairs
                      </p>
                    )}
                    {trainingLossPoints(m.metrics.losses)!==null?<svg
                      className="loss-chart"
                      viewBox="0 0 360 90"
                      role="img"
                      aria-label="Training loss curve"
                    >
                      <polyline
                        fill="none"
                        stroke="#66dfb1"
                        strokeWidth="2"
                        points={trainingLossPoints(m.metrics.losses)}
                      />
                    </svg>:<p>Training loss curve unavailable: no complete finite nonnegative series within the 10,000-point display limit was recorded.</p>}
                    <div className="inline-actions">
                      {[
                        "adapter_model.safetensors",
                        "adapter_config.json",
                        "metrics.json",
                        "dataset.json",
                      ].map((file) => (
                        <a
                          className="button"
                          key={file}
                          href={
                            "api/workspaces/" +
                            work.id +
                            "/models/" +
                            m.id +
                            "/" +
                            file
                          }
                          download
                        >
                          <Download size={11} />
                          {file}
                        </a>
                      ))}
                    </div>
                  </>
                )}
              </div>
            ))}
        </div>
      </div>
      </section>
      {(result||generationRecovery)&&<button type="button" onClick={()=>chooseTask('generate')}>View generation preparation and candidate</button>}
      <div className="generation-panel">
        {/* Folded only while there is nothing recorded to act on; anything
            unresolved opens it, because that needs attention. */}
        <details className="generation-records" open={Boolean(generationRecovery||generationInventory.length||unreadableGeneration?.key===generationKey||generationLedgerInspection?.key===generationKey)}>
        <summary>Past requests, exports and recovery</summary>
        <p className="generation-records-note">Everything here looks at work already recorded. Opening it never starts a new run.</p>
        {!readOnly&&<button onClick={()=>{try{const raw=generationSubmissionRaw({userId,workspaceId:work.id});if(raw!==null)download('generation-original-recovery.json',raw);else setGenerationMessage('No local generation recovery record exists.');}catch(error){setGenerationMessage(error.message);}}}>Export original generation recovery</button>}
        {!readOnly&&unreadableGeneration?.key===generationKey&&<section aria-label="Unreadable generation recovery review">
          <p>Original local content is unreadable and has not been discarded. Export is optional and does not prove a file was saved. Preserve it in durable quarantine and reconcile the authenticated ledger before resetting. Any unresolved remote generation blocks this reset; unknown identities are never cleared. Oversized content or unavailable durable storage stays local for reviewed recovery.</p>
          <button disabled={mutationBlocked||busy} onClick={preserveUnreadableGeneration}>Preserve unreadable recovery and reconcile before reset</button>
        </section>}
        {!readOnly&&generationInventory.length>0&&<details><summary>Original generation requests ({generationInventory.length}/32)</summary>
          <p>Different inputs may prepare a separate request. Unresolved original identities are never discarded; the local inventory is limited to 32 requests / 1 MB. Export preserves the raw inventory, but does not silently free capacity or authorize another unresolved submission.</p>
          {generationInventory.map(record=><div key={record.manifest.id}>
            <span>{record.manifest.id} · {record.status} · {record.input.function}</span>
            <button disabled={busy} onClick={()=>{generationIntent.current++;setGenerationRecovery(record);}}>Choose original request</button>
            <button disabled={mutationBlocked||busy} onClick={()=>{generationIntent.current++;writeWorkspaceToolUserDraft(setModelId,record.input.modelId);writeWorkspaceToolUserDraft(setFunctionText,record.input.function);writeWorkspaceToolUserDraft(setTemperature,record.input.temperature);setGenerationRecovery(record);setGenerationMessage('Original inputs restored; no computation submitted.');}}>Restore original generation inputs</button>
            {record.status==='acknowledged'&&<button disabled={mutationBlocked||busy} onClick={()=>archiveOriginalGeneration(record)}>Archive acknowledged original request</button>}
          </div>)}
        </details>}
        {generationRecovery?.status==='prepared'&&canonicalInput(generationRecovery.input)!==canonicalInput(generationInput)&&<p role="status">Restore original generation inputs before reauthorizing this prepared request. Current policy controls belong to the current editor input, not another request.</p>}
        {generationRecovery?.status==='prepared'&&<button disabled={mutationBlocked||busy||canonicalInput(generationRecovery.input)!==canonicalInput(generationInput)} onClick={async()=>{
          if(generationFlight.current)return;const context=generationContext.current;
          if(!context?.allowed||context.input!==canonicalInput(generationRecovery.input)||context.input!==canonicalInput(generationInput)){setGenerationMessage('Restore original generation inputs before reauthorizing this prepared request.');return;}
          const intent=++generationIntent.current,flight={};generationFlight.current=flight;setBusy(true);
          try{const next=await reauthorizePreparedGeneration(generationRecovery,generationAuthorization,{request:api,isCurrent:()=>intent===generationIntent.current&&generationContext.current===context&&context?.allowed});if(intent===generationIntent.current){setGenerationRecovery(next);setGenerationInventory(readGenerationSubmissions({userId,workspaceId:work.id}));setGenerationMessage('Prepared request reauthorized after original ledger absence was checked. Its original identity is unchanged.');}}
          catch(error){if(intent===generationIntent.current)setGenerationMessage(error.message);}finally{if(generationFlight.current===flight){generationFlight.current=null;setBusy(false);}}
        }}>Reauthorize prepared generation with current policy</button>}
        {generationRecovery&&<button disabled={mutationBlocked||busy} onClick={async()=>{
          if(generationRecovery.status==='prepared'){setGenerationMessage('Prepared locally; this request has not been marked dispatched. No status request or computation was submitted. Restore its original inputs to review authorization or deliberately Generate.');return;}
          const context=generationContext.current,intent=++generationIntent.current;try{const outcome=await executeGenerationSubmission(generationRecovery,{request:api});if(intent===generationIntent.current&&generationContext.current===context&&context?.allowed&&outcome){setGenerationLedgerInspection(null);setGenerationRecovery(outcome.record);setResult(outcome.result);setGenerationMessage('Original recorded generation inspected; no computation submitted.');}}catch(error){if(intent===generationIntent.current&&generationContext.current===context)setGenerationMessage(error.message);}finally{await refreshGenerationJobs(generationKey);}
        }}>Inspect original generation status</button>}
        <RecoveredComputationRuns workspaceId={work.id} actorId={userId} action="generation" readOnly={readOnly} onError={onError} onInspectStart={()=>{
          const context=generationContext.current,intent=++generationIntent.current;
          return ()=>intent===generationIntent.current&&generationContext.current===context&&context?.key===generationKey&&context.allowed;
        }} onRestore={async(snapshot,{runId,inspectionCurrent}={})=>{
          const context=generationContext.current,intent=inspectionCurrent?null:++generationIntent.current;
          const owns=()=>generationContext.current===context&&context?.allowed&&(inspectionCurrent?inspectionCurrent():intent===generationIntent.current);
          if(!owns())return;
          try{
            const inspection=await inspectGenerationRun(snapshot,{userId,workspaceId:work.id},{runId,request:api,isCurrent:owns});
            if(owns()){
              if(inspection.kind==='ledger-only'){setResult(null);setGenerationLedgerInspection({key:generationKey,...inspection});setGenerationMessage('Recorded ledger inspected separately. Original client source is unavailable; no applicability or DNA candidate was inferred.');}
              else{setGenerationLedgerInspection(null);if(inspection.record){setGenerationRecovery(inspection.record);setGenerationInventory(readGenerationSubmissions({userId,workspaceId:work.id}));}setResult(inspection.result);setGenerationMessage('Original generation preparation and recorded output inspected; no new computation submitted.');}
            }
          }
          catch(error){if(owns())setGenerationMessage(error.message);}finally{await refreshGenerationJobs(generationKey);}
        }}/>
        {!readOnly&&generationLedgerInspection?.key===generationKey&&<section aria-label="Generation ledger inspection without client source">
          <h3>Recorded generation · source unavailable</h3>
          <p>{generationLedgerInspection.reason} Original client source and coordinate provenance are unavailable. This is ledger inspection only, not an applicable DNA candidate.</p>
          <p>Request {generationLedgerInspection.snapshot.id} · status {generationLedgerInspection.snapshot.status} · immutable input SHA-256 {generationLedgerInspection.snapshot.inputHash}.</p>
          <details open><summary>Original recorded input, output and status</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(generationLedgerInspection.snapshot,null,2)}</pre></details>
          <button onClick={()=>download(`generation-ledger-${generationLedgerInspection.snapshot.id}.json`,JSON.stringify(generationLedgerInspection.snapshot,null,2))}>Export original generation ledger without client source</button>
        </section>}
        <GenerationRecoveryQuarantines workspaceId={work.id} userId={userId} readOnly={readOnly}/>
        </details>
        {generationMessage&&<p role="status">{generationMessage}</p>}
        {generationMonitorMessage?.key===generationKey&&<p role="status" aria-label="Generation history monitoring">{generationMonitorMessage.message}</p>}
        {generationRecovery&&<p role="status">Generation identity {generationRecovery.manifest.id} · {generationRecovery.status}. Unconfirmed retries reuse this original immutable input; reload only reconciles stored status.</p>}
        <section data-model-task="generate" hidden={selectedTask!=='generate'}>
        <div className="panel-header">
          <h2 ref={destinations.generate.headingRef} tabIndex={-1} data-scientific-destination="models.generate">Generate a DNA candidate</h2>
          <Dna size={20} />
        </div>
        <label className="field-label">Trained model</label>
        <select
          aria-label="Trained model"
          disabled={readOnly}
          value={modelId}
          onChange={(e) => writeWorkspaceToolUserDraft(setModelId,e.target.value)}
        >
          <option value="">Select a completed run</option>
          {completedModelOptions
            .map(({record,presentation}) => (
              <option key={record.id} value={record.id}>
                {presentation.label}
              </option>
            ))}
        </select>
        <section aria-label="Selected completed model metadata">
          {selectedModelMetadata?<>
            <p className="model-metadata-headline"><strong>{selectedModelMetadata.name??`Training run ${selectedModelMetadata.id??'(no recorded name)'}`}</strong>{selectedModelMetadata.trainingPairs!==undefined&&selectedModelMetadata.trainingPairs!==null?` · taught on ${selectedModelMetadata.trainingPairs} examples`:''}{selectedModelMetadata.completedAt?` · finished ${selectedModelMetadata.completedAt}`:''}</p>
            <details className="model-metadata-record"><summary>Exactly what was recorded for this run</summary>
            <p>Training run: {selectedModelMetadata.id??'Unavailable'}. Recorded name: {selectedModelMetadata.name??'Unavailable — no recorded human name'}.</p>
            <p>Base model: {selectedModelMetadata.baseModel??'Unavailable'}. Base revision: {selectedModelMetadata.baseRevision??'Unavailable'}.</p>
            <p>Run method/version declaration: {selectedModelMetadata.method??'Unavailable'}.</p>
            <p>Training pairs: {selectedModelMetadata.trainingPairs??'Unavailable'} · Validation pairs: {selectedModelMetadata.validationPairs??'Unavailable'} · Recorded steps: {selectedModelMetadata.steps??'Unavailable'}.</p>
            <p>Recorded input SHA-256: {selectedModelMetadata.inputHash??'Unavailable'}.</p>
            <p>Completion time: {selectedModelMetadata.completedAt??'Unavailable'}. Creation time (not completion): {selectedModelMetadata.createdAt??'Unavailable'}.</p>
            {selectedModelMetadata.issues.map((issue,index)=><p key={index}>{issue}</p>)}
            <p>Recorded metadata only; missing fields are not reconstructed from current settings. Original run artifacts remain in Training runs. Counts, completion and loss do not establish biological function or generalization.</p>
            </details>
          </>:<p role="status">{!modelId?'Choose a completed run to inspect its recorded metadata.':selectedModelChoices.length>1?'Selected metadata is ambiguous: multiple completed records use this identifier. Inspect original run history.':'Selected completed model metadata is unavailable in the current displayed source.'}</p>}
        </section>
        {/* Prototype B: the plain-English way in. It only fills the field
            below, which stays editable and is still what gets submitted. */}
        {!readOnly&&<FunctionRequestChat turns={requestTurns} onTurns={next=>writeWorkspaceToolUserDraft(setRequestTurns,next)}
          disabled={mutationBlocked} disabledReason={sharedReason||''}
          onUse={request=>writeWorkspaceToolUserDraft(setFunctionText,request)}/>}
        <label className="field-label">Desired function</label>
        <textarea
          ref={destinations.generate.fieldRef}
          aria-label="Desired function"
          className="dna-input"
          style={{ fontFamily: "inherit" }}
          value={functionText}
          readOnly={readOnly}
          onChange={(e) => writeWorkspaceToolUserDraft(setFunctionText,e.target.value)}
        />
        <ReadinessChecklist checklist={generationReadiness}/>
        <div className="inline-actions">
          <label>
            Temperature (dimensionless sampling parameter, 0–2){" "}
            <input
              aria-label="Generation temperature"
              type="text"
              inputMode="decimal"
              value={temperatureDraft.raw}
              readOnly={mutationBlocked}
              aria-invalid={!temperatureDraft.valid}
              aria-describedby="generation-temperature-guidance"
              onChange={temperatureDraft.onChange}
              onKeyDown={temperatureDraft.onKeyDown}
            />
            <small id="generation-temperature-guidance" role={temperatureDraft.error?'alert':'status'}>{temperatureDraft.error||temperatureDraft.guidance||'Committed temperature. Press Enter to commit changes; Escape restores the last committed value.'}</small>
          </label>
          <LocalComputationPolicyControls workspaceId={work.id} action="generation" provider="local-generation"
            input={modelId?{modelId,function:functionText,maxTokens:100,temperature}:null} readOnly={readOnly || active || pretrainedBusy} mutationsAllowed={mutationsAllowed&&temperatureDraft.valid&&!temperatureDraft.dirty} isInputCurrent={temperatureDraft.canRun}
            onAuthorization={setGenerationAuthorization} onError={onError}/>
          <button
            className="primary"
            disabled={Boolean(generateReason)}
            aria-describedby={generateReason?`${availabilityId}-generate`:undefined}
            onClick={generate}
          >
            {busy ? <Loader2 size={14} className="spin" /> : <Play size={14} />}
            Generate DNA
          </button>
        </div>
        {result && (
          <>
            {/* Prototype C: the same returned sequence, shown as something you
                can look at. The exact text stays below it, unchanged. */}
            {result.sequence&&<GeneratedDnaScene sequence={result.sequence} requestText={functionText}/>}
            <details className="generated-dna-text" open={!result.sequence}>
              <summary>The sequence as text</summary>
              <pre className="sequence-result">
                {result.sequence || result.error ||
                  "The model generated an end-of-sequence token."}
              </pre>
            </details>
            <p className="assumption">{result.limitations}</p>
            <p className="assumption">Proposal {resultCurrency} · predicted sequence, not validated function. {resultCurrency!=='current'&&'This belongs to its original run; it can be opened separately, but cannot replace the current working DNA.'}</p>
            <button onClick={()=>download('dna-proposal.json',JSON.stringify(result,null,2))}>Export proposal and run inputs</button>
            <button
              disabled={readOnly || !result.sequence}
              onClick={() =>
                onCreate(result.sequence, "Generated DNA candidate",result.manifest)
              }
            >
              <Dna size={14} />
              Open candidate in genome workspace
            </button>
          </>
        )}
        </section>
      </div>
    </section>
  );
}
function PretrainedResponse({result,manifest}){
  return <div aria-label="Pretrained model response"><pre className="sequence-result">{result.text||'Model ended without additional text.'}</pre>
    <p>{result.model} · {result.device} · {result.promptTokens} input / {result.generatedTokens} generated tokens</p><p className="assumption">{result.limitations}</p>
    {manifest?<><p role="status">Recorded run {manifest.id} · {manifest.status}. Input SHA-256 {manifest.inputHash}. Model output is not biological validation.</p>
      <details><summary>Executed pretrained input</summary><pre>{JSON.stringify(manifest.inputs,null,2)}</pre></details>
      <button onClick={()=>download(`pretrained-${manifest.id}.json`,JSON.stringify({input:manifest.inputs,result:manifest.output,manifest},null,2))}>Export recorded pretrained run</button></>:<p role="status">Immutable provenance unavailable for this legacy panel-only response.</p>}
  </div>;
}
