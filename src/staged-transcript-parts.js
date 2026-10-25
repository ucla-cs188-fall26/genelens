import {prepareTranscriptContextPartsWork} from '../shared/transcript-context.js';
import {transcriptSourceIdentity} from '../shared/transcript-display.js';
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from '../shared/automatic-scene-gate.js';
import {projectionWorkControl} from '../shared/projection-work.js';
import {geneExonsWork} from '../shared/gene-annotation.js';
import {trackProjectionScheduler} from './staged-track-projection.js';

const empty=Object.freeze([]);
const unavailableGate=Object.freeze({isCurrent:()=>false,subscribe:()=>()=>{}});
const sameView=(a,b)=>a?.models===b.models&&a.min===b.min&&a.max===b.max&&(a.includeGeneExonCounts===true)===(b.includeGeneExonCounts===true);
function* sourceMembershipWork(models,options){
 const work=projectionWorkControl(options),members=new Map();work.check();
 for(const model of models){
  const receipt=work.step('transcript-source-membership');if(receipt){yield receipt;work.check();}
  members.set(model,{key:transcriptSourceIdentity(model),scientific:model[AUTOMATIC_PRESENTATION_GATE]});
 }
 work.check();return members;
}
function* preparedPartsWork(model,cached,retain,min,max,includeGeneExonCounts,options){
 const work=projectionWorkControl(options),prepared=cached||(yield* prepareTranscriptContextPartsWork(model,options)),parts=prepared.parts,segments=prepared.segments,index=cached?.index||new Map(),visible=retain?[]:null,geometry=retain?[]:null;
 let count=0;
 for(let position=0;position<parts.length;position++){
  const part=parts[position];
  const receipt=work.step('transcript-prepared-part');if(receipt){yield receipt;work.check();}
  if(retain&&!cached){const bucket=index.get(part.id);if(bucket)bucket.push(part);else index.set(part.id,[part]);}
  if(part.end>min&&part.start<max){count++;if(retain){visible.push(part);geometry.push(segments[position]);}}
 }
 let visibleExons=null;
 if(retain&&includeGeneExonCounts){
  const exons=yield* geneExonsWork(model,options);visibleExons=0;
  if(!Array.isArray(exons)){
   // Preserve the original unusual native method/error boundary. Ordinary
   // published exon arrays use the bounded sparse-aware scan below.
   work.check();visibleExons=exons.filter(exon=>exon.end>min&&exon.start<max).slice(0,128).length;work.check();
  }else for(let position=0,length=exons.length;position<length;position++){
   const receipt=work.step('transcript-visible-exon');if(receipt){yield receipt;work.check();}
   if(position in exons&&exons[position].end>min&&exons[position].start<max)visibleExons=Math.min(128,visibleExons+1);
  }
 }
 work.check();return {count,...(retain?{segments,parts,index,visible,geometry,visibleExons}:{})};
}

/** One current source membership index; full part arrays only for explicitly
 * displayed wrappers and corresponding canonical action targets. Other model
 * arrays are discarded after exact counting.
 * Source ownership and per-view intent are separate, never semantic ABA grants. */
