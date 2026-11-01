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
const overviewTrackOrigins=new WeakMap(),overviewIdentityFields=['features','kind','type','scaleLock','sharedScale','units','metadata'];
const overviewCoverageOrigins=new WeakMap(),overviewCoverageFields=['start','end','coverage'];
// Only the original numeric producer writes this derivation receipt. It does
// not authenticate an overview: consumers must acquire its original source.
export function readOriginalOverviewCoverageOrigin(track){const receipt=overviewCoverageOrigins.get(track),source=receipt?.source.deref(),bins=receipt?.bins.deref();return source&&bins&&source.bins===bins&&track.features===receipt.features.deref()?source:null;}
function overviewCoverageTrack(overview){
 const bins=overview.bins||[];let immutable=Object.isFrozen(overview)&&Object.isFrozen(bins);
 const features=Object.freeze(bins.map(bin=>{immutable&&=Object.isFrozen(bin);for(const key of overviewCoverageFields){const field=Object.getOwnPropertyDescriptor(bin,key);immutable&&=!!field&&Object.hasOwn(field,'value')&&Number.isFinite(field.value);}return Object.freeze({...bin,value:bin.coverage,name:`${Math.round(bin.coverage*100)}% observed coverage`});}));
 const track=Object.freeze({id:'gene-span-coverage',kind:'custom',label:'Observed gene-span coverage (not expression)',type:'bigWig',features,truncated:overview.truncated});
 if(immutable)overviewCoverageOrigins.set(track,Object.freeze({source:new WeakRef(overview),bins:new WeakRef(bins),features:new WeakRef(features)}));return track;
}
// Metadata-only original producer receipt, not a source registrar or loan.
export function readOriginalOverviewTrackOrigin(track){const origin=overviewTrackOrigins.get(track),source=origin?.source.deref();if(!source)return null;for(let index=0;index<overviewIdentityFields.length;index++){const key=overviewIdentityFields[index],a=Object.getOwnPropertyDescriptor(source,key),b=Object.getOwnPropertyDescriptor(track,key);if(a&&!Object.hasOwn(a,'value')||b&&!Object.hasOwn(b,'value')||!a&&key in source||!b&&key in track||a?.value!==origin.values[index]||b?.value!==origin.values[index])return null;}return source;}
function overviewLoadedIntervalTrack(track,data){const output=Object.freeze({...track,label:`${track.label||track.id} (loaded interval only)`,scope:Object.freeze({...track.scope,start:data.start,end:data.end}),truncated:true});if(track!==null&&(typeof track==='object'||typeof track==='function'))overviewTrackOrigins.set(output,Object.freeze({source:new WeakRef(track),values:Object.freeze(overviewIdentityFields.map(key=>Object.getOwnPropertyDescriptor(output,key)?.value))}));return output;}
export function projectOverviewTracks(data,{wideTrackView,matchingOverview,state}){
  if(!wideTrackView||!matchingOverview)return data;
  return {...data,sequence:'',start:0,end:matchingOverview.size||state.end,warnings:matchingOverview.warnings||[],tracks:[
    {id:'chromosome-genes',kind:'genes',label:matchingOverview.track?.label||'Chromosome gene regions',type:'genePred',features:matchingOverview.genes||[],truncated:matchingOverview.truncated},
    ...(data.tracks||[]).filter(track=>track.kind!=='genes').map(track=>overviewLoadedIntervalTrack(track,data)),
    overviewCoverageTrack(matchingOverview)
  ]};
}
export function captureAutomaticEvidence(publisher,owner,context,overview){
  const automatic=publisher.getLatest(owner);
  return {automatic,evidence:projectOverviewTracks(projectEvidenceData(context,publisher.getActive(owner)),overview)};
}

