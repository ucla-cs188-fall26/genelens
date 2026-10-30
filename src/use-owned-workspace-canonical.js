import {readOwnedWorkspaceTranscriptSource} from './owned-workspace-publication.js';
import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {prepareOwnedWorkspaceCanonicalCatalogue,prepareOwnedCanonicalViewport,sameOwnedCanonicalNativePlan} from './owned-workspace-canonical-catalogue.js';
import {prepareOwnedCanonicalTranscriptParts} from './owned-canonical-transcript-parts.js';
import {prepareOwnedCanonicalTranscriptGeometry} from './owned-canonical-transcript-geometry.js';
import {prepareOwnedCanonicalTranscriptPresentation} from './owned-canonical-transcript-presentation.js';

const empty=Object.freeze([]);
const partHandles=new WeakMap();
/** Committed native-source producer lifecycle. A viewport never retires the full
 * source; replacing the actual source retires its viewport and all part demands.
 * This hook does not certify mixed/reference/history projections by resemblance.
 */
export function useOwnedWorkspaceCanonical({workspace,publicationOwner,referenceSources=empty,referenceTrackGroups=empty,overviewSource,projectionTracks,includeWorking=true,enabled=true,min,max,scheduler,workQuantum=2048}){
 const nativeSupport=enabled?publicationOwner?.readSupport(workspace):null;
 const scientific=enabled&&nativeSupport&&!referenceSources.length&&!referenceTrackGroups.length&&!overviewSource?readOwnedWorkspaceTranscriptSource(workspace,nativeSupport.scope):null;
 const identity=scientific?.identity??workspace;
 const source=useMemo(()=>enabled?Object.freeze({workspace,publicationOwner,referenceSources,referenceTrackGroups,overviewSource,projectionTracks,includeWorking,enabled}):Object.freeze({enabled:false}),[enabled,enabled?identity:null,enabled?publicationOwner:null,enabled?referenceSources:null,enabled?referenceTrackGroups:null,enabled?overviewSource:null,scientific?null:enabled?projectionTracks:null,enabled?includeWorking:null]);
 const request=useMemo(()=>Object.freeze({source,workspace,projectionTracks}),[source,workspace,projectionTracks]);
 const committedRequest=useRef(request);
 useInsertionEffect(()=>{committedRequest.current=request;},[request]);
 const view=useMemo(()=>Object.freeze({source,min,max}),[source,min,max]);
 const committedSource=useRef(null),committedView=useRef(null),sourceRuntime=useRef(null),viewRuntime=useRef(null);
 const [sourceResult,setSourceResult]=useState(null),[viewResult,setViewResult]=useState(null);
 useInsertionEffect(()=>{committedSource.current=source;return()=>{if(committedSource.current===source)committedSource.current=null;};},[source]);
 useInsertionEffect(()=>{committedView.current=view;return()=>{if(committedView.current===view)committedView.current=null;};},[view]);
 useLayoutEffect(()=>{
  if(!enabled){sourceRuntime.current=null;return;}
  const controller=new AbortController(),captured={source,controller,catalogue:null,parts:new Set(),scope:null,request,catalogues:new Set()};sourceRuntime.current=captured;
  const current=()=>committedSource.current===source&&sourceRuntime.current===captured&&!controller.signal.aborted;
  const support=enabled?publicationOwner?.readSupport(source.workspace):null;
  if(!support){setSourceResult({source,status:'unavailable'});return()=>{controller.abort();if(sourceRuntime.current===captured)sourceRuntime.current=null;};}
  captured.scope=support.scope;let admitted=false;setSourceResult({source,status:'pending',admitted});
  prepareOwnedWorkspaceCanonicalCatalogue(source.workspace,{scope:support.scope,referenceSources,referenceTrackGroups,overviewSource,projectionTracks:source.projectionTracks,includeWorking,onSourceAdmitted(){if(current()){admitted=true;setSourceResult({source,status:'pending',admitted});}},isCurrent:current,signal:controller.signal,...(scheduler?{schedule:scheduler}:{}),workQuantum}).then(catalogue=>{
   if(!current()){catalogue.release();return;}captured.catalogue=catalogue;captured.catalogues.add(catalogue);setSourceResult({source,status:'ready',admitted,catalogue,captured});
  },error=>{if(current())setSourceResult({source,status:'unavailable',admitted,error});});
  return()=>{controller.abort();if(sourceRuntime.current===captured)sourceRuntime.current=null;for(const part of captured.parts)part.release();captured.parts.clear();for(const catalogue of captured.catalogues)catalogue.release();captured.catalogues.clear();};
 },[source,scheduler,workQuantum]);
 const actualSource=sourceResult?.source===source?sourceResult:null;
 useLayoutEffect(()=>{
  const captured=actualSource?.captured;
  if(!scientific||actualSource?.status!=='ready'||!captured||captured.request===request)return;
  const controller=new AbortController();let replacement,accepted=false;
  const current=()=>committedSource.current===source&&sourceRuntime.current===captured&&committedRequest.current===request&&!controller.signal.aborted;
  prepareOwnedWorkspaceCanonicalCatalogue(workspace,{scope:captured.scope,referenceSources,referenceTrackGroups,overviewSource,projectionTracks,includeWorking,isCurrent:()=>committedSource.current===source&&sourceRuntime.current===captured,signal:AbortSignal.any([controller.signal,captured.controller.signal]),...(scheduler?{schedule:scheduler}:{}),workQuantum}).then(async catalogue=>{
   replacement=catalogue;if(!current()){catalogue.release();return;}
   const same=await sameOwnedCanonicalNativePlan(captured.catalogue,catalogue,{signal:controller.signal,...(scheduler?{schedule:scheduler}:{}),workQuantum});
   if(!current()){catalogue.release();return;}captured.request=request;
   if(same){catalogue.release();replacement=null;return;}
   const prior=captured.catalogue;captured.catalogue=catalogue;captured.catalogues.add(catalogue);accepted=true;replacement=null;
   setSourceResult({source,status:'ready',admitted:true,catalogue,captured,prior});
  }).catch(error=>{replacement?.release();if(current())setSourceResult({source,status:'unavailable',error,captured});});
  return()=>{if(!accepted)controller.abort();replacement?.release();};
 },[request,actualSource,scheduler,workQuantum]);
 useLayoutEffect(()=>{
  if(actualSource?.status!=='ready')return;
  const controller=new AbortController(),captured={view,projection:null,geometries:new Set(),presentations:new Set()};viewRuntime.current=captured;setViewResult({view,status:'pending'});
  const current=()=>committedView.current===view&&viewRuntime.current===captured&&!controller.signal.aborted&&actualSource.catalogue.isCurrent();
  prepareOwnedCanonicalViewport(actualSource.catalogue,{scope:actualSource.captured.scope,min,max,isCurrent:current,signal:controller.signal,...(scheduler?{schedule:scheduler}:{}),workQuantum}).then(projection=>{
   if(!current()){projection.release();return;}captured.projection=projection;setViewResult({view,status:'ready',projection});
  },error=>{if(current())setViewResult({view,status:'unavailable',error});});
  return()=>{controller.abort();if(viewRuntime.current===captured)viewRuntime.current=null;for(const presentation of captured.presentations)presentation.release();captured.presentations.clear();for(const geometry of captured.geometries)geometry.release();captured.geometries.clear();captured.projection?.release();if(actualSource.prior){actualSource.prior.release();actualSource.captured.catalogues.delete(actualSource.prior);}};
 },[view,actualSource,scheduler,workQuantum]);
 const actualView=viewResult?.view===view?viewResult:null;
 return useMemo(()=>{
  const captured=actualSource?.captured,catalogue=actualSource?.catalogue,projection=actualView?.projection;
  const current=()=>committedSource.current===source&&sourceRuntime.current===captured&&captured?.catalogue===catalogue&&catalogue?.isCurrent()===true;
  return Object.freeze({status:actualSource?.status==='ready'?(actualView?.status??'pending'):(actualSource?.status??(enabled?'pending':'unavailable')),sourceAdmitted:actualSource?.admitted===true,
   models:projection?.models??empty,sourceModels:catalogue?.models??empty,catalogue:catalogue??null,
   isCurrent:()=>current()&&committedView.current===view&&projection?.isCurrent()===true,
   async prepareParts(model,{signal}={}){
    if(!current())throw new DOMException('Canonical source retired.','AbortError');
    const parts=await prepareOwnedCanonicalTranscriptParts(catalogue,model,{scope:captured.scope,isCurrent:current,signal,...(scheduler?{schedule:scheduler}:{}),workQuantum});
    if(!current()){parts.release();throw new DOMException('Canonical source retired.','AbortError');}
    // Wrapped release removes the demand from the actual committed source owner.
    let released=false;const owned=Object.freeze({...parts,release(){if(released)return;released=true;captured.parts.delete(owned);parts.release();}});partHandles.set(owned,{parts,source:captured});captured.parts.add(owned);return owned;
   },
   async prepareGeometry(partHandle,{signal,includeGeneExonCounts=false}={}){
    const handle=partHandles.get(partHandle),viewport=viewRuntime.current;
    const available=()=>current()&&committedView.current===view&&viewRuntime.current===viewport&&viewport?.view===view&&partHandle.isCurrent();
    if(handle?.source!==captured||!available())throw new DOMException('Canonical geometry viewport retired.','AbortError');
    const geometry=await prepareOwnedCanonicalTranscriptGeometry(handle.parts,{scope:captured.scope,min,max,includeGeneExonCounts,isCurrent:available,signal,...(scheduler?{schedule:scheduler}:{}),workQuantum});
    if(!available()){geometry.release();throw new DOMException('Canonical geometry viewport retired.','AbortError');}
    let released=false;const owned=Object.freeze({...geometry,release(){if(released)return;released=true;viewport.geometries.delete(owned);geometry.release();}});viewport.geometries.add(owned);return owned;
   },
   async preparePresentation({signal,selected,geneView=false,onProgress}={}){
    const viewport=viewRuntime.current,available=()=>current()&&committedView.current===view&&viewRuntime.current===viewport&&viewport?.view===view;
    if(!available())throw new DOMException('Canonical presentation viewport retired.','AbortError');
    const presentation=await prepareOwnedCanonicalTranscriptPresentation(catalogue,{scope:captured.scope,min,max,selected,geneView,isCurrent:available,signal,...(onProgress?{onProgress}:{}),...(scheduler?{schedule:scheduler}:{}),workQuantum});
    if(!available()){presentation.release();throw new DOMException('Canonical presentation viewport retired.','AbortError');}
    let released=false;const owned=Object.freeze({...presentation,release(){if(released)return;released=true;viewport.presentations.delete(owned);presentation.release();}});viewport.presentations.add(owned);return owned;
   }
  });
 },[source,view,actualSource,actualView,enabled,scheduler,workQuantum]);
}