export function createStagedTranscriptParts({scheduler=trackProjectionScheduler,workQuantum=2048,onChange=()=>{}}={}){
 let active=true,input=null,sourceOwner=null,sourceModels=null,members=null,intent=null,viewIndex=null,viewMembers=null,aliases=null,membership=null,work=null,pending=null,failure=null,counts=null,commits=0;
 let cache=new Map(),modelCounts=new Map();
 const current=()=>{try{return active&&input?.isCurrent()===true;}catch{return false;}};
 function notify(){try{onChange();}catch{}}
 function createMembership(capturedIntent){
  let live=true;const locals=new WeakMap(),listeners=new Set();
  const infoFor=model=>viewMembers?.has(model)?members?.get(model):aliases?.get(model);
  const api=Object.freeze({token:capturedIntent,gateFor(model,localGate){
   const info=infoFor(model);
   if(!live||capturedIntent!==intent||!info||!localGate||typeof localGate!=='object')return unavailableGate;
   let models=locals.get(localGate);if(!models){models=new WeakMap();locals.set(localGate,models);}
   let gate=models.get(model);if(gate)return gate;
   const member=()=>live&&active&&capturedIntent===intent&&current()&&infoFor(model)===info&&transcriptSourceIdentity(model)===info.key&&model[AUTOMATIC_PRESENTATION_GATE]===info.scientific&&live&&capturedIntent===intent&&current()&&live&&active&&capturedIntent===intent&&infoFor(model)===info;
   gate=Object.freeze({
    isCurrent:()=>member()&&automaticGateCurrent(localGate)&&member(),
    subscribe(listener){
     if(!live)return()=>{};
     const subscription={listener};listeners.add(subscription);let release;
     try{release=localGate.subscribe?.(listener);}catch(error){listeners.delete(subscription);throw error;}
     return()=>{listeners.delete(subscription);if(typeof release==='function')release();};
    }
   });
   models.set(model,gate);return gate;
  }});
  return {api,retire(){if(!live)return;live=false;for(const subscription of [...listeners])if(listeners.has(subscription))try{Promise.resolve(subscription.listener()).catch(()=>{});}catch{}listeners.clear();}};
 }
 function cancel(){if(pending!==null){scheduler.cancel(pending);pending=null;}const old=work;work=null;old?.iterator.return();}
 function schedule(){
  if(!current()||!work||pending!==null)return;
  let scheduling=true,synchronous=false;
  try{pending=scheduler.schedule(()=>{if(scheduling){synchronous=true;return;}step();});scheduling=false;if(synchronous)throw TypeError('Projection scheduler must defer continuations.');}
  catch(error){scheduling=false;cancel();failure=error;notify();}
 }
 function startSource(){
  const captured={kind:'source',iterator:null,owner:sourceOwner,models:sourceModels};
  captured.iterator=sourceMembershipWork(sourceModels,{workQuantum,isCurrent:()=>current()&&work===captured&&sourceOwner===captured.owner&&sourceModels===captured.models});
  work=captured;schedule();
 }
 function startView(){
  const captured={kind:'view',iterator:null,intent,input},options={workQuantum,isCurrent:()=>current()&&work===captured&&intent===captured.intent};
  captured.iterator=(function*(){
   const control=projectionWorkControl(options),index=new Map(),visibleMembers=new Set(),displayAliases=new Map(),occurrences=new Map(),queue=[],queued=new Set(),retained=new Set();
   for(const model of captured.input.models){
    const receipt=control.step('transcript-view-membership');if(receipt){yield receipt;control.check();}
    if(!members.has(model))throw Error('Current transcript model is outside its captured source catalogue.');
    const key=members.get(model).key,bucket=index.get(key);if(bucket)bucket.push(model);else index.set(key,[model]);
    visibleMembers.add(model);occurrences.set(model,(occurrences.get(model)||0)+1);
   }
   // Scene display and canonical source models are intentionally distinct
   // wrappers. Preserve display parts, but validate actions against canonical
   // parts exactly as currentTranscriptPart did, never a display substitution.
   for(const display of captured.input.displayed){
    const receipt=control.step('transcript-part-priority');if(receipt){yield receipt;control.check();}
    const key=display.sourceRecordKey??transcriptSourceIdentity(display),bucket=index.get(key)||empty;
    let canonical=null;
    for(const candidate of bucket){
     const receipt=control.step('transcript-part-priority');if(receipt){yield receipt;control.check();}
     if(!display.sourceRecordKey||display.sourceVersion==null||display.sourceVersion===(candidate.sourceVersion??candidate.transcriptSource?.sourceVersion)){canonical=candidate;break;}
    }
    if(!canonical)throw Error('Displayed transcript is outside the captured current model set.');
    displayAliases.set(display,{key:transcriptSourceIdentity(display),scientific:display[AUTOMATIC_PRESENTATION_GATE]});
    for(const model of [canonical,display]){retained.add(model);if(!queued.has(model)){queued.add(model);queue.push(model);}}
   }
   for(const model of captured.input.models){
    const receipt=control.step('transcript-part-priority');if(receipt){yield receipt;control.check();}
    if(!queued.has(model)){queued.add(model);queue.push(model);}
   }
   for(const model of cache.keys())if(!retained.has(model))cache.delete(model);
   yield {kind:'view-ready',index,visibleMembers,displayAliases};control.check();
   let total=0;
   for(const model of queue){
    const receipt=control.step('transcript-count-model');if(receipt){yield receipt;control.check();}
    const retain=retained.has(model),cached=cache.get(model),canonical=visibleMembers.has(model),displayed=captured.input.displayed.includes(model);
    let result;
    if(modelCounts.has(model)&&(!retain||cached?.intent===captured.intent))result={count:modelCounts.get(model)};
    else result=yield* preparedPartsWork(model,cached,retain,captured.input.min,captured.input.max,captured.input.includeGeneExonCounts===true,options);
    if(canonical)total+=result.count*occurrences.get(model);
    yield {kind:'model-ready',model,result,retain,canonical,displayed};control.check();
   }
   let geometryParts=0;
   for(const model of captured.input.displayed){
    const receipt=control.step('transcript-geometry-count');if(receipt){yield receipt;control.check();}
    geometryParts+=Math.min(128,cache.get(model).visible.length);
   }
   return {models:captured.input.models.length,displayedModels:captured.input.displayed.length,parts:total,geometryParts};
  })();
  work=captured;schedule();
 }
 function step(){
  pending=null;const captured=work;if(!current()||!captured){cancel();return;}
  try{
   const next=captured.iterator.next();if(work!==captured||!current())return;
   if(next.done){work=null;if(captured.kind==='source'){members=next.value;startView();}else{counts=next.value;notify();}return;}
   if(next.value.kind==='view-ready'){viewIndex=next.value.index;viewMembers=next.value.visibleMembers;aliases=next.value.displayAliases;notify();}
   else if(next.value.kind==='model-ready'){
    const {model,result,retain,canonical,displayed}=next.value;if(canonical)modelCounts.set(model,result.count);
    if(retain&&result.parts)cache.set(model,{...result,intent:captured.intent});
    // Unselected counts are private until the complete total is known. Avoid
    // one render per unrelated model while only selected data is actionable.
    if(displayed)notify();
   }
   if(work===captured&&current())schedule();
  }catch(error){if(work!==captured)return;cancel();failure=error;notify();}
 }
 function read(next){
  const capturedIntent=intent,matching=input&&input.owner===next.owner&&sameView(input,next)&&input.displayed===next.displayed&&sourceOwner===(next.sourceOwner??next.owner)&&sourceModels===(next.sourceModels??next.models);
  const owns=()=>current()&&matching&&capturedIntent===intent&&viewIndex!==null;
  const currentModel=record=>{
   if(!record||!owns())return null;
   const key=record.sourceRecordKey??transcriptSourceIdentity(record),bucket=viewIndex.get(key)||empty;
   for(const model of bucket){
    const member=members.get(model);
    if(transcriptSourceIdentity(model)!==member.key||model[AUTOMATIC_PRESENTATION_GATE]!==member.scientific)continue;
    if((!record.sourceRecordKey||record.sourceVersion==null||record.sourceVersion===(model.sourceVersion??model.transcriptSource?.sourceVersion))&&automaticGateCurrent(member.scientific))return owns()?model:null;
   }
   return null;
  };
  const currentPart=record=>{
   const model=currentModel(record),entry=model&&cache.get(model);if(!model||entry?.intent!==capturedIntent||!owns())return null;
   const bucket=entry.index.get(record.id)||empty;
   for(const part of bucket)if(part.start===record.start&&part.end===record.end&&part.sourceRecordKey===record.sourceRecordKey)return owns()?part:null;
   return null;
  };
  const sectionFor=model=>{
   const entry=matching&&cache.get(model),ready=entry?.intent===capturedIntent&&owns();
   return {model,status:ready?'ready':matching&&failure?'unavailable':'pending',parts:ready?entry.visible:empty,geometryParts:ready?entry.geometry:empty,visibleExons:ready?entry.visibleExons??null:null};
  };
  const sections=next.displayed.map(sectionFor);
  return {token:capturedIntent,membership:matching?membership?.api:null,status:matching&&counts&&owns()?'ready':matching&&failure?'unavailable':'pending',counts:matching&&owns()?counts:null,sections,sectionFor,currentModel,currentPart,isCurrent:owns};
 }
 return Object.freeze({
  commit(next){
   if(!active)return;
   const nextSourceOwner=next.sourceOwner??next.owner,nextSourceModels=next.sourceModels??next.models;
   const sourceChanged=sourceOwner!==nextSourceOwner||sourceModels!==nextSourceModels,viewChanged=!input||input.owner!==next.owner||!sameView(input,next),selectionChanged=input?.displayed!==next.displayed;
   if(!sourceChanged&&!viewChanged&&!selectionChanged){input=next;return;}
   const serial=++commits;membership?.retire();if(!active||serial!==commits)return;
   const preserveSource=work?.kind==='source'&&!sourceChanged;
   if(!preserveSource)cancel();
   intent=Object.freeze({});counts=null;viewIndex=null;viewMembers=null;aliases=null;failure=null;
   if(sourceChanged){members=null;cache=new Map();modelCounts=new Map();}
   else{
    if(viewChanged)modelCounts=new Map();
    // Keep only the previous bounded displayed/target set until staged view
    // preparation proves the next set, then prune there. No historical growth.
   }
   input=next;sourceOwner=nextSourceOwner;sourceModels=nextSourceModels;
   membership=createMembership(intent);
   if(preserveSource)return;
   if(members)startView();else startSource();
  },
  read,
  dispose(){if(!active)return;active=false;membership?.retire();membership=null;cancel();input=null;members=null;sourceModels=null;sourceOwner=null;intent=null;viewIndex=null;viewMembers=null;aliases=null;counts=null;cache.clear();modelCounts.clear();}
 });
}
