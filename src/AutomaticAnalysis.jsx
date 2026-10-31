import {hasOwnedAutomaticJasparWorkerBorrow} from './owned-automatic-jaspar-catalog.js';
import {automaticAnalysisSourceManifest,automaticAnalysisStateFrame} from '../shared/automatic-input-state-frame.js';
import {useOwnedAutomaticReferenceInput} from './use-owned-automatic-reference-input.js';
import {automaticMotifStatus} from './automatic-motif-status.js';
import {workspaceFieldStore} from './workspace-field-owner.js';
import MotifThresholdField from './MotifThresholdField.jsx';
import MotifBackgroundFields from './MotifBackgroundFields.jsx';
import AutomaticLengthField from './AutomaticLengthField.jsx';
import {automaticLayerPlan} from '../shared/navigation-layer-producers.js';
import {useNavigationLayerProducer} from './use-navigation-layer-producer.js';
import {analysisCoordinateLabel,NativeAnalysisCoordinates} from './AnalysisCoordinatePresentation.jsx';
import {secondaryPointerActivation,framingActivation} from '../shared/platform-shortcuts.js';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {useSettingsDestination,SettingsControl,SettingsUnavailableTargets,useSettingsDisclosure} from './settings-destination-context.js';
import {settingsPrerequisiteIds} from '../shared/workspace-settings-destinations.js';
import {attachLocalAnalysisSnapshot} from '../shared/local-analysis-snapshot.js';
import {recordDiagnosticTrigger} from '../shared/commit-diagnostic.js';
import { automaticSource, bindLocalResult, importProfileCollection, MOTIF_COLLECTIONS, transcriptModel } from '../shared/automatic-analysis.js';
import {createPrimitiveExecutionKeyReader} from '../shared/primitive-execution-key-reader.js';
import { createAnnotationProvenance } from '../shared/annotation-provenance.js';
import {JASPAR_LIBRARY,loadJasparVertebrates} from '../shared/jaspar-library.js';
import {ResidueMappings,DraftCodonChanges} from './WorkingTranscriptDisclosure.jsx';
import JasparCollection,{useJasparCollectionController} from './JasparCollection.jsx';
import {usePublishProfileSettingsCatalog} from './use-publish-profile-settings-catalog.js';
import {automaticPresentationValue,updateAutomaticPresentation} from '../shared/automatic-result-presentation.js';
import {AutomaticPresentationContext,useResultPresentation} from './automatic-result-presentation-context.js';
import GuideConfiguration from './GuideConfiguration.jsx';
import OrfConfiguration from './OrfConfiguration.jsx';
import {orfCandidateDisclosure} from '../shared/orf-candidate-presentation.js';
import {useWorkspaceField,useWorkspaceFieldReceipt} from './use-workspace-field.js';
import {useTranscriptToolDependency} from './use-transcript-tool-dependency.js';
import {useScopedFileImport} from './use-scoped-file-import.js';
import {createLatestOnlyController} from '../shared/latest-only-controller.js';
import {transcriptSelectionKey} from '../shared/transcript-selection.js';
import {useTranscriptReadScope} from './use-transcript-read-scope.js';
import {createTranscriptCatalogReader,selectTranscriptCatalog,selectTranscriptPrioritySource} from '../shared/transcript-catalog.js';
import {projectTranscriptPrimer} from '../shared/transcript-primer-projection.js';
import {selectPrimerPair} from '../shared/primer-pair-selection.js';
import {useAutomaticDOMGate} from './use-automatic-dom-gate.js';
import {transcriptReferenceIntervals,transcriptDependencyPlan,qualifyTranscriptDependencySegments,localReferenceRequestIdentities,ordinaryTranscriptRequestIdentity} from '../shared/transcript-reference.js';
import AnalysisLayerControls from './AnalysisLayerControls.jsx';
import VariantConsequenceResults from './VariantConsequenceResults.jsx';
import {collectImportedVariants,prepareVariantRequest} from '../shared/variant-consequences.js';
import {isImportedTrack,sourceScopedImportedTracks} from '../shared/import-source-context.js';
import {useCompactVcfTracks} from './use-compact-vcf-tracks.js';
import {useCompactVariantRequest} from './use-compact-variant-request.js';
import {download} from './api.js';
import {persistentAnalysisSettings,restoreAutomaticSettings,preserveAutomaticRecovery,requestAnalysisLayer,executionLayerControls} from '../shared/local-analysis-preferences.js';
import {localExecutionDependencies} from '../shared/local-execution-memo.js';
import {recordOrdinaryTranscriptInputs,transcriptDiagnosticEnabled} from '../shared/transcript-dependency-diagnostic.js';
import {createOrdinaryReferenceLeaseOwner} from '../shared/ordinary-reference-lease-owner.js';
import {beginPhaseRender,endPhaseRender,phaseDiagnosticTask,recordWorkerPhase,recordPhasePublication} from '../shared/phase-diagnostic.js';
import {useCommitDiagnostic} from './use-commit-diagnostic.js';
import {bindSelectionOnlyResult} from '../shared/selection-only-binding.js';
import {groupMotifOverlaps} from '../shared/motif-overlap-groups.js';
import {MOTIF_ENGINE_VERSION} from '../shared/motif-scanner.js';
import MotifPredictionEvidence from './MotifPredictionEvidence.jsx';

const EMPTY_MODELS=[];
const EMPTY_SEGMENTS=[];
const unavailableOwnedReference=()=>false;

const defaults={motifs:true,collection:'',backgroundMode:'uniform',background:{A:.25,C:.25,G:.25,T:.25},profileThreshold:'',orfs:false,orfMinLength:30,guides:false,primers:false,primerLength:20,paused:false};
function readSettings(key) { try { return restoreAutomaticSettings(localStorage.getItem(key),defaults,localStorage.getItem(key+':quarantined-import')); } catch(error) { return {settings:{...defaults,collection:'quarantined-settings',motifBankQuarantined:true},recovery:{raw:null,status:'quarantined',requestedId:'quarantined-settings',error:'Saved settings storage is unavailable: '+error.message}}; } }

