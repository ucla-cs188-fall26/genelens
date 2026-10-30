import {resultLayers} from './result-layers.js';
import {projectTranscriptPrimer} from './transcript-primer-projection.js';
import {recordDiagnosticTrigger} from './commit-diagnostic.js';
import {recordPhasePublication} from './phase-diagnostic.js';
import {projectImportedTracks} from './import-source-context.js';

// Origin metadata only: no source authority, caller DTO registration, or strong
// context hold. Accepted scientific identities are minted later by the admitted
// canonical producer. Original outputs and serialization remain unchanged.
const evidenceProjectionOrigins=new WeakMap();
export function readOriginalEvidenceProjectionOrigin(tracks){return evidenceProjectionOrigins.get(tracks)??null;}

/** Exact display projection, shared with coherent archive capture. No mutation. */
export function projectEvidenceData(context,automaticResult,projectLayer=projectAutomaticLayer){
  const {sourceData,state,historyIndex,draftPending,workspaceId,analyses,evidenceTracks,hasEvidenceIntent}=context;
  const sourceTracks=sourceData.tracks,tracks=new Map((sourceTracks||[]).map(track=>[track.id,track]));let noAnalysis=true,automaticMask=0,automaticCompatible=true;
  if(historyIndex===null&&!draftPending){
    // The installed owned path supplies derivatives prepared before render.
    // Absence preserves the original adapter; explicit unavailability must not
    // reconstruct a result whose original consumer has retired or is waiting.
    const read=context.readRecordedResultLayers;
    const analysis=read===undefined||typeof read==='function'?analyses.at(-1):undefined;noAnalysis=analysis==null&&read===undefined;
    const layers=read===undefined?resultLayers(analysis,state):typeof read==='function'?(read(analysis,state)??[]):[];
    for(const track of layers)tracks.set(track.id,track);
  }
  if(historyIndex===null&&hasEvidenceIntent&&state.genome!=='custom')for(const track of evidenceTracks)tracks.set(track.id,track);
  const resultSource=automaticResult?.source;
  const resultInput=resultSource?.domain==='reference'?sourceData:state;
  if(automaticResult&&historyIndex===null&&automaticResult.owner===workspaceId&&resultSource?.sequence===resultInput.sequence&&resultSource?.start===resultInput.start&&resultSource?.genome===state.genome&&resultSource?.chrom===state.chrom&&!(resultSource.domain==='project'&&draftPending)){
    for(const key of ['motifs','orfs','guides','primers']){
      const layer=automaticResult[key];if(!layer)continue;
      const projected=projectLayer(key,layer,resultSource);tracks.set(`automatic-${key}`,projected);
      automaticMask|=1<<['motifs','orfs','guides','primers'].indexOf(key);
      try{const kind=Object.getOwnPropertyDescriptor(projected,'kind'),id=Object.getOwnPropertyDescriptor(projected,'id');
       automaticCompatible&&=!!kind&&Object.hasOwn(kind,'value')&&kind.value!=='genes'&&!!id&&Object.hasOwn(id,'value')&&id.value===`automatic-${key}`;}catch{automaticCompatible=false;}
    }
  }
  const output={...sourceData,tracks:projectImportedTracks([...tracks.values()],state)};
  try{const stateTrackField=Object.getOwnPropertyDescriptor(state,'tracks'),stateTracks=stateTrackField&&Object.hasOwn(stateTrackField,'value')?stateTrackField.value:null;evidenceProjectionOrigins.set(output.tracks,Object.freeze({sourceTracks:Array.isArray(sourceTracks)?new WeakRef(sourceTracks):null,stateTracks:Array.isArray(stateTracks)?new WeakRef(stateTracks):null,live:historyIndex===null&&!draftPending,custom:state.genome==='custom'&&!state.browsingReference&&!sourceData.browsingReference,automaticMask,automaticCompatible,noAnalysis}));}catch{/* Metadata failure cannot change the original projection contract. */}return output;
}
export function projectAutomaticLayer(key,layer,resultSource){
  if(key==='motifs')return {id:'automatic-motifs',label:'Automatic motifs · predictions',kind:'custom',status:layer.capped?'partial':'complete',source:'Local versioned motif scan',features:(layer.hits||[]).map(hit=>({...hit,start:resultSource.start+hit.start,end:resultSource.start+hit.end,kind:'Motif prediction'}))};
  const label={orfs:'ORF candidates',guides:'Local guide candidates',primers:'Primer geometry'}[key];
  const features=(layer.candidates||[]).flatMap(item=>item.coordinateDomain==='transcript'?projectTranscriptPrimer(item,layer.templateContext,{domain:resultSource.domain,expectedSource:{genome:resultSource.genome,chrom:resultSource.chrom,revision:resultSource.revision}}).segments.map(segment=>({...segment,start:segment.start-(resultSource.domain==='reference'?resultSource.start:0),end:segment.end-(resultSource.domain==='reference'?resultSource.start:0)})):key==='primers'?[{...item,id:item.id+':forward',...item.forward,name:'Forward primer'},{...item,id:item.id+':reverse',...item.reverse,name:'Reverse primer'},{...item,id:item.id+':amplicon',...item.amplicon,name:'Candidate amplicon'}]:[item]);
  return {id:`automatic-${key}`,label,kind:'custom',status:layer.capped?'partial':layer.status||'complete',source:'Bounded local prediction',features:features.map(item=>({...item,start:resultSource.start+item.start,end:resultSource.start+item.end,kind:label,description:layer.specificity||layer.assumptions||'Candidate, not an annotated or verified product.'}))};
}
export function projectOverviewTracks(data,{wideTrackView,matchingOverview,state}){
  if(!wideTrackView||!matchingOverview)return data;
  return {...data,sequence:'',start:0,end:matchingOverview.size||state.end,warnings:matchingOverview.warnings||[],tracks:[
    {id:'chromosome-genes',kind:'genes',label:matchingOverview.track?.label||'Chromosome gene regions',type:'genePred',features:matchingOverview.genes||[],truncated:matchingOverview.truncated},
    ...(data.tracks||[]).filter(track=>track.kind!=='genes').map(track=>({...track,label:`${track.label||track.id} (loaded interval only)`,scope:{...track.scope,start:data.start,end:data.end},truncated:true})),
    {id:'gene-span-coverage',kind:'custom',label:'Observed gene-span coverage (not expression)',type:'bigWig',features:(matchingOverview.bins||[]).map(bin=>({...bin,value:bin.coverage,name:`${Math.round(bin.coverage*100)}% observed coverage`})),truncated:matchingOverview.truncated}
  ]};
}
export function captureAutomaticEvidence(publisher,owner,context,overview){
  const automatic=publisher.getLatest(owner);
  return {automatic,evidence:projectOverviewTracks(projectEvidenceData(context,publisher.getActive(owner)),overview)};
}