/** Immediate scientific snapshot; only its UI presentation may be interruptible. */
export function createAutomaticPublisher(options){return constructAutomaticPublisher(options);}
// Mechanism only; genuine native-bound control membership is minted by its
// admitted original factory. Legacy construction creates no extra identity.
export function constructAutomaticPublisherControl(options,isCurrent){
 if(typeof isCurrent!=='function')throw TypeError('Original publisher control currentness required.');let control;
 const publisher=Object.freeze(constructAutomaticPublisher(options,value=>{control=value;},isCurrent));
 return Object.freeze({publisher,absenceGeneration:()=>control.absenceGeneration(),activeGeneration:(result,key)=>control.activeGeneration(result,key),publishOwned:(result,status)=>control.publishOwned(result,status),retirePayload:()=>control.retirePayload(),requireOwned:()=>control.requireOwned(),clearGeneration:generation=>control.clearGeneration(generation),primerPresentationContext:result=>control.primerPresentationContext(result)});
}
function constructAutomaticPublisher({setPresentation,transition,readContext},capture,controlCurrent){
  let latest=null,generation=0,literalClearEnqueued=false,sceneInvalidated=false,ownedRequest=null,ownedOnly=false,primerRestriction,primerRestrictionGeneration=0;
  const sceneListeners=new Set();
  const notifyScene=()=>{for(const listener of [...sceneListeners])try{listener();}catch{/* Presentation listeners cannot interrupt scientific edits. */}};
  const compatible=(result,context)=>!result||!!context&&context.historyIndex===null&&result.owner===context.owner&&result.source?.sequence===context.sequence&&result.source?.genome===context.genome&&result.source?.chrom===context.chrom&&result.source?.start===context.start&&result.source?.domain===context.domain&&result.source?.revision===context.revision&&(result.source?.sourceVersion??null)===(context.sourceVersion??null);
  const publisher={
    subscribeScene(listener){sceneListeners.add(listener);return()=>sceneListeners.delete(listener);},
    sceneDiagnostics(){return {subscribers:sceneListeners.size};},
    isSceneLayerActive(owner,source,key,layer){const expected=generation,active=!!latest&&!!owner&&!!source&&!!layer&&['motifs','orfs','guides','primers'].includes(key)&&Object.hasOwn(latest,key)&&!sceneInvalidated&&latest.owner===owner&&latest.source===source&&latest[key]===layer&&compatible(latest,readContext());return active&&(!controlCurrent||controlCurrent()&&generation===expected&&!sceneInvalidated&&latest?.owner===owner&&latest.source===source&&latest[key]===layer);},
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
      if(ownedOnly&&!ownedRequest&&result!==null)throw TypeError('Original owned Automatic publication source required.');
      const context=readContext();
      if(!compatible(result,context)||controlCurrent&&!controlCurrent())return;
      if(controlCurrent&&primerRestriction!==context?.draftPending){primerRestriction=context?.draftPending;++primerRestrictionGeneration;}
      latest=result;sceneInvalidated=false;const token=++generation;
      // Only a literal urgent clear proves the pending presentation is null.
      // A conditional reconciliation updater may preserve compatible state.
      if(result)literalClearEnqueued=false;
      else if(literalClearEnqueued){notifyScene();return;}
      if(ownedRequest){
       const request=ownedRequest;let queuedResult=result,queueLive=true;
       const receipt=Object.freeze({generation:token,isCurrent:()=>queueLive&&(!controlCurrent||controlCurrent())&&token===generation&&compatible(queuedResult,readContext())&&queueLive&&controlCurrent()&&token===generation,releaseQueue(){queueLive=false;queuedResult=null;}});request.receipt=receipt;request.generation=token;
       const apply=()=>{if(!queueLive)return;const update=previous=>{if(!queueLive)return previous;const accepted=(!controlCurrent||controlCurrent())&&token===generation&&compatible(queuedResult,readContext())&&queueLive&&controlCurrent()&&token===generation;return accepted?queuedResult:previous;};return setPresentation(update,receipt);};
       try{if(result&&status==='ready')transition(apply,receipt);else apply();}finally{result=null;}
       notifyScene();return;
      }
      const apply=()=>{
        recordDiagnosticTrigger(globalThis.window,result&&status==='ready'?'automatic-enqueue-ready':'automatic-enqueue-immediate');
        if(globalThis.window?.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled===true)recordPhasePublication(globalThis.window,{stage:'enqueue',reason:result&&status==='ready'?'ready':'immediate',publisher,generation:token,result});
        return setPresentation(previous=>{const accepted=(!controlCurrent||controlCurrent())&&token===generation&&compatible(result,readContext())&&(!controlCurrent||controlCurrent()&&token===generation),returned=accepted?result:previous;if(globalThis.window?.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled===true)recordPhasePublication(globalThis.window,{stage:'updater',reason:result&&status==='ready'?'ready':'immediate',publisher,generation:token,result,previous,returned,accepted});return returned;});
      };
      if(result&&status==='ready')transition(apply);else apply();
      notifyScene();
    },
    reconcileContext(){
      if(controlCurrent){const context=readContext();if(controlCurrent()&&primerRestriction!==context?.draftPending){primerRestriction=context?.draftPending;++primerRestrictionGeneration;notifyScene();}}
      // React may reuse an eagerly evaluated updater during a rebase. An
      // explicit urgent clear must supersede that queued presentation too.
      if(latest&&!compatible(latest,readContext())){
        ++generation;sceneInvalidated=true;
        if(!literalClearEnqueued){const token=generation;recordDiagnosticTrigger(globalThis.window,'automatic-enqueue-reconcile');if(globalThis.window?.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled===true)recordPhasePublication(globalThis.window,{stage:'enqueue',reason:'reconcile',publisher,generation:token,result:null});setPresentation(previous=>{const accepted=(!controlCurrent||controlCurrent())&&!!previous&&!compatible(previous,readContext())&&(!controlCurrent||controlCurrent()&&token===generation),returned=accepted?null:previous;if(globalThis.window?.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled===true)recordPhasePublication(globalThis.window,{stage:'updater',reason:'reconcile',publisher,generation:token,result:null,previous,returned,accepted});return returned;});}
        notifyScene();
      }
    },
    getLatest(owner){return (!controlCurrent||controlCurrent())&&latest?.owner===owner?latest:null;},
    getActive(owner){return (!controlCurrent||controlCurrent())&&latest?.owner===owner&&compatible(latest,readContext())?latest:null;}
  };
  if(capture)capture({primerPresentationContext(result){const expected=generation,restriction=primerRestrictionGeneration;if(!controlCurrent()||sceneInvalidated||latest!==result)return null;const context=readContext();if(context?.historyIndex!==null||context?.draftPending!==false||primerRestriction!==false||restriction!==primerRestrictionGeneration||!compatible(result,context)||!controlCurrent()||sceneInvalidated||latest!==result||generation!==expected||restriction!==primerRestrictionGeneration||primerRestriction!==false)return null;return Object.freeze({generation:expected,restrictionGeneration:restriction,workspaceId:context.owner,historyIndex:context.historyIndex,draftPending:context.draftPending});},requireOwned(){ownedOnly=true;},absenceGeneration:()=>!sceneInvalidated&&latest===null?generation:null,clearGeneration(expected){if(generation!==expected)return false;latest=null;sceneInvalidated=true;++generation;notifyScene();return true;},activeGeneration:(result,key)=>{if(key!==undefined&&!['motifs','orfs','guides','primers'].includes(key))return null;const expected=generation;if(!controlCurrent()||sceneInvalidated||latest!==result||!compatible(latest,readContext())||key!==undefined&&!publisher.isSceneLayerActive(result?.owner,result?.source,key,result?.[key]))return null;return controlCurrent()&&!sceneInvalidated&&latest===result&&generation===expected?expected:null;},publishOwned(result,status){const prior=ownedRequest,request={receipt:null,generation:null};ownedRequest=request;try{publisher.publish(result,status);return request;}finally{ownedRequest=prior;result=null;}},retirePayload(){latest=null;sceneInvalidated=true;++generation;notifyScene();}});
  return publisher;
}