/** The worker owns bounded local compute only; presentation changes are not dependencies. */
export function useAutomaticAnalysis({state,selected,parsedSelected,transcripts=EMPTY_MODELS,preferredTranscript,variantRequest,range,owner='workspace',taskOwner,settings,navigationPlanOwner,domain='project',coverage,enabled=true,isSourceCurrent=null,acquireReference=null,referenceAccess=undefined,referenceReadAccess=undefined,referenceReadScope=null,referenceDependency=null,ownedReferenceInput=null,ownedCatalogConsumer=null}) {
  // Actual App supplies verified actor/auth/load/history identity. Owner fallback
  // keeps legacy isolated callers compatible; workspace strings are not actors.
  const workerOwner=taskOwner??owner;
  const referenceReader=referenceAccess===undefined?acquireReference:referenceAccess?.acquire;
  const referenceAuthority=referenceDependency??referenceAccess;
  const sourceIsCurrent=predicate=>{try{return (!ownedCatalogConsumer||ownedCatalogConsumer.isCurrent())&&(predicate==null||predicate()===true);}catch{return false;}};
  const remoteIsCurrent=()=>{try{return sourceIsCurrent(isSourceCurrent)&&(referenceAccess===undefined||!!referenceAccess&&referenceAccess.source?.assembly===state.genome&&referenceAccess.chrom===state.chrom&&referenceAccess.isCurrent()===true);}catch{return false;}};
  const paired=referenceReadAccess!==undefined&&referenceReadScope?.qualified===true;
  const physicalAccess=paired?referenceReadAccess:referenceAccess;
  const physicalReader=paired?physicalAccess?.acquire:referenceReader;
  const physicalAuthority=paired?physicalAccess:referenceAuthority;
  const physicalCurrent=()=>{try{return paired?sourceIsCurrent(isSourceCurrent)&&typeof referenceReadScope?.isCurrent==='function'&&referenceReadScope.isCurrent()===true&&!!physicalAccess&&physicalAccess.source?.assembly===state.genome&&physicalAccess.chrom===state.chrom&&physicalAccess.isCurrent()===true:remoteIsCurrent();}catch{return false;}};
  const physicalCurrentNow=physicalCurrent();
  const sourceScope=useRef(null);
  useLayoutEffect(()=>{const scope={predicate:isSourceCurrent};sourceScope.current=scope;return()=>{if(sourceScope.current===scope)sourceScope.current=null;};},[isSourceCurrent]);
  const ownsSource=()=>!!sourceScope.current&&sourceIsCurrent(sourceScope.current.predicate);
  const readReference=async(interval,purpose,signal,generation)=>{
    if(!remoteIsCurrent())throw Error('Current reference store acquisition is unavailable.');
    if(referenceReader){
      const lease=referenceReader({...interval,genome:state.genome,chrom:state.chrom,...(referenceAuthority?.source?{source:referenceAuthority.source}:{}),consumerId:'automatic-'+purpose,generation,purpose,signal});
      try{const covered=await lease.ready;if(!remoteIsCurrent()||covered.status!=='ready')throw Error(covered.error||'Reference coverage unavailable.');return {genome:state.genome,chrom:state.chrom,start:interval.start,end:interval.end,sequence:covered.sequence};}finally{lease.release();}
    }
    if(isSourceCurrent||referenceAccess!==undefined)throw Error('Current reference store acquisition is unavailable.');
    const response=await fetch('/api/region?'+new URLSearchParams({genome:state.genome,chrom:state.chrom,...interval,tracks:'false',purpose}),{signal});const data=await response.json();if(!response.ok)throw Error(data.error||'Reference request failed.');return data;
  };
  const transcript=useMemo(()=>{
    const selectedModel=parsedSelected===undefined?transcriptModel(selected):parsedSelected;
    return transcripts.find(model=>transcriptSelectionKey(model)===preferredTranscript)
      ||transcripts.find(model=>selectedModel&&transcriptSelectionKey(model)===transcriptSelectionKey(selectedModel))
      ||transcripts[0]||selectedModel||null;
  },[selected,parsedSelected,transcripts,preferredTranscript]);
  const [halo,setHalo]=useState(null);
  const models=useMemo(()=>transcripts.length?transcripts:transcript?[transcript]:EMPTY_MODELS,[transcripts,transcript]);
  const fullExons=!!(settings.primers&&settings.primerTemplate==='transcript');
  const requestIdentities=useMemo(()=>localReferenceRequestIdentities({state,owner,domain,models,fullExons}),[owner,domain,state.genome,state.chrom,state.start,state.sequence,state.reference.length,state.sourceVersion,state.sourceManifest?.sourceVersion,state.sourceManifest?.version,state.sourceManifest?.release,models,fullExons]);
  const haloIdentity=requestIdentities.halo;
  useEffect(()=>{
    if(!enabled||!sourceIsCurrent(isSourceCurrent)||settings.paused||domain!=='reference'||!settings.motifs||!state.sequence)return;
    const controller=new AbortController();let cancelled=false;
    const width=Math.min(99,Math.floor((100000-state.sequence.length)/2));
    const bounds=[{side:'left',start:Math.max(0,state.start-width),end:state.start},{side:'right',start:state.start+state.sequence.length,end:state.start+state.sequence.length+width}];
    Promise.all(bounds.map(async bound=>{
      if(cancelled||!sourceIsCurrent(isSourceCurrent))return {side:bound.side,sequence:'',unavailable:true};
      if(bound.end===bound.start)return {side:bound.side,sequence:''};
      try {const data=await readReference({start:bound.start,end:bound.end},'motif-halo',controller.signal,controller);if(data.genome!==state.genome||data.chrom!==state.chrom||data.start!==bound.start||data.end!==bound.end||data.sequence?.length!==bound.end-bound.start)throw new Error('Missing halo');return {side:bound.side,sequence:data.sequence};}catch{return {side:bound.side,sequence:'',unavailable:true};}
    })).then(parts=>{if(!cancelled&&sourceIsCurrent(isSourceCurrent))setHalo({identity:haloIdentity,...Object.fromEntries(parts.map(part=>[part.side,part.sequence])),partial:parts.some(part=>part.unavailable)});});
    return()=>{cancelled=true;controller.abort();};
  },[haloIdentity,enabled,settings.paused,settings.motifs,isSourceCurrent,referenceAccess,referenceReader]);
  const referenceIdentity=requestIdentities.transcript;
  const ordinaryIdentity=useMemo(()=>paired?ordinaryTranscriptRequestIdentity(referenceIdentity):referenceIdentity,[paired,referenceIdentity]);
  const ordinaryDiagnosticEnabled=transcriptDiagnosticEnabled(globalThis.window);
  const ordinaryDiagnosticKey=useMemo(()=>ordinaryDiagnosticEnabled?Object.freeze({}):null,[ordinaryDiagnosticEnabled,ordinaryIdentity]);
  const referenceDiagnosticKey=useMemo(()=>ordinaryDiagnosticEnabled?Object.freeze({}):null,[ordinaryDiagnosticEnabled,referenceIdentity]);
  const recordOrdinary=(phase,controller)=>{if(ordinaryDiagnosticEnabled)recordOrdinaryTranscriptInputs(globalThis.window,{phase,controller,ordinaryIdentity:ordinaryDiagnosticKey,referenceIdentity:referenceDiagnosticKey,models,readScope:referenceReadScope,physicalAccess,physicalReader,physicalSource:physicalAuthority?.source,sourceCurrent:isSourceCurrent,enabled,paused:settings.paused,primers:settings.primers,fullExons,paired,physicalCurrentNow});};
  const [completion,setCompletion]=useState(null);
  const selectedModel=parsedSelected===undefined?transcriptModel(selected):parsedSelected;
  const chosenKey=preferredTranscript||(selectedModel?transcriptSelectionKey(selectedModel):'');
  const selectedDependencyCurrent=sourceIsCurrent(referenceDependency?.isCurrent);
  const demandToken=useMemo(()=>Object.freeze({}),[referenceIdentity,chosenKey,referenceDependency?.token,referenceDependency?.isCurrent,selectedDependencyCurrent]);
  const committedDemand=useRef(null);
  useLayoutEffect(()=>{committedDemand.current=demandToken;return()=>{if(committedDemand.current===demandToken)committedDemand.current=null;};},[demandToken]);
  const [dependencyState,setDependencyState]=useState(null);
  const ordinaryLeaseOwner=useMemo(()=>paired?createOrdinaryReferenceLeaseOwner():null,[paired,workerOwner,physicalAccess,physicalReader]);
  useEffect(()=>()=>ordinaryLeaseOwner?.dispose(),[ordinaryLeaseOwner]);
  useEffect(()=>{recordOrdinary('dependencies',null);},[ordinaryIdentity,enabled,settings.paused,settings.primers,settings.primerTemplate,isSourceCurrent,physicalAccess,physicalReader,physicalAuthority?.actorId,physicalAuthority?.source,referenceReadScope,physicalCurrentNow]);
  useEffect(()=>{
    if(!enabled||!sourceIsCurrent(isSourceCurrent)||settings.paused||!transcript||state.genome==='custom'||transcript.chrom&&transcript.chrom!==state.chrom||transcript.genome&&transcript.genome!==state.genome||paired&&!physicalCurrentNow){ordinaryLeaseOwner?.dispose();return;}
    const qualified=!!physicalAuthority?.source&&typeof physicalAuthority?.actorId==='string';
    const needed=qualified?transcriptDependencyPlan(models,state,{fullExons,selectedModelKey:paired?undefined:chosenKey}):transcriptReferenceIntervals(models,state,{fullExons});
    const missing=needed.intervals;
    if(needed.error){ordinaryLeaseOwner?.dispose();setCompletion({identity:ordinaryIdentity,segments:[],error:needed.error});return;}
    if(!missing.length){ordinaryLeaseOwner?.dispose();setCompletion({identity:ordinaryIdentity,segments:[]});return;}
    const controller=new AbortController(),leases=[];let stopped=false,physicalGeneration;
    recordOrdinary('setup',controller);
    const owns=()=>!stopped&&physicalCurrent()&&(!physicalGeneration||physicalGeneration.isCurrent());
    (async()=>{
      if(paired)physicalGeneration=ordinaryLeaseOwner.open({identity:ordinaryIdentity,isCurrent:physicalCurrent,acquire:physicalReader,query:{source:physicalAuthority.source,genome:state.genome,chrom:state.chrom,consumerId:'automatic-transcript-flank',purpose:'transcript-flank'},intervals:missing});
      const segments=[];
      for(const interval of qualified?needed.acquisitionOrder:missing){
        if(!sourceIsCurrent(isSourceCurrent))return;
        if(qualified){
          if(!physicalCurrent()||typeof physicalReader!=='function')throw Error('Current reference store acquisition is unavailable.');
          const lease=paired?physicalGeneration.acquire(interval):physicalReader({source:physicalAuthority.source,genome:state.genome,chrom:state.chrom,start:interval.start,end:interval.end,consumerId:'automatic-transcript-flank',generation:controller,purpose:'transcript-flank',signal:controller.signal});if(!paired)leases.push(lease);
          const ready=paired?await physicalGeneration.ready(lease):await lease.ready;if(!owns()||ready.status!=='ready')throw Error(ready.error||'Reference coverage unavailable.');segments.push(lease.coverage());continue;
        }
        const segment=await readReference(interval,'transcript-flank',controller.signal,controller);
        if(segment.genome!==state.genome||segment.chrom!==state.chrom||segment.start!==interval.start||segment.end!==interval.end||segment.sequence?.length!==interval.end-interval.start)throw new Error('Reference completion identity mismatch.');
        segments.push(segment);
      }
      const raw=qualified?{plan:needed,segments,actorId:physicalAuthority.actorId,source:physicalAuthority.source,isCurrent:owns}:null;
      const value=paired?{raw}:qualified?qualifyTranscriptDependencySegments(raw):{segments};
      if(owns())setCompletion({identity:ordinaryIdentity,...value});
    })().catch(error=>{if(!stopped)physicalGeneration?.fail();for(const lease of leases)lease.release();if(!stopped&&sourceIsCurrent(isSourceCurrent))setCompletion({identity:ordinaryIdentity,segments:[],error:error.message});});
    return()=>{recordOrdinary('cleanup',controller);stopped=true;controller.abort();physicalGeneration?.cancel();for(const lease of leases)lease.release();};
  },[ordinaryIdentity,enabled,settings.paused,settings.primers,settings.primerTemplate,isSourceCurrent,physicalAccess,physicalReader,physicalAuthority?.actorId,physicalAuthority?.source,referenceReadScope,physicalCurrentNow]);
  // Selection adds demand independently; it never cancels ordinary completion.
  useEffect(()=>{
    if(!enabled||settings.paused||!physicalReader||!physicalAuthority?.source||!physicalCurrent()||!chosenKey)return;
    const controller=new AbortController(),leases=[];
    const current=()=>!controller.signal.aborted&&committedDemand.current===demandToken&&physicalCurrent()&&sourceIsCurrent(referenceDependency?.isCurrent);
    if(!current())return;
    const plan=transcriptDependencyPlan(models,state,{fullExons,selectedModelKey:chosenKey});
    if(plan.error||plan.selectionStatus!=='selected')return;
    setDependencyState({token:demandToken,status:'loading'});
    void(async()=>{
      for(const interval of plan.parts.filter(part=>part.context)){
        if(!current())return;
        const lease=physicalReader({source:physicalAuthority.source,genome:state.genome,chrom:state.chrom,start:interval.start,end:interval.end,consumerId:'automatic-selected-transcript',generation:demandToken,purpose:'transcript-flank',signal:controller.signal,dependency:{context:'transcript-tool',token:referenceDependency?.token??demandToken,isCurrent:current}});leases.push(lease);
        const result=await lease.ready;if(!current())return;if(result.dependencyState?.status==='failed')throw Error(result.dependencyState.reason);if(result.status!=='ready')throw Error(result.error||'Selected transcript dependency unavailable.');
      }
      if(current())setDependencyState({token:demandToken,status:'ready'});
    })().catch(()=>{if(current())setDependencyState({token:demandToken,status:'failed',reason:'Selected transcript dependency delivery failed; ordinary reference completion remains available.'});}).finally(()=>{for(const lease of leases)lease.release();});
    return()=>{controller.abort();for(const lease of leases)lease.release();};
  },[referenceIdentity,enabled,settings.paused,physicalReader,isSourceCurrent,physicalAccess,physicalAuthority?.source,referenceReadScope,physicalCurrentNow,demandToken]);
  const completedReference=useMemo(()=>{
    if(completion?.identity!==ordinaryIdentity)return null;
    if(!completion.raw)return paired?{...completion,identity:referenceIdentity}:completion;
    // This captured full scientific owner qualifies retained bytes anew. Old
    // workers and old outputs retain their original qualification callback.
    const raw=completion.raw,isCurrent=()=>raw.isCurrent()&&remoteIsCurrent();
    try{return {identity:referenceIdentity,...qualifyTranscriptDependencySegments({...raw,isCurrent})};}
    catch{return {identity:referenceIdentity,segments:[],isCurrent,error:'Transcript reference qualification is unavailable.'};}
  },[completion,ordinaryIdentity,referenceIdentity,referenceAccess,isSourceCurrent,paired]);
  const completionCurrent=!completedReference?.isCurrent||completedReference.isCurrent();
  const completionScope=useRef(null);
  useLayoutEffect(()=>{completionScope.current=completedReference;return()=>{if(completionScope.current===completedReference)completionScope.current=null;};},[completedReference]);
  // Never structured-clone histories, tracks, or saved jobs into scientific workers.
  const currentHalo=halo?.identity===haloIdentity?halo:null;
  const sourceManifest=useMemo(()=>automaticAnalysisSourceManifest(state),[state.sourceManifest?.validated,state.sourceManifest?.geneticCode,state.sourceManifest?.transl_table,state.sourceManifest?.sourceVersion,state.sourceManifest?.version,state.sourceManifest?.release]);
  const referenceSegments=completionCurrent?completedReference?.segments||EMPTY_SEGMENTS:EMPTY_SEGMENTS;
  const workerQualification=referenceSegments.length?completedReference?.isCurrent:undefined;
  const qualificationByInput=useRef(new WeakMap());
  const completionCoverage=useMemo(()=>completedReference?{status:!completionCurrent?'unavailable':completedReference.error?'failed':'ready',versionStatus:completionCurrent?completedReference.versionStatus??'unverified':'unverified',sourceVersion:completionCurrent?completedReference.sourceVersion??null:null,limitation:completionCurrent&&completedReference.versionStatus==='verified'?null:'Transcript flank source version is unverified; no provider snapshot guarantee.'}:null,[completedReference,completionCurrent]);
  const input=useMemo(()=>({state:(ownedReferenceInput&&sourceIsCurrent(isSourceCurrent)?ownedReferenceInput.frameState(sourceManifest,referenceSegments,currentHalo):null)??automaticAnalysisStateFrame(state,sourceManifest,referenceSegments,currentHalo),range,owner,transcript,transcripts:models,variantRequest,settings,domain,coverage:coverage||completionCoverage?{...coverage,...(completionCoverage?{referenceCompletion:completionCoverage}:{}),halo:currentHalo?{left:currentHalo.left.length,right:currentHalo.right.length,partial:currentHalo.partial}:'pending'}:undefined}),[state.sequence,state.reference,state.genome,state.chrom,state.start,state.sourceVersion,sourceManifest,state.sequenceRevision,state.draftMappingUnknown,referenceSegments,currentHalo,range,owner,transcript,models,variantRequest,settings,domain,coverage,completionCoverage,workerQualification,ownedReferenceInput]);
  // Compare the exact serialized mapping only when its immutable array changes.
  // Acknowledgment may replace draft segment objects without changing this key.
  const segmentsToken=useMemo(()=>JSON.stringify(state.sequenceRevision?.segments),[state.sequenceRevision?.segments]);
  const keyReader=useRef(null);
  const ownedKeyReader=ownedReferenceInput?.executionKeyReader;
  if(ownedKeyReader)keyReader.current=ownedKeyReader;
  else if(!keyReader.current||typeof keyReader.current.clear==='function')keyReader.current=createPrimitiveExecutionKeyReader();
  const key=useMemo(()=>keyReader.current.readExecutionKey(input),localExecutionDependencies(input,segmentsToken)),[workerCompleted,setCompleted]=useState(null),[nonce,setNonce]=useState(0);
  const completed=workerCompleted?.taskOwner===workerOwner?workerCompleted:null;
  const queueRef=useRef(null);
  const refreshNonce=useRef(nonce);
  useEffect(()=>{
    let worker,dispatched=null,failedNonce=null;
    const createWorker=()=>{
      const next=new Worker(new URL('./automatic-analysis.worker.js',import.meta.url),{type:'module'});
      worker=next;
      next.onmessage=({data})=>{if(worker===next){recordWorkerPhase(globalThis.window,data);queue.complete(data);}};
      next.onerror=()=>{if(worker!==next)return;queue.fail(new Error('Local analysis worker failed; run again to retry.'));next.terminate();worker=null;queue.reset();};
    };
    // Recreate a failed worker only for a new request, never an unbounded
    // crash/restart loop when the script or execution environment is broken.
    const queue=createLatestOnlyController({
      send:task=>{
        if(!ownsSource())throw Error('Reference source authority retired.');
        const qualifiedCurrent=task.input.state.analysisReferenceSegments.length?qualificationByInput.current.get(task.input):undefined;
        if(qualifiedCurrent&&!qualifiedCurrent())throw Error('Transcript reference completion authority retired.');
        dispatched={id:task.id,input:task.input,refreshNonce:refreshNonce.current,sourceCurrent:sourceScope.current.predicate,qualifiedCurrent};
        if(failedNonce===refreshNonce.current)throw Error('Local analysis worker failed; run again to retry.');
        if(!worker)createWorker();
        worker.postMessage(phaseDiagnosticTask(globalThis.window,task));
      },
      cancel:task=>{
        const currentWorker=worker;if(!currentWorker)return;
        try{currentWorker.postMessage({type:'cancel',id:task.id});}
        catch(error){worker=null;failedNonce=refreshNonce.current;currentWorker.terminate();throw error;}
      },
      publish:message=>{
        if(!ownsSource()||dispatched?.sourceCurrent!==sourceScope.current.predicate||dispatched?.qualifiedCurrent&&(!dispatched.qualifiedCurrent()||dispatched.qualifiedCurrent!==completionScope.current?.isCurrent))return;
        if(globalThis.window?.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled===true)recordPhasePublication(globalThis.window,{stage:'worker',publisher:queue,requestId:message.id,result:message.result});
        setCompleted({...message,taskOwner:workerOwner,dispatchedInput:dispatched?.id===message.id?dispatched.input:null,refreshNonce:dispatched?.id===message.id?dispatched.refreshNonce:null,sourceCurrent:dispatched.sourceCurrent,qualifiedCurrent:dispatched.qualifiedCurrent});
      },
    });
    queueRef.current=queue;
    return()=>{queue.dispose();let retired=worker;worker=null;dispatched=null;if(queueRef.current===queue)queueRef.current=null;retired?.terminate();retired=null;};
  },[workerOwner,isSourceCurrent,ownedReferenceInput,ownedCatalogConsumer]);
  // This exact source slot spans Worker incarnations while the P input remains
  // selected. A temporary source guard failure may terminate/retry a Worker;
  // it must not consume and then revive an already-released physical slot.
  // Declared AFTER transport setup so actual cleanup terminates before ACK.
  useEffect(()=>{const held=ownedReferenceInput?.claim('worker');return()=>held?.release();},[ownedReferenceInput]);
  useEffect(()=>{const held=ownedCatalogConsumer?.claim('worker');return()=>held?.release();},[ownedCatalogConsumer]);
  useEffect(()=>{
    const queue=queueRef.current;queue?.invalidate();
    refreshNonce.current=nonce;
    if(!enabled||!sourceIsCurrent(isSourceCurrent)||settings.paused||settings.catalogPending||!state.sequence)return;
    // The passive effect already runs after commit. The latest-only controller
    // bounds bursts to one active and one replaceable pending request; a second
    // timer task adds scheduling latency without providing an additional bound.
    qualificationByInput.current.set(input,workerQualification);
    queue?.submit({key,input});
    return()=>{queue?.invalidate();};
  },[key,nonce,settings.paused,enabled,isSourceCurrent,workerOwner,workerQualification,ownedCatalogConsumer]);
  const resultQualificationCurrent=value=>!value?.qualifiedCurrent||value.qualifiedCurrent===workerQualification&&sourceIsCurrent(value.qualifiedCurrent);
  const current=completed?.key===key&&completed?.sourceCurrent===isSourceCurrent&&sourceIsCurrent(isSourceCurrent)&&resultQualificationCurrent(completed);
  const fullResult=useMemo(()=>enabled&&sourceIsCurrent(isSourceCurrent)&&resultQualificationCurrent(completed)&&completed?.sourceCurrent===isSourceCurrent&&!settings.catalogPending?bindLocalResult(completed,input,key):null,[completed,key,state.sequenceRevision?.id,enabled,settings.catalogPending,isSourceCurrent,workerQualification,completionCurrent]);
  const fullBaseline=useRef(null);
  const boundResult=useMemo(()=>fullResult||(enabled&&sourceIsCurrent(isSourceCurrent)&&resultQualificationCurrent(fullBaseline.current)&&fullBaseline.current?.taskOwner===workerOwner&&fullBaseline.current?.sourceCurrent===isSourceCurrent&&!settings.catalogPending&&!completed?.error?bindSelectionOnlyResult(fullBaseline.current,input,nonce):null),[fullResult,completed,input,nonce,enabled,settings.catalogPending,isSourceCurrent,workerOwner,workerQualification,completionCurrent]);
  useLayoutEffect(()=>{if(globalThis.window?.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled===true)recordPhasePublication(globalThis.window,{stage:'bind',publisher:queueRef.current,requestId:completed?.id,previous:completed?.result,result:boundResult});},[completed,boundResult]);
  useLayoutEffect(()=>{
    // Only a committed full-key binding can establish an acknowledged baseline.
    // Never promote partial output, an explicit refresh, or an aborted render.
    if(enabled&&!settings.paused&&!settings.catalogPending&&!completed?.error&&fullResult&&completed?.refreshNonce===nonce)
      fullBaseline.current={result:fullResult,dispatchedInput:input,refreshNonce:nonce,sourceCurrent:isSourceCurrent,taskOwner:workerOwner,qualifiedCurrent:completed.qualifiedCurrent};
    else if(!boundResult?.presentation||!enabled||settings.paused||settings.catalogPending||completed?.error||fullBaseline.current?.refreshNonce!==nonce)
      fullBaseline.current=null;
  },[fullResult,boundResult,input,nonce,enabled,settings.paused,settings.catalogPending,completed,isSourceCurrent]);
  useLayoutEffect(()=>()=>{fullBaseline.current=null;},[]);
  const analysisStatus=!enabled?'disabled during replay':!sourceIsCurrent(isSourceCurrent)||!state.sequence?'unavailable':settings.paused?'paused':settings.catalogPending?'loading profile collection':!current?'pending':completed.error?'failed':'ready';
  const fallbackPlanOwner=useMemo(()=>({}),[owner,settings,domain,state.genome,state.chrom,state.start,state.sequence,state.sequenceRevision?.id]);
  const navigationPlan=useMemo(()=>automaticLayerPlan({input,result:fullResult,current,status:analysisStatus,enabled}),[input,fullResult,current,analysisStatus,enabled]);
  const planOwner=navigationPlanOwner??fallbackPlanOwner;
  // Zero enabled layers carry diagnostic metadata, not a biological result.
  // Keep that reader within its actual task/plan scope across coordinates;
  // source permission is still checked by the ORIGINAL committed callback.
  const emptyNavigationOwner=useMemo(()=>({}),[planOwner,workerOwner,owner,enabled]);
  const emptyNavigation=enabled===true&&navigationPlan.known===true&&navigationPlan.empty===true;
  const scientificNavigationOwner=useMemo(()=>({}),[key,input,enabled,analysisStatus,fullResult,isSourceCurrent]);
  const navigationOwner=emptyNavigation?emptyNavigationOwner:scientificNavigationOwner;
  const navigationLayers=useNavigationLayerProducer({owner:navigationOwner,planOwner,isCurrent:()=>sourceIsCurrent(isSourceCurrent),read:()=>navigationPlan});
  return {navigationLayers,status:analysisStatus,result:sourceIsCurrent(isSourceCurrent)?boundResult:null,error:current?completed.error:null,referenceError:completedReference?.error,referenceCompletion:referenceAccess!==undefined&&!referenceAccess||!completionCurrent?{status:'unavailable',versionStatus:'unverified',sourceVersion:null}:completedReference?{status:completedReference.error?'failed':'ready',versionStatus:completedReference.versionStatus??'unverified',sourceVersion:completedReference.sourceVersion??null}:null,referenceDependencyState:dependencyState?.token===demandToken?dependencyState:null,runNow:()=>setNonce(value=>value+1)};
}