/** Immediate scientific snapshot; only its UI presentation may be interruptible. */
export function createAutomaticPublisher({setPresentation,transition,readContext}){
  let latest=null,generation=0,literalClearEnqueued=false,sceneInvalidated=false;
  const sceneListeners=new Set();
  const notifyScene=()=>{for(const listener of [...sceneListeners])try{listener();}catch{/* Presentation listeners cannot interrupt scientific edits. */}};
  const compatible=(result,context)=>!result||!!context&&context.historyIndex===null&&result.owner===context.owner&&result.source?.sequence===context.sequence&&result.source?.genome===context.genome&&result.source?.chrom===context.chrom&&result.source?.start===context.start&&result.source?.domain===context.domain&&result.source?.revision===context.revision&&(result.source?.sourceVersion??null)===(context.sourceVersion??null);
  const publisher={
    subscribeScene(listener){sceneListeners.add(listener);return()=>sceneListeners.delete(listener);},
    sceneDiagnostics(){return {subscribers:sceneListeners.size};},
    isSceneLayerActive(owner,source,key,layer){return !!latest&&!!owner&&!!source&&!!layer&&['motifs','orfs','guides','primers'].includes(key)&&Object.hasOwn(latest,key)&&!sceneInvalidated&&latest.owner===owner&&latest.source===source&&latest[key]===layer&&compatible(latest,readContext());},
    invalidateDraft(next){
      const context=readContext();
      if(!context||context.historyIndex!==null||context.domain!=='project'||!next||
        ['owner','genome','chrom','start'].some(key=>next[key]!==context[key])||
        typeof next.sequence!=='string'||next.sequence===context.sequence&&next.revision===context.revision)return false;
      // Same-event presentation invalidation, without deleting historical output
      // or speculatively changing the last committed publication context.
      ++generation;sceneInvalidated=true;
      if(!literalClearEnqueued){literalClearEnqueued=true;recordDiagnosticTrigger(globalThis.window,'automatic-enqueue-draft-clear');if(globalThis.window?.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled===true)recordPhasePublication(globalThis.window,{stage:'enqueue',reason:'draft-clear',publisher,generation,result:null});setPresentation(null);}
      notifyScene();
      return true;
    },
    publish(result,status){
      const context=readContext();
      if(!compatible(result,context))return;
      latest=result;sceneInvalidated=false;const token=++generation;
      // Only a literal urgent clear proves the pending presentation is null.
      // A conditional reconciliation updater may preserve compatible state.
      if(result)literalClearEnqueued=false;
      else if(literalClearEnqueued){notifyScene();return;}
      const apply=()=>{
        recordDiagnosticTrigger(globalThis.window,result&&status==='ready'?'automatic-enqueue-ready':'automatic-enqueue-immediate');
        if(globalThis.window?.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled===true)recordPhasePublication(globalThis.window,{stage:'enqueue',reason:result&&status==='ready'?'ready':'immediate',publisher,generation:token,result});
        return setPresentation(previous=>{const accepted=token===generation&&compatible(result,readContext()),returned=accepted?result:previous;if(globalThis.window?.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled===true)recordPhasePublication(globalThis.window,{stage:'updater',reason:result&&status==='ready'?'ready':'immediate',publisher,generation:token,result,previous,returned,accepted});return returned;});
      };
      if(result&&status==='ready')transition(apply);else apply();
      notifyScene();
    },
    reconcileContext(){
      // React may reuse an eagerly evaluated updater during a rebase. An
      // explicit urgent clear must supersede that queued presentation too.
      if(latest&&!compatible(latest,readContext())){
        ++generation;sceneInvalidated=true;
        if(!literalClearEnqueued){const token=generation;recordDiagnosticTrigger(globalThis.window,'automatic-enqueue-reconcile');if(globalThis.window?.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled===true)recordPhasePublication(globalThis.window,{stage:'enqueue',reason:'reconcile',publisher,generation:token,result:null});setPresentation(previous=>{const accepted=!!previous&&!compatible(previous,readContext()),returned=accepted?null:previous;if(globalThis.window?.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled===true)recordPhasePublication(globalThis.window,{stage:'updater',reason:'reconcile',publisher,generation:token,result:null,previous,returned,accepted});return returned;});}
        notifyScene();
      }
    },
    getLatest(owner){return latest?.owner===owner?latest:null;},
    getActive(owner){return latest?.owner===owner&&compatible(latest,readContext())?latest:null;}
  };
  return publisher;
}