export default function AutomaticAnalysis({state:workingState,selected,selectionIntent,selectedPrimerPair,selectedPrimerGate,onSelectPrimerPair,tracks=[],range:workingRange,owner,taskOwner,actorId,onSelect,onAnnotate,onResults,onNavigationLayers,reference,referenceInput,jasparInput,referenceLocation,referenceAccess=undefined,referenceReadAccess=undefined,browsingReference=false,draft,enabled=true,presentationVisible=true,layout='studio',guideDraftOwner,isGuideDraftCurrent}) {
  const phaseRender=beginPhaseRender(globalThis.window,'AutomaticAnalysis');
  useCommitDiagnostic('AutomaticAnalysis');
  const storageKey='biolens:automatic-local:v1';
  const [restoredSettings]=useState(()=>readSettings(storageKey));
  const [settings,setSettings]=useState(restoredSettings.settings),[settingsRecovery,setSettingsRecovery]=useState(restoredSettings.recovery);
  const profileImportRef=useRef(null);
  const changeProfiles=useCallback(profileIds=>{profileImportRef.current?.invalidate();setSettings(previous=>({...previous,profileIds}));},[]);
  // Manual commands are session-local and owner-scoped, never saved preferences.
  const [layerRequests,setLayerRequests]=useState({owner:null,nonces:{}});
  useEffect(()=>{setLayerRequests({owner,nonces:{}});},[owner]);
  // Presentation lives outside the conditional result subtree and scientific
  // settings: refreshing results must not collapse sections or invalidate scans.
  const [disclosures,setDisclosures]=useWorkspaceField(owner,'automatic-presentation:'+layout,'input',{});
  const [resultPresentation,setResultPresentation]=useWorkspaceField(owner,'automatic-result-presentation:'+layout,'input',{});
  const disclosure=(id,initial=false)=>({open:disclosures[id]??initial,onClick:event=>{
    // Persist the user's summary activation synchronously. Native toggle events
    // are queued/coalesced and can arrive after refreshed conditional results
    // reuse a details node, incorrectly saving a programmatic closed state.
    if(event.target.closest('summary')?.parentElement!==event.currentTarget)return;
    event.preventDefault();
    setDisclosures(previous=>({...previous,[id]:!(previous[id]??initial)}));
  }});
  const [importError,setImportError]=useState('');
  const [annotationError,setAnnotationError]=useState(null);
  const ownedReference=useOwnedAutomaticReferenceInput(referenceInput);
  const source=useMemo(()=>{
    const options={state:workingState,reference,referenceLocation,browsingReference,draft,owner,actorId,range:browsingReference?selected?.anchor:workingRange};
    if(!referenceInput)return automaticSource(options);
    const owned=ownedReference.input?.project(options);
    if(owned)return owned;
    const unavailable=automaticSource({...options,reference:null,browsingReference:true});unavailable.isCurrent=unavailableOwnedReference;return unavailable;
  },[workingState,reference,referenceLocation?.genome,referenceLocation?.chrom,browsingReference,draft,owner,actorId,selected?.anchor,workingRange,!!referenceInput,ownedReference.input]);
  const {state,range,domain,coverage}=source;
  const [preferredTranscript,setPreferredTranscript]=useWorkspaceField(owner,'preferred-transcript','input','');
  const preferredReceipt=useWorkspaceFieldReceipt(owner,'preferred-transcript','input','');
  const [variantSample,setVariantSample]=useWorkspaceField(owner,'variant-sample','input','');
  const rawImportedTracks=useMemo(()=>(workingState.tracks||[]).filter(isImportedTrack),[workingState.tracks]);
  const compactSources=useCompactVcfTracks(rawImportedTracks,{genome:state.genome,chrom:state.chrom,start:state.start,end:state.start+state.reference.length},owner,workingState.overlays||{});
  const importedSourceTracks=useMemo(()=>sourceScopedImportedTracks(compactSources.tracks,state),[compactSources.tracks,state.genome,state.chrom]);
  const importedVariants=useMemo(()=>collectImportedVariants(importedSourceTracks,workingState.overlays||{}),[importedSourceTracks,workingState.overlays]);
  const readCatalog=useMemo(()=>createTranscriptCatalogReader(transcriptModel),[]);
  const ordinaryCatalogTracks=useMemo(()=>tracks.filter(track=>!isImportedTrack(track)),[tracks]);
  const catalogTracks=useMemo(()=>[...ordinaryCatalogTracks,...importedSourceTracks],[ordinaryCatalogTracks,importedSourceTracks]);
  const catalogModels=readCatalog(catalogTracks);
  const selectedModel=useMemo(()=>transcriptModel(selected),[selected]);
  const transcripts=useMemo(()=>selectTranscriptCatalog(catalogModels,selectedModel,{genome:state.genome,chrom:state.chrom,start:state.start,end:state.start+state.sequence.length}),[catalogModels,selectedModel,state.genome,state.chrom,state.start,state.sequence.length]);
  const compactVariantRequest=useCompactVariantRequest(rawImportedTracks,workingState.overlays||{},state,variantSample,owner);
  const variantRequest=useMemo(()=>compactVariantRequest||prepareVariantRequest(state,importedVariants.records,variantSample),[compactVariantRequest,importedVariants.records,variantSample,state.genome,state.chrom,state.start,state.reference.length]);
  const collectionId=settings.motifBankQuarantined?settings.collection:settings.collection||(MOTIF_COLLECTIONS.find(collection=>collection.assemblies?.includes(state.genome))?.id||'');
  const jasparController=useJasparCollectionController({enabled:collectionId===JASPAR_LIBRARY.id,scope:JSON.stringify([owner,layout,collectionId]),jasparInput});
  usePublishProfileSettingsCatalog(jasparController);
  const catalog=jasparController.library;
  const presentation=useMemo(()=>({
    value:(key,fallback)=>automaticPresentationValue(resultPresentation,key,fallback),
    set:(key,next,fallback)=>setResultPresentation(previous=>updateAutomaticPresentation(previous,key,next,fallback)),
    detail:(key,initial=false)=>Object.defineProperty({open:automaticPresentationValue(resultPresentation,'detail:'+key,initial),onClick:event=>{if(event.target.closest('summary')?.parentElement!==event.currentTarget)return;event.preventDefault();setResultPresentation(previous=>updateAutomaticPresentation(previous,'detail:'+key,value=>!value,initial));}},'setOpen',{value:open=>setResultPresentation(previous=>automaticPresentationValue(previous,'detail:'+key,initial)===open?previous:updateAutomaticPresentation(previous,'detail:'+key,open,initial))}),
    jasparController,
    profileCatalogPublished:true,
  }),[resultPresentation,setResultPresentation,jasparController]);
  const effective=useMemo(()=>({...settings,background:settings.backgroundMode==='custom'?settings.background:undefined,collection:collectionId,catalogPending:collectionId===JASPAR_LIBRARY.id&&!!settings.profileIds&&!catalog,resolvedCollection:collectionId===JASPAR_LIBRARY.id&&settings.profileIds&&catalog?{...catalog,motifs:catalog.motifs.filter(motif=>settings.profileIds.includes(motif.id))}:undefined}),[settings,collectionId,catalog]);
  const activeCollection=effective.motifBankQuarantined?null:effective.resolvedCollection||((effective.importedCollection?.id===effective.collection)?effective.importedCollection:MOTIF_COLLECTIONS.find(collection=>collection.id===effective.collection));
  const executionSettings=useMemo(()=>({...effective,layers:executionLayerControls(effective,layerRequests,owner)}),[effective,layerRequests,owner]);
  const navigationRunControls=JSON.stringify(executionLayerControls(settings,layerRequests,owner));
  const navigationPlanOwner=useMemo(()=>({}),[settings,navigationRunControls,owner,actorId,domain,browsingReference,workingState.genome,workingState.chrom,workingState.start,workingState.sequence,workingState.sequenceRevision?.id,workingState.sourceVersion,workingRange?.start,workingRange?.end,selected?.id,selected?.anchor?.start,selected?.anchor?.end,preferredTranscript,variantSample]);
  const referenceReadScope=useTranscriptReadScope({models:transcripts,sources:readCatalog.sources(),workspaceId:owner,fallback:referenceAccess});
  const dependencyOwner=referenceReadAccess===undefined?referenceAccess??source.referenceAuthority:referenceReadAccess;
  const priorityCandidate=useMemo(()=>selectTranscriptPrioritySource(readCatalog.sources(),{workspaceId:owner,preferredTranscript,selectedModel,genome:state.genome,chrom:state.chrom,start:state.start,end:state.start+state.sequence.length}),[catalogModels,owner,preferredTranscript,selectedModel,state.genome,state.chrom,state.start,state.sequence.length]);
  const referenceDependency=useTranscriptToolDependency({referenceOwner:dependencyOwner,remoteCurrent:dependencyOwner?.isCurrent??source.isCurrent,workspaceId:owner,actorId,preferredReceipt,selectionIntent,selected,candidate:priorityCandidate});
  const analysis=useAutomaticAnalysis({state,selected,parsedSelected:selectedModel,transcripts,preferredTranscript,variantRequest,range,owner,taskOwner,settings:executionSettings,navigationPlanOwner,domain,coverage,enabled,isSourceCurrent:source.isCurrent,acquireReference:source.acquireReference,referenceAccess,referenceReadAccess,referenceReadScope,referenceDependency,ownedReferenceInput:ownedReference.input,ownedCatalogConsumer:executionSettings.resolvedCollection||hasOwnedAutomaticJasparWorkerBorrow(jasparController.ownedCatalogConsumer?.value)?jasparController.ownedCatalogConsumer:null});
  useLayoutEffect(()=>{const release=onNavigationLayers?.(analysis.navigationLayers);return typeof release==='function'?release:undefined;},[analysis.navigationLayers,onNavigationLayers]);
  const update=patch=>setSettings(previous=>({...previous,...patch}));
  const importProfiles=useScopedFileImport({scope:storageKey,readOnly:!enabled,isOwnerCurrent:()=>true,maxBytes:250000,parse:raw=>importProfileCollection(JSON.parse(raw)),onImport:(_raw,collection)=>{if(replaceRecoveredCollection({importedCollection:collection,collection:collection.id}))setImportError('');},onError:setImportError});
  useLayoutEffect(()=>{profileImportRef.current=importProfiles;},[importProfiles]);
  function replaceRecoveredCollection(patch){
    importProfiles.invalidate();
    try{
      if(settingsRecovery?.status==='quarantined'){preserveAutomaticRecovery(localStorage,storageKey+':quarantined-import',settingsRecovery.raw);setSettingsRecovery(previous=>({...previous,status:'preserved',storageError:null}));}
      update({...patch,motifBankQuarantined:false});return true;
    }catch(error){setSettingsRecovery(previous=>({...previous,storageError:error.message}));return false;}
  }
  function discardRecoveredCollection(){
    importProfiles.invalidate();
    try{const key=storageKey+':quarantined-import';if(localStorage.getItem(key)===settingsRecovery.raw)localStorage.removeItem(key);if(settingsRecovery.status==='quarantined')update({collection:'',importedCollection:null,motifBankQuarantined:false});setSettingsRecovery(null);}
    catch(error){setSettingsRecovery(previous=>({...previous,storageError:error.message}));}
  }
  useEffect(()=>{if(settingsRecovery?.status==='quarantined')return;try{localStorage.setItem(storageKey,JSON.stringify(persistentAnalysisSettings(settings)));}catch{}},[settings,settingsRecovery?.status]);
  useEffect(()=>{recordDiagnosticTrigger(globalThis.window,'automatic-result-publication');onResults?.(analysis.result,analysis.status);},[analysis.result,analysis.status,onResults]);
  const result=analysis.result;
  const committedAnalysis=useRef(null);
  useLayoutEffect(()=>{committedAnalysis.current={status:analysis.status,result};},[analysis.status,result]);
  useEffect(()=>attachLocalAnalysisSnapshot(window,()=>committedAnalysis.current),[]);
  const latestResult=useRef(null);latestResult.current=result;
  const motifStatus=automaticMotifStatus({analysis,settings:effective,collection:activeCollection,enabled});
  const motifResultsRef=useRef(null),committedMotifDestination=useRef(null),motifActorEpoch=workspaceFieldStore.actorVersion();
  const motifDestinationIntent=useMemo(()=>({}),[owner,taskOwner,actorId,result,analysis.status,source.isCurrent,presentation,motifStatus.inspectable,motifActorEpoch]);
  useLayoutEffect(()=>{committedMotifDestination.current=motifDestinationIntent;return()=>{if(committedMotifDestination.current===motifDestinationIntent)committedMotifDestination.current=null;};},[motifDestinationIntent]);
  const openMotifResults=()=>{
    const destination=motifResultsRef.current;let current=false;try{current=source.isCurrent==null||source.isCurrent()===true;}catch{return false;}
    if(committedMotifDestination.current!==motifDestinationIntent||latestResult.current!==result||!motifStatus.inspectable||workspaceFieldStore.actorVersion()!==motifActorEpoch||!workspaceFieldStore.actorAvailable(actorId)||!current||!destination||destination.isConnected===false)return false;
    setDisclosures(previous=>({...previous,motifs:true}));destination.open=true;
    const summary=destination.querySelector(':scope > summary');summary?.focus();summary?.scrollIntoView({block:'nearest',inline:'nearest'});return true;
  };
  // Keep controller/effects/import ownership mounted; only optional hidden DOM
  // is omitted. Draft invalidation and scientific publication remain immediate.
  const backgroundDestination=useSettingsDestination('settings.motifs.background'),collectionDestination=useSettingsDestination('settings.motifs.collection');
  const profileImportOpen=disclosures['profile-import']??false;
  useSettingsDisclosure({ids:['settings.motifs.profile-file'],open:profileImportOpen,onOpen:()=>setDisclosures(previous=>previous['profile-import']===true?previous:{...previous,'profile-import':true})});
  const motifDestination=useSettingsDestination('settings.motifs'),orfDestination=useSettingsDestination('settings.orfs'),guideDestination=useSettingsDestination('settings.guides'),primerDestination=useSettingsDestination('settings.primers'),transcriptDestination=useSettingsDestination('settings.transcript');
  if(!presentationVisible)return endPhaseRender(phaseRender,null);
  async function annotateMotif(item){
    const captured=result;
    setAnnotationError(null);
    try {
      const provenance=await createAnnotationProvenance({engine:captured.motifs.engine,collection:captured.motifs.collection.id,version:captured.motifs.collection.version,motifId:item.name||item.id,profileVersion:item.profileVersion,profileSource:item.source,type:item.type,strand:item.strand,score:item.score,pValue:item.pValue,adjustedPValue:item.adjustedPValue,strandScores:item.strandScores,statisticalScope:captured.motifs.statisticalScope,scope:captured.motifs.scope,significance:captured.motifs.significance,background:captured.motifs.background,thresholdPolicy:captured.motifs.thresholdPolicy,source:captured.source});
      if(latestResult.current!==captured)return;
      await onAnnotate?.({...item,...(domain==='reference'?{domain,assembly:state.genome,contig:state.chrom,start:state.start+item.start,end:state.start+item.end}:{}),provenance});
    }catch(error){if(latestResult.current===captured)setAnnotationError({result:captured,owner,message:error.message});}
  }
  const select=(item,kind,{zoom=false}={})=>onSelect?.({...item,kind,name:item.name||item.id,start:state.start+item.start,end:state.start+item.end,genome:state.genome,chrom:state.chrom,localAnalysis:true,domain,workingRange:domain==='project'?{start:item.start,end:item.end}:undefined,anchor:domain==='reference'?{domain:'reference',kind:'interval',assembly:state.genome,contig:state.chrom,start:state.start+item.start,end:state.start+item.end}:undefined,provenance:{engine:result.engine,source:result.source}},{zoom,owner});
  return endPhaseRender(phaseRender,<AutomaticPresentationContext.Provider value={presentation}><section className="automatic-analysis" aria-label="Automatic local analysis">
    <h3>Automatic local context</h3>
    {annotationError&&annotationError.result===result&&annotationError.owner===owner&&<p role="alert" aria-label="Motif annotation save error">{annotationError.message}</p>}
    <p role="status">{analysis.status} · {domain==='reference'?'Reference tile':source.status==='draft'?'Intended local draft':'Working construct'} {state.genome}/{state.chrom} · {state.sequence.length.toLocaleString()} bases</p>
    <p role="status" aria-label="Motif scan status">{motifStatus.message} {motifStatus.inspectable&&<button type="button" className="automatic-motif-results-jump" onClick={openMotifResults}>Show motif results</button>}</p>
    <small>Uses the named {domain==='reference'?'reference':'working'} sequence. Predictions are not measurements.</small>
    <small>Result display preferences are local to this workspace and layout. The most recent 128 list/detail/catalog preferences are retained; older display choices reset if this limit is exceeded. Scientific results are not truncated by this preference limit.</small>
    {settingsRecovery&&<section aria-label="Saved motif collection recovery"><p role={settingsRecovery.status==='quarantined'?'alert':'status'}>{settingsRecovery.status==='quarantined'?'Saved motif collection quarantined: ':'Original saved settings preserved for review: '}{settingsRecovery.error}</p>{settingsRecovery.storageError&&<p role="alert">{settingsRecovery.storageError}</p>}<p>The original saved bytes are retained. Choose a validated collection or import a replacement to continue; replacing preferences first preserves a separate recovery record.{settingsRecovery.status==='quarantined'?' Preference changes stay in memory until recovery is resolved.':''}</p><button disabled={typeof settingsRecovery.raw!=='string'} onClick={()=>download('biolens-original-automatic-settings.json',settingsRecovery.raw)}>Export original automatic settings</button>{settingsRecovery.status==='quarantined'&&MOTIF_COLLECTIONS.filter(collection=>collection.id===settingsRecovery.requestedId).map(collection=><button key={collection.id} onClick={()=>replaceRecoveredCollection({collection:collection.id,importedCollection:null})}>Use bundled {collection.label}</button>)}<button onClick={discardRecoveredCollection}>Discard saved collection recovery</button></section>}
    {coverage&&<><p>Coverage {analysisCoordinateLabel(coverage,{source:{genome:state.genome,chrom:state.chrom,domain},coordinates:'absolute'})}: {coverage.scope}. {coverage.boundaryPolicy}</p><NativeAnalysisCoordinates record={coverage} source={{genome:state.genome,chrom:state.chrom,domain}} coordinates="absolute" label="Native coverage coordinates"/></>}
    {analysis.referenceCompletion&&<p role="status">Transcript reference completion: {analysis.referenceCompletion.status}. Source version {analysis.referenceCompletion.versionStatus==='verified'?analysis.referenceCompletion.sourceVersion:'unverified; no provider snapshot guarantee'}. {analysis.referenceError}</p>}
    {analysis.referenceDependencyState?.status==='failed'&&<p role="status">{analysis.referenceDependencyState.reason}</p>}
    <div><label><SettingsControl id="settings.automatic.pause"><input type="checkbox" checked={settings.paused} onChange={event=>update({paused:event.target.checked})}/></SettingsControl> Pause local refresh</label> <SettingsControl id="settings.automatic.run" unavailableReason={settings.paused?'Local refresh is paused. Resume local refresh before using Run now.':'Local execution is disabled in this context.'}><button disabled={settings.paused||!enabled} onClick={analysis.runNow}>Run now</button></SettingsControl></div>
    {analysis.error&&<p role="alert">{analysis.error}</p>}
    {result?.presentation?.status==='partial-pending'&&<><p role="status">{result.presentation.reason} Selection summary is pending for {result.presentation.selection.range?analysisCoordinateLabel(result.presentation.selection.range):'no selected interval'}.</p>{result.presentation.selection.range&&<NativeAnalysisCoordinates record={result.presentation.selection.range} label="Native pending selection coordinates"/>}</>}
    <AnalysisLayerControls settings={settings} states={result?.layerStates} onChange={update} onRun={id=>setLayerRequests(previous=>requestAnalysisLayer(previous,owner,id))} disabled={!enabled||settings.paused}/>
    {!!result?.frozenLayers&&Object.keys(result.frozenLayers).length>0&&<details {...disclosure('frozen-layers')}><summary>Paused result snapshots (not active overlays)</summary><p>These outputs retain their original inputs. They cannot be selected or used as current scientific results until refreshed.</p>{Object.entries(result.frozenLayers).map(([id,snapshot])=><details key={id} {...presentation.detail("frozen:"+id,false)}><summary>{id} · {snapshot.status}</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify({source:{...snapshot.source,sequence:undefined},status:snapshot.status},null,2)}</pre><button onClick={()=>download(`biolens-paused-${id}.json`,JSON.stringify(snapshot,null,2))}>Export original {id} snapshot</button></details>)}</details>}
    {!transcripts.length&&<p ref={transcriptDestination.headingRef} tabIndex={-1} data-settings-destination="settings.transcript">Transcript preference is unavailable: no overlapping transcript models are loaded.</p>}
    <SettingsUnavailableTargets ids={settingsPrerequisiteIds('transcripts')} available={!!transcripts.length} controlRef={transcriptDestination.headingRef} reason="Transcript preference is unavailable: no overlapping transcript models are loaded."/>
    <SettingsUnavailableTargets ids={settingsPrerequisiteIds('variant-samples')} available={!!importedVariants.samples.length} reason="Imported variant sample is unavailable: no imported sample records are loaded."/>
    {!!transcripts.length&&<fieldset data-settings-destination="settings.transcript"><legend ref={transcriptDestination.headingRef} tabIndex={-1}>Overlapping transcript isoforms</legend><label>Preferred transcript <SettingsControl id="settings.transcript.preferred"><select ref={transcriptDestination.fieldRef} value={transcripts.some(model=>transcriptSelectionKey(model)===preferredTranscript)?preferredTranscript:''} onChange={event=>setPreferredTranscript(event.target.value)}><option value="">Selected transcript or first available</option>{transcripts.map(model=><option key={transcriptSelectionKey(model)} value={transcriptSelectionKey(model)}>{model.name||model.id} · {model.id} · {model.version||'version unspecified'} · {model.strand} strand</option>)}</select></SettingsControl></label><small>Preference selects the protein handoff; all {transcripts.length} loaded overlapping isoforms remain in consequence analysis. This is not a claim of complete annotation coverage.</small></fieldset>}
    {!!result?.isoforms?.length&&<details {...disclosure('isoforms',true)}><summary>Consequences across {result.isoforms.length} loaded isoforms</summary>{result.isoforms.map(item=><section key={transcriptSelectionKey(item.transcript)}><h4>{item.transcript.name||item.transcript.id} · {item.transcript.id}</h4><p>{item.transcript.strand} strand · {item.context.status} · {item.context.reason||`${item.context.residues?.length||0} mapped residues`}</p><p>Version: {item.transcript.version||'unspecified'} · Code {item.transcript.geneticCode}: {item.transcript.geneticCodeSource||'annotation/default declaration'}. {item.transcript.phasePolicy}</p><p>{item.consequences.status==='ready'?`${item.consequences.changes.length} changed codons · ${item.consequences.frameChanged?'net coding-frame change':'net frame retained'} · ${item.consequences.frameDisruptions?.intervals?.length||0} mapped frame-disruption intervals · ${item.consequences.spliceOverlap.length} affected splice boundaries (outcome uncertain)`:item.consequences.reason||item.consequences.status}</p>{item.consequences.spliceAssessment&&<p>{item.consequences.spliceAssessment}</p>}{!!item.transcript.diagnostics?.length&&<pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(item.transcript.diagnostics,null,2)}</pre>}</section>)}</details>}
    <fieldset><legend>Local layers</legend>
      {!!importedVariants.samples.length&&<fieldset><legend>Imported variant interpretation (transcript layer)</legend><label>Imported variant sample <SettingsControl id="settings.transcript.variant-sample"><select value={importedVariants.samples.includes(variantSample)?variantSample:''} onChange={event=>setVariantSample(event.target.value)}><option value="">Choose a sample explicitly</option>{importedVariants.samples.map(sample=><option key={sample} value={sample}>{sample}</option>)}</select></SettingsControl></label><p>{importedVariants.recordCount??importedVariants.records.length} stored imported sample-records; {importedVariants.records.length} materialized in the interpretation locus. {compactSources.status==='pending'?'Local source is loading; absence is not established.':''} Interprets immutable reference alternatives separately from working edits; no DNA is applied. Only explicitly phased same-source records are combined. Maximum 100 locus records, 50 transcripts and 200 interpretations.</p></fieldset>}
      <label className="automatic-motif-toggle"><input ref={motifDestination.fieldRef} data-settings-destination="settings.motifs" type="checkbox" checked={settings.motifs} onChange={event=>update({motifs:event.target.checked})}/> Automatic motifs</label>
      <label>Motif collection <SettingsControl id="settings.motifs.collection"><select ref={collectionDestination.fieldRef} value={effective.collection} onChange={event=>replaceRecoveredCollection({collection:event.target.value})}><option value="">Choose a compatible collection</option>{settings.motifBankQuarantined&&!MOTIF_COLLECTIONS.some(collection=>collection.id===effective.collection)&&<option value={effective.collection} disabled>Quarantined saved collection</option>}{[...MOTIF_COLLECTIONS,...(settings.importedCollection?[settings.importedCollection]:[])].map(collection=><option key={collection.id} value={collection.id}>{collection.label}</option>)}</select></SettingsControl></label>
      {enabled&&state.genome==='custom'&&domain==='project'&&settings.motifs&&!effective.motifBankQuarantined&&!effective.catalogPending&&!activeCollection&&<p role="status" aria-label="Custom sequence motif setup">No available motif collection is selected for this custom sequence. Choose a collection compatible with your sequence or import a versioned collection. Enabling the layer does not choose a biological model.</p>}
      {activeCollection&&<section aria-label="Active motif collection provenance"><p>Collection {activeCollection.id} · version {activeCollection.version} · taxon {activeCollection.taxon||'not declared (sequence recognition patterns)'}</p><p>Source: {activeCollection.source||'Bundled declared sequence recognition patterns'}. Scanner: {MOTIF_ENGINE_VERSION}. Scope: {domain==='reference'?'Loaded reference tile and available boundary halo':'Whole working sequence and immutable baseline'}.</p><p>Predicted model matches; overlapping profiles do not establish separate physical binding sites.</p></section>}
      <label>Motif background <SettingsControl id="settings.motifs.background"><select ref={backgroundDestination.fieldRef} value={settings.backgroundMode} onChange={event=>update({backgroundMode:event.target.value})}><option value="uniform">Fixed uniform A/C/G/T = 0.25</option><option value="custom">Custom fixed probabilities</option></select></SettingsControl></label>
      <SettingsUnavailableTargets ids={settingsPrerequisiteIds('custom-background')} controlRef={backgroundDestination.fieldRef} available={settings.backgroundMode==='custom'} reason="Choose Custom fixed probabilities in Motif background to edit individual probabilities. This request did not change the background mode."/>
      {settings.backgroundMode==='custom'&&<MotifBackgroundFields value={settings.background} draftOwner={guideDraftOwner??taskOwner} context={settings} isCurrent={isGuideDraftCurrent} onCommit={background=>update({background})}/>}
      <MotifThresholdField value={settings.profileThreshold} draftOwner={guideDraftOwner??taskOwner} context={settings} isCurrent={isGuideDraftCurrent} onCommit={profileThreshold=>update({profileThreshold})}/>
      <small>Blank preserves each profile's declared threshold. Exact/IUPAC patterns do not use scores. {domain==='reference'?'Changing fixed background rescans the loaded reference sequence and available boundary halo.':'Changing fixed background rescans both baseline and current sequence.'} Profile p-values are conservative discretized zero-order null estimates; no q-values are calculated.</small>
      <SettingsUnavailableTargets ids={settingsPrerequisiteIds('jaspar')} available={effective.collection===JASPAR_LIBRARY.id} controlRef={collectionDestination.fieldRef} reason="Choose the JASPAR collection to access its catalog controls. This request did not change the selected collection."/>
      {effective.collection===JASPAR_LIBRARY.id&&<JasparCollection value={settings.profileIds} onChange={changeProfiles} sequenceLength={state.sequence.length}/>}
      <details {...disclosure('profile-import')}><summary>Import versioned profile collection</summary><p>JSON: id, version, taxon, source, motifs: [&#123;id, version, pfm: &#123;A: [], C: [], G: [], T: []&#125;, threshold&#125;]. Supply compatible JASPAR profile counts and a declared log2-odds threshold. No significance estimates are fabricated.</p><label>Profile collection file <SettingsControl id="settings.motifs.profile-file" ready={profileImportOpen} unavailableReason="Profile import is unavailable while local analysis is disabled."><input type="file" disabled={!enabled} accept=".json,application/json" onChange={importProfiles}/></SettingsControl></label>{importError&&<p role="alert">{importError}</p>}<small>Count pseudocount: 1 total with uniform prior. Scoring uses the fixed background selected above. Both strands; scope follows the named sequence.</small></details>
      <label><input ref={orfDestination.fieldRef} data-settings-destination="settings.orfs" type="checkbox" checked={settings.orfs} onChange={event=>update({orfs:event.target.checked})}/> ORF candidates</label>
      <SettingsUnavailableTargets ids={settingsPrerequisiteIds('orfs')} available={settings.orfs} controlRef={orfDestination.fieldRef} reason="Enable ORF candidates to access these settings. This request did not enable the layer."/>
      {settings.orfs&&<OrfConfiguration value={settings.orfConfig} onChange={orfConfig=>update({orfConfig})}/>}
      {settings.orfs&&<AutomaticLengthField settingId="settings.orfs.minimum" label="Minimum ORF bases" value={settings.orfMinLength} min={3} max={100000} draftOwner={guideDraftOwner??taskOwner} context={settings} isCurrent={isGuideDraftCurrent} onCommit={orfMinLength=>update({orfMinLength})}/>}
      <label><input ref={guideDestination.fieldRef} data-settings-destination="settings.guides" type="checkbox" checked={settings.guides} onChange={event=>update({guides:event.target.checked})}/> Local guide candidates</label>
      <SettingsUnavailableTargets ids={settingsPrerequisiteIds('guides')} available={settings.guides} controlRef={guideDestination.fieldRef} reason="Enable Local guide candidates to access these settings. This request did not enable the layer."/>
      {settings.guides&&<GuideConfiguration draftOwner={guideDraftOwner??taskOwner} isDraftCurrent={isGuideDraftCurrent} value={settings.guideConfig} onChange={guideConfig=>update({guideConfig})}/>}
      <label><input ref={primerDestination.fieldRef} data-settings-destination="settings.primers" type="checkbox" checked={settings.primers} onChange={event=>update({primers:event.target.checked})}/> Primer geometry around exact selection</label>
      <SettingsUnavailableTargets ids={settingsPrerequisiteIds('primers')} available={settings.primers} controlRef={primerDestination.fieldRef} reason="Enable Primer geometry around exact selection to access these settings. This request did not enable the layer."/>
      {settings.primers&&<label>Primer template <SettingsControl id="settings.primers.template"><select value={settings.primerTemplate||'genomic'} onChange={event=>update({primerTemplate:event.target.value})}><option value="genomic">Genomic working sequence</option><option value="transcript">Selected full spliced transcript (including UTRs)</option></select></SettingsControl></label>}
      {settings.primers&&<AutomaticLengthField settingId="settings.primers.length" label="Primer length" value={settings.primerLength} min={15} max={35} draftOwner={guideDraftOwner??taskOwner} context={settings} isCurrent={isGuideDraftCurrent} onCommit={primerLength=>update({primerLength})}/>}
    </fieldset>
    {result&&<>
      {result.source.coverage?.halo&&<small>Motif boundary halo: {typeof result.source.coverage.halo==='string'?result.source.coverage.halo:`${result.source.coverage.halo.left} bases left / ${result.source.coverage.halo.right} right${result.source.coverage.halo.partial?' · incomplete; unloaded windows unknown':''}`}. Statistics retain their loaded-tile scope.</small>}
      <h4>Sequence summary</h4>
      <VariantConsequenceResults result={result.variantConsequences}/>
      {result.motifs&&<p>Profile scoring background: {Object.entries(result.motifs.background).map(([base,value])=>`${base} ${value}`).join(' · ')}. {result.motifs.thresholdPolicy}. {result.motifs.significance} Family size: {result.motifs.statisticalScope.profileTests} profile/position/strand tests. {result.motifs.incremental.mode}: {result.motifs.incremental.rescannedWindows} windows rescored, {result.motifs.incremental.reusedWindows} reused.</p>}
      {[[domain==='reference'?'Loaded reference tile':'Whole working sequence',result.summary],['Selection',result.selection]].filter(([,summary])=>summary).map(([label,summary])=><p key={label}>{label}: {summary.length} positions · {summary.unknown} ambiguous/unknown · GC {summary.gc==null?'unresolved':`${(summary.gc*100).toFixed(1)}%`} of {summary.evaluated} A/C/G/T positions. A {summary.counts.A}, C {summary.counts.C}, G {summary.counts.G}, T {summary.counts.T}.</p>)}
      {result.motifs&&<details ref={motifResultsRef} {...disclosure('motifs',true)}><summary>Motifs · {motifCountSummary(result.motifs)}</summary><p>{result.motifs.collection.meaning} {result.motifs.coverage.evaluated}/{result.motifs.coverage.windows} windows evaluated; {result.motifs.coverage.skipped} skipped for ambiguity. Both strands; dual-strand sites grouped within each model. {result.motifs.collection.motifs.length} selected models evaluated{result.motifs.collection.count?' out of '+result.motifs.collection.count:''}. Output caps do not change the statistical family.</p>{result.source.domain==='reference'?<p>Reference predictions only; no edited-baseline comparison was performed.</p>:<p>Compared with immutable baseline: {['gained','lost','retained','changed-score','not-evaluable'].map(type=>`${result.motifs.comparison.changes.filter(change=>change.type===type).length} ${type}`).join(' · ')}.</p>}<MotifGroupedResults source={result.source} layer={result.motifs} onSelect={(item,options)=>select(item,'Motif prediction',options)} onAnnotate={onAnnotate&&source.status!=='draft'?annotateMotif:null}/></details>}
      {result.orfs&&<details {...disclosure('orfs')}><summary>ORF candidates · {result.orfs.status||'status unknown'} · {result.orfs.candidates.length} retained · {Number.isSafeInteger(result.orfs.total)&&result.orfs.total>=0?`${result.orfs.total} total candidates`:'total unknown'}{result.orfs.capped?' · output capped':''}</summary><p>{result.orfs.reason||result.orfs.partialPolicy}</p><p>Code {result.orfs.codeSelection?.geneticCode??result.orfs.geneticCode} · {result.orfs.codeSelection?.source||'chosen default'} · NCBI release {result.orfs.codeSelection?.version||result.orfs.geneticCodeVersion}. {result.orfs.startPolicy}. {result.orfs.scope}</p><ResultList source={result.source} slot="orfs" items={result.orfs.candidates} onSelect={(item,options)=>select(item,'ORF candidate',options)}/></details>}
      {result.guides&&<details {...disclosure('guides')}><summary>Guide candidates · {result.guides.candidates.length} retained · {Number.isSafeInteger(result.guides.total)&&result.guides.total>=0?`${result.guides.total} total matching geometry`:'total unknown'}{result.guides.capped?' · output capped':''}</summary>
        {(()=>{
          const coverage=result.guides.coverage;
          const known=coverage&&['windows','evaluated','skipped'].every(key=>Number.isSafeInteger(coverage[key])&&coverage[key]>=0)&&coverage.evaluated+coverage.skipped===coverage.windows;
          return <p>{known?`${coverage.evaluated}/${coverage.windows} windows evaluated · ${coverage.skipped} skipped. ${coverage.ambiguityPolicy||'Ambiguity policy not recorded.'} `:'Coverage unknown; evaluated and skipped windows not recorded consistently. '}
            {known&&coverage.windows===0?'No eligible guide/PAM windows in the supplied scope. ':known&&coverage.evaluated===0?'No guide/PAM windows evaluated; skipped windows do not establish absence of matching geometry. ':known&&result.guides.total===0?'No matching guide geometry in evaluated windows; skipped windows remain unknown. ':''}
            {result.guides.scope||'Search scope not recorded.'}</p>;
        })()}
        {result.guides.method&&<p>{result.guides.method}</p>}<p>{result.guides.specificity}</p><ResultList source={result.source} slot="guides" items={result.guides.candidates} onSelect={(item,options)=>select(item,'Guide candidate',options)}/></details>}
      {result.primers&&<details {...disclosure('primers',true)}><summary>Primer geometry · {result.primers.status||'status unknown'} · {result.primers.candidates.length} retained · {Number.isSafeInteger(result.primers.total)&&result.primers.total>=0?`${result.primers.total} total pairs`:'total unknown'}{result.primers.capped?' · output capped':''}</summary><p>{result.primers.reason||result.primers.assumptions}</p><p>Selecting a pair highlights both binding sites and mapped amplicon without changing the analysis target.</p>{selectedPrimerPair&&<PrimerPairCard selection={selectedPrimerPair} gate={selectedPrimerGate} onClear={()=>onSelectPrimerPair?.(null)}/>}{result.primers.templateContext?((disclosures.primers??true)&&<TranscriptPrimerResults layer={result.primers} domain={domain} source={result.source} onSelectPair={candidate=>{const pair=selectPrimerPair(result,candidate);if(pair)onSelectPrimerPair?.(pair);}} onSelect={(segment,options)=>select({...segment,start:segment.start-(domain==='reference'?state.start:0),end:segment.end-(domain==='reference'?state.start:0)},segment.name,options)}/>):<ResultList source={result.source} slot="primers" items={result.primers.candidates} onSelect={item=>{const pair=selectPrimerPair(result,item);if(pair)onSelectPrimerPair?.(pair);}}/>}</details>}
      <details {...disclosure('transcript',true)}><summary>Selected transcript context · {result.transcript?.status||'unresolved'}</summary><p>{result.transcript?.reason||(!result.transcript?'Select an annotated transcript with exon/CDS metadata.':`${result.transcript.transcript.id} · ${result.transcript.transcript.strand} strand · genetic code ${result.transcript.transcript.geneticCode} (${result.transcript.transcript.geneticCodeSource||'annotation/default declaration'})`)}</p>{result.transcript?.protein&&<><p>{result.transcript.input}</p><code style={{overflowWrap:'anywhere'}}>{result.transcript.protein}</code><p>{result.transcript.residues.length} mapped residues · {result.transcript.incompleteCodon} trailing bases</p></>}{result.consequences?.status==='ready'&&<p>Full-draft consequences: {result.consequences.changes.length} changed codons · {result.consequences.frameChanged?'coding-frame change':'frame retained'} · {result.consequences.spliceOverlap.length} affected splice boundaries (outcome uncertain). {result.consequences.interpretation}</p>}</details>
      {result.transcript?.residues&&<details {...disclosure('codon-maps')}><summary>Codon and source-base mappings</summary><p>Working sequence-local and original source bases below are one-based. Exact native zero-based values remain in each mapping detail. Unmapped or unrecorded coordinates remain explicit.</p><ResidueMappings result={result}/></details>}
      {result.consequences?.changes?.length>0&&<details {...disclosure('consequences')}><summary>Codon consequences</summary><DraftCodonChanges result={result}/><small>Baseline: immutable loaded reference; current: full constructed working draft. Unphased imported alternatives are not combined.</small></details>}
    </>}
  </section></AutomaticPresentationContext.Provider>);
}
function PrimerPairCard({selection,gate,onClear}){
  const ref=useAutomaticDOMGate(gate);
  return <article ref={ref} aria-label="Selected primer pair presentation"><h4>{selection.name}</h4><p>{selection.description}</p><p>Displayed bases are one-based inclusive. Project coordinates include the original loaded locus offset; separately mapped segments remain separate.</p>{Object.entries(selection.parts).map(([part,mapping])=><React.Fragment key={part}><p>{part}: {mapping.segments.map(segment=>analysisCoordinateLabel(segment,{source:selection,coordinates:'absolute'})+' '+segment.strand).join(' + ')}; {mapping.omittedBases} unmapped bases omitted</p><details><summary>Native {part} coordinates</summary><p>{mapping.segments.map(segment=>`[${segment.start}, ${segment.end}) ${segment.strand}`).join(' + ')} (zero-based, end-exclusive)</p></details></React.Fragment>)}<button onClick={onClear}>Clear primer pair highlights</button></article>;
}
function TranscriptPrimerResults({layer,domain,source,onSelect,onSelectPair}) {
  const presentation=useResultPresentation(),limit=presentation.value('limit:transcript-primers',20),setLimit=next=>presentation.set('limit:transcript-primers',next,20);
  return <><p>Each selectable segment excludes introns. Template coordinates and source coordinates remain distinct.</p>{layer.candidates.slice(0,limit).map(candidate=>{
    const detail=presentation.detail("primer:"+candidate.id,false);
    const projected=detail.open?projectTranscriptPrimer(candidate,layer.templateContext,{domain,expectedSource:{genome:source.genome,chrom:source.chrom,revision:source.revision}}):null;
    return <details key={candidate.id} {...detail}><summary>{candidate.id} · {analysisCoordinateLabel(candidate,{coordinates:'transcript'})}</summary>{detail.open&&<><NativeAnalysisCoordinates record={candidate} coordinates="transcript"/><button onClick={()=>onSelectPair(candidate)} disabled={projected.status!=='ready'}>Select primer pair {candidate.id}</button>{projected.reason&&<p>{projected.reason}</p>}{Object.entries(projected.parts).map(([part,mapping])=><section key={part}><h4>{part}</h4><p>{candidate[part].sequence}</p><p>{mapping.omittedBases} of {mapping.totalBases} bases unavailable in this display domain.</p>{mapping.segments.map(segment=><React.Fragment key={segment.id}><button onClick={event=>!secondaryPointerActivation(event)&&onSelect(segment,{zoom:framingActivation(event)})}>{segment.name}: {analysisCoordinateLabel(segment,{source,coordinates:domain==='reference'?'absolute':'sequence-local',domain})} · {segment.strand} strand · exon {segment.exonIndex+1}</button><NativeAnalysisCoordinates record={segment} source={source} coordinates={domain==='reference'?'absolute':'sequence-local'} domain={domain}/></React.Fragment>)}</section>)}</>}</details>;
  })}{layer.candidates.length>limit&&<button onClick={()=>setLimit(value=>value+20)}>Show 20 more primer pairs</button>}</>;
}
function motifCountSummary(layer) {
  if(layer.capped||layer.total==null)return `${layer.hits.length} listed model/position predictions · ${layer.capped?'capped; ':''}non-exhaustive output; total not established`;
  return `${layer.total} sites (model/position predictions)`;
}
function MotifGroupedResults({layer,source,onSelect,onAnnotate}) {
  const presentation=useResultPresentation(),groups=useMemo(()=>groupMotifOverlaps(layer.hits),[layer.hits]),limit=presentation.value('limit:motif-groups',20),setLimit=next=>presentation.set('limit:motif-groups',next,20);
  return <section aria-label="Grouped motif predictions"><p>{layer.hits.length} listed model/position predictions in {groups.length} connected overlap groups. Groups summarize overlapping intervals, not measured binding sites.{layer.capped?' Grouping covers listed output only; omitted hits may overlap or connect these groups.':''}</p><p>Statistical scope: {layer.scope}; {layer.statisticalScope.profileTests} evaluated profile/position/strand tests. Grouping does not alter raw scores or significance corrections.</p>{groups.slice(0,limit).map(group=><details key={group.id} {...presentation.detail("motif:"+group.id,true)}><summary>Overlap {analysisCoordinateLabel(group,{source})} · {group.hits.length} predictions · {group.profileIds.length} profiles</summary><NativeAnalysisCoordinates record={group} source={source}/><MotifGroupHits source={source} hits={group.hits} onSelect={onSelect} onAnnotate={onAnnotate}/></details>)}{groups.length>limit&&<button onClick={()=>setLimit(value=>value+20)}>Show 20 more overlap groups ({groups.length-limit} remaining)</button>}</section>;
}
function MotifGroupHits({hits,source,onSelect,onAnnotate}) {
  const presentation=useResultPresentation(),key='limit:motif-hits:'+hits[0].id,limit=presentation.value(key,20),setLimit=next=>presentation.set(key,next,20);
  return <><ul>{hits.slice(0,limit).map(hit=><li key={hit.id}><button onClick={event=>!secondaryPointerActivation(event)&&onSelect(hit,{zoom:framingActivation(event)})}>{hit.name||hit.id}: {analysisCoordinateLabel(hit,{source})} {hit.strand} · {hit.type==='profile-log-odds'?'scored profile':'exact/IUPAC'} · profile version {hit.profileVersion||'not declared'}{hit.score!=null?` · log2-odds ${hit.score.toFixed(2)}`:''}</button><NativeAnalysisCoordinates record={hit} source={source}/><MotifPredictionEvidence hit={hit}/>{onAnnotate&&<button onClick={()=>onAnnotate(hit)}>Save hit as annotation</button>}</li>)}</ul>{hits.length>limit&&<button onClick={()=>setLimit(value=>value+50)}>Show 50 more predictions ({hits.length-limit} remaining)</button>}</>;
}
function ResultList({items=[],source,onSelect,onAnnotate,slot}) {
  const presentation=useResultPresentation(),key='limit:result:'+slot,limit=presentation.value(key,20),setLimit=next=>presentation.set(key,next,20);
  const candidateDisclosure=item=>slot==='orfs'?<p className="orf-candidate-disclosure">{orfCandidateDisclosure(item)}</p>:null;
  return <><ul>{items.slice(0,limit).map(item=><li key={item.id}>{item.coordinateDomain==='transcript'?<details {...presentation.detail("result:"+item.id,false)}><summary>{item.name||item.id}: {analysisCoordinateLabel(item,{coordinates:'transcript'})}</summary><NativeAnalysisCoordinates record={item} coordinates="transcript"/><p>Transcript offsets are not genomic coordinates. Exon-junction mappings below retain each source segment separately. Raw mapping JSON retains native zero-based coordinates.</p>{['forward','reverse','amplicon'].map(part=><section key={part}><strong>{part}</strong><p>{item[part]?.sequence}</p><pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(item[part],null,2)}</pre></section>)}</details>:<button onClick={event=>!secondaryPointerActivation(event)&&onSelect(item,{zoom:framingActivation(event)})}>{item.name||item.id}: {analysisCoordinateLabel(item,{source})} {item.strand||''}{item.partial?' · partial':''}{item.pValue!=null?' · score '+item.score.toFixed(2)+' · p ≤ '+item.pValue.toExponential(2)+' · adjusted p ≤ '+item.adjustedPValue.toExponential(2):''}</button>}{item.coordinateDomain!=='transcript'&&<NativeAnalysisCoordinates record={item} source={source}/>} {candidateDisclosure(item)}{onAnnotate&&<button onClick={()=>onAnnotate(item)}>Save hit as annotation</button>}</li>)}</ul>{items.length>limit&&<button onClick={()=>setLimit(value=>value+50)}>Show 50 more ({items.length-limit} remaining)</button>}</>;
}
