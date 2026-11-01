import {useEffect,useMemo,useRef,useState,useInsertionEffect} from 'react';
import {api} from './api.js';
import {startReferenceViewportAcquisition} from './reference-viewport-acquisition.js';
import {createReferenceSequenceStore,scopeReferenceSequenceCoverage} from '../shared/reference-sequence-store.js';
import {EvidenceCache} from '../shared/evidence-cache.js';
import {validChromosomeMetadata} from '../shared/chromosome-metadata.js';
import {createChromosomeMetadataRequest} from './chromosome-metadata-request.js';
import {fetchReferenceRegion} from './reference-region-client.js';
import {useReferencePrefetch} from './use-reference-prefetch.js';

export function useReferenceViewport(options){
  const {work,state,view,sceneLevel,chromosomes,historyIndex,tileCache,actorId,sessionToken,isCurrent,intent,timing,referenceSource,evidenceContextOwner,setChromosomeAssembly,setChromosomes,setStream:legacySetStream,setLoadingTiles,fail,metadataRetryEpoch=0,metadataOwnerToken,setMetadataStatus=()=>{},readMetadataScope,metadataSetTimer,metadataClearTimer,resources}=options;
  const prepareStreamPresentation=options.prepareStreamPresentation,publishStreamReceipt=options.publishStreamReceipt;
  const ownedStream=typeof prepareStreamPresentation==='function'&&typeof publishStreamReceipt==='function';
  const setStream=value=>{if(ownedStream&&value===null)publishStreamReceipt(null);legacySetStream(value);};
  const governed=Object.hasOwn(options,'resources');
  // Equivalent presentation wrappers must not retire a compatible store.
  const resourceKey=JSON.stringify([
    ...['nativeReservation','storeReservation'].flatMap(name=>['readers','transientBytes','retainedBytes','rowSlots','keySlots'].map(field=>resources?.[name]?.[field])),
    ...['priorityByPurpose','serverClassByPurpose'].flatMap(name=>['visible-sequence','motif-halo','transcript-flank','prefetch'].map(purpose=>resources?.[name]?.[purpose])),
    ...['readers','transientBytes','retainedBytes','rowSlots','keySlots'].map(field=>resources?.structureReserve?.[field]),
  ]);
  const storeOwner=useRef(null),committedScope=useRef(null);
  const [presentationEpoch,setPresentationEpoch]=useState(0),[storeEpoch,setStoreEpoch]=useState(0);
  const producerContext=useRef(null),publishedProducer=useRef(null),residentPlan=useRef(null),retainedViewport=useRef(null),retainedOwner=useRef(null);
  const dependencyScope=options.dependencyScope;
  const committedDependencyScope=useRef(null);
  const dependencyEnabled=!!(governed&&resources?.structureReserve&&typeof dependencyScope?.workspaceId==='string'&&dependencyScope.workspaceId===work?.id);
  // Cache ownership follows actor/session/workspace, not a chosen READ epoch.
  // Each consumer still carries its original private dependency.isCurrent.
  const capturedDependencyScope=useMemo(()=>{
    if(!dependencyEnabled)return undefined;
    const workspaceId=work.id,reader=Object.freeze({workspaceId,isCurrent(){
      try{
        const entry=committedDependencyScope.current;
        const owns=()=>entry&&committedDependencyScope.current===entry&&entry.reader===reader&&entry.actorId===actorId&&entry.sessionToken===sessionToken&&entry.workspaceId===workspaceId&&entry.value?.workspaceId===workspaceId;
        return !!owns()&&entry.value.isCurrent?.()===true&&!!owns();
      }catch{return false;}
    }});return reader;
  },[dependencyEnabled,work?.id,actorId,sessionToken]);
  useInsertionEffect(()=>{const entry={reader:capturedDependencyScope,value:dependencyScope,actorId,sessionToken,workspaceId:work?.id};committedDependencyScope.current=entry;return()=>{if(committedDependencyScope.current===entry)committedDependencyScope.current=null;};});
  const scope=useMemo(()=>({actorId,sessionToken}),[actorId,sessionToken,isCurrent,governed,resources?.ledger,resourceKey,capturedDependencyScope]);
  const [publishedOwner,setPublishedOwner]=useState(null);
  useInsertionEffect(()=>{committedScope.current=scope;return()=>{if(committedScope.current===scope)committedScope.current=null;};},[scope]);
  useEffect(() => {
    if (!state.genome || state.genome === "custom") {
      setChromosomeAssembly(state.genome);
      setChromosomes([
        { name: state.chrom, size: state.sequence.length },
      ]);
      setMetadataStatus({assembly:state.genome,status:'ready',error:null});
      return;
    }
    let dead = false;
    const controller=new AbortController(),requestMetadata=createChromosomeMetadataRequest({request:api,setTimer:metadataSetTimer,clearTimer:metadataClearTimer});
    const token=metadataOwnerToken;
    const owns=()=>!dead&&(!readMetadataScope||readMetadataScope()?.assembly===state.genome&&readMetadataScope()?.epoch===metadataRetryEpoch&&readMetadataScope()?.token===token);
    setMetadataStatus({assembly:state.genome,status:'pending',error:null});
    requestMetadata("/genome/" + state.genome + "/chromosomes",{signal:controller.signal})
      .then((cs) => {
        if (!Array.isArray(cs)) throw new Error("Chromosome metadata must be a list.");
        if(!validChromosomeMetadata(cs))throw Error('Chromosome metadata contains invalid names or sizes.');
        if (owns()) {setChromosomes(cs);setChromosomeAssembly(state.genome);setMetadataStatus({assembly:state.genome,status:cs.length?'ready':'unavailable',error:cs.length?null:'No reference chromosome sizes are available.'});}
      })
      .catch((e) => {
        if (owns()) {setMetadataStatus({assembly:state.genome,status:'failed',error:e.message});fail(e.message);}
      });
    return () => {
      dead = true;
      controller.abort();
    };
  }, [state.genome,state.genome==='custom'?state.chrom:null,state.genome==='custom'?state.sequence.length:null,metadataRetryEpoch,metadataOwnerToken]);
  useEffect(()=>{
    if(typeof actorId!=='string'||!actorId.length||!sessionToken||typeof sessionToken!=='object')return;
    if(governed&&!resources?.ledger?.owns?.({actorId,sessionToken}))return;
    let store;
    try{store=createReferenceSequenceStore({actorId,sessionToken,...(governed?{resources}:{}),...(capturedDependencyScope?{dependencyScope:capturedDependencyScope}:{}),isCurrent:()=>committedScope.current===scope&&(!isCurrent||isCurrent()),request:query=>{
      const {source,chrom,start,end,signal,purpose}=query;
      // The existing standard UCSC endpoint has no verified hub sequence route.
      if(source.hubUrl!==null)throw Error('Hub reference sequence transport is unavailable; no standard-source substitution was made.');
      return governed?fetchReferenceRegion(query):api('/region?'+new URLSearchParams({genome:source.assembly,chrom,start,end,tracks:'false',purpose}),undefined,{signal});
    }});}catch(error){if(!governed)throw error;return;}
    const owner={scope,store,optional:new EvidenceCache({maxEntries:6,maxBytes:8*1024*1024})};storeOwner.current=owner;setPublishedOwner(owner);
    return()=>{if(storeOwner.current===owner)storeOwner.current=null;store.dispose();};
  },[scope,storeEpoch]);
  const sourceKey=JSON.stringify(referenceSource??{provider:'UCSC',assembly:state.genome,hubUrl:null,version:null});
  const tilePlan = useMemo(() => {
    if (!Number.isFinite(view.center)||!Number.isFinite(view.span)||view.span<=0||view.span>100000||sceneLevel!=="sequence")return null;
    // Reuse only the current acquisition's ready, physically held source window.
    // Grid padding is not additional visible DNA demand inside that window.
    const resident=residentPlan.current,chrSize=chromosomes.find(c=>c.name===state.chrom)?.size??5e9;
    const visibleStart=Math.max(0,Math.floor(view.center-view.span/2)),visibleEnd=Math.min(chrSize,Math.ceil(view.center+view.span/2));
    if(resident&&resident.scope===scope&&resident.owner===storeOwner.current&&!resident.owner.store.stats().disposed&&resident.workId===work?.id&&resident.historyIndex===historyIndex&&resident.sourceKey===sourceKey&&resident.genome===state.genome&&resident.chrom===state.chrom&&resident.intent===intent&&!resident.signal.aborted&&resident.plan.start<=visibleStart&&resident.plan.end>=visibleEnd&&resident.plan.end<=chrSize)return resident.plan;
    const size=Math.min(100000,2**Math.ceil(Math.log2(Math.max(512,view.span*2)))),step=view.span>size/2?1:size/2;
    const chr=chromosomes.find(c=>c.name===state.chrom);
    const start=Math.max(0,Math.floor((view.center-view.span/2)/step)*step),end=Math.min(chr?.size??5e9,Math.max(start+size,Math.ceil(view.center+view.span/2)));
    if(end<=start)return null;
    return {start,end,key:`${state.genome}:${state.chrom}:${start}:${end}`};
  }, [view.center, view.span, sceneLevel, state.genome, state.chrom, chromosomes,scope,work?.id,historyIndex,sourceKey,intent]);
  const viewportSourceOwner=useMemo(()=>Object.freeze({}),[scope,work?.id,historyIndex,sourceKey,state.genome,state.chrom,intent]);
  useInsertionEffect(()=>{retainedOwner.current=viewportSourceOwner;return()=>{if(retainedOwner.current===viewportSourceOwner)retainedOwner.current=null;};},[viewportSourceOwner]);
  useEffect(()=>()=>{const old=retainedViewport.current;if(old?.owner===viewportSourceOwner){retainedViewport.current=null;old.release();}},[viewportSourceOwner]);
  const producerIdentity=useMemo(()=>Object.freeze({}),[scope,work?.id,historyIndex,sourceKey,tilePlan?.key,intent]);
  useInsertionEffect(()=>{
    producerContext.current={identity:producerIdentity,isCurrent,intent};
    return()=>{if(producerContext.current?.identity===producerIdentity){producerContext.current=null;publishedProducer.current?.retire();publishedProducer.current=null;}};
  },[producerIdentity]);
  const accessOptions={scope,work,historyIndex,sourceKey,state,intent,publishedOwner,committedScope,storeOwner,isCurrent,actorId};
  const referenceAccess=useReferenceAccess({...accessOptions,scientificOwner:options.scientificOwner});
  const readAccess=useReferenceAccess({...accessOptions,scientificOwner:options.readOwner,enabled:options.accessMode==='paired'&&typeof options.readOwner?.isCurrent==='function'});
  const viewportInsideLoaded = !state.browsingReference&&!!state.sequence&&!!tilePlan&&Math.max(0,Math.floor(view.center-view.span/2))>=state.start&&Math.ceil(view.center+view.span/2)<=state.start+state.sequence.length;
  const visibleReady=useReferencePrefetch({governed,resources,config:options.prefetch,scope,storeOwner,sourceKey,chrom:state.chrom,tilePlan,chromosomes,eligible:!!work&&historyIndex===null&&state.genome!=='custom'&&!viewportInsideLoaded,intent,isCurrent});
  useEffect(() => startReferenceViewportAcquisition({api,setTimeout,clearTimeout,storeOwner,committedScope,scope,governed,resources,work,historyIndex,state,tilePlan,viewportInsideLoaded,timing,sourceKey,intent,isCurrent,ownedStream,publishedProducer,evidenceContextOwner,visibleReady,setStream,setLoadingTiles,publishStreamReceipt,prepareStreamPresentation,fail,producerIdentity,producerContext,setPresentationEpoch,setStoreEpoch,residentPlan,retainedViewport,retainedOwner,viewportSourceOwner}), [
    tilePlan?.key,
    viewportInsideLoaded,
    state.genome,
    state.chrom,
    state.start,
    state.end,
    historyIndex,
    !!work,
    // Timing observes this existing acquisition. A measurement-only change must
    // never cancel/reacquire scientific data or manufacture a cache lookup.
    work?.id,scope,sourceKey,evidenceContextOwner,intent,prepareStreamPresentation,publishStreamReceipt,
    presentationEpoch,storeEpoch,
  ]);
  // A later accepted navigation may consume an already resident window without
  // restarting its producer. Observe a real bounded visible-interval lookup;
  // this snapshot is diagnostic only and never supplies presentation authority.
  useEffect(()=>{
    const resident=residentPlan.current,observer=timing?.reference;
    if(!observer||!timing.isCurrent?.()||!resident||resident.timingGeneration===observer.generation||resident.signal.aborted||resident.scope!==scope||resident.owner!==storeOwner.current||committedScope.current!==scope||resident.workId!==work?.id||resident.historyIndex!==historyIndex||resident.sourceKey!==sourceKey||resident.genome!==state.genome||resident.chrom!==state.chrom||resident.intent!==intent||sceneLevel!=='sequence'||!tilePlan||resident.plan!==tilePlan)return;
    try{
      if(isCurrent&&isCurrent()!==true||intent&&intent.isCurrent()!==true)return;
      const start=Math.max(resident.plan.start,Math.floor(view.center-view.span/2)),end=Math.min(resident.plan.end,Math.ceil(view.center+view.span/2));
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||end<=start||end-start>100000)return;
      resident.owner.store.coverage({source:JSON.parse(sourceKey),chrom:state.chrom,start,end,onTiming:observer.onTiming});
    }catch{/* An unavailable observation cannot change scientific loading. */}
  },[timing,view.center,view.span,tilePlan,scope,work?.id,historyIndex,sourceKey,state.genome,state.chrom,intent,isCurrent,sceneLevel]);
  return options.accessMode==='paired'?{scientific:referenceAccess,read:readAccess}:referenceAccess;
}

function useReferenceAccess({scope,work,historyIndex,sourceKey,state,scientificOwner,intent,publishedOwner,committedScope,storeOwner,isCurrent,actorId,enabled=true}){
  // The public dependency capability follows scientific source/load ownership,
  // not view pose or the immutable wrapper replaced by a view acknowledgement.
  const accessToken=useMemo(()=>Object.freeze({}),[scope,work?.id,historyIndex,sourceKey,state.genome,state.chrom,state.start,state.sequence,state.reference,state.sequenceRevision?.id,state.sourceVersion,state.sourceManifest?.sourceVersion,state.sourceManifest?.version,state.sourceManifest?.release,scientificOwner,intent]);
  const committedAccess=useRef(null);
  useInsertionEffect(()=>{committedAccess.current=accessToken;return()=>{if(committedAccess.current===accessToken)committedAccess.current=null;};},[accessToken]);
  const accessLifetime=useMemo(()=>{
    if(!enabled||!publishedOwner||publishedOwner.scope!==scope||!work||historyIndex!==null||state.genome==='custom')return null;
    const owner=publishedOwner,source=Object.freeze(JSON.parse(sourceKey)),chrom=state.chrom,leases=new Set();
    if(Reflect.ownKeys(source).length!==4||source.provider!=='UCSC'||source.assembly!==state.genome||!(source.hubUrl===null||typeof source.hubUrl==='string')||!(source.version===null||typeof source.version==='string'&&source.version))return null;
    const current=()=>{try{return committedAccess.current===accessToken&&committedScope.current===scope&&storeOwner.current===owner&&(!isCurrent||isCurrent()===true)&&(!intent||intent.isCurrent()===true)&&(scientificOwner===undefined||typeof scientificOwner?.isCurrent==='function'&&scientificOwner.isCurrent()===true);}catch{return false;}};
    const sameSource=value=>value&&Reflect.ownKeys(value).length===4&&['provider','assembly','hubUrl','version'].every(key=>value[key]===source[key]);
    const allowed=new Set(['source','genome','chrom','start','end','consumerId','generation','purpose','signal','dependency']);
    const access=Object.freeze({actorId,source,chrom,isCurrent:current,acquire(input){
      if(!current())throw Error('Reference dependency access retired.');
      if(!input||Reflect.ownKeys(input).some(key=>!allowed.has(key)))throw TypeError('Unsupported reference dependency query field.');
      if(!sameSource(input.source)||input.genome!==source.assembly||input.chrom!==chrom)throw TypeError('Reference dependency source or locus mismatch.');
      if(!Number.isSafeInteger(input.start)||!Number.isSafeInteger(input.end)||input.start<0||input.end<=input.start||input.end-input.start>100000)throw TypeError('Reference dependency bounds exceed the original request profile.');
      if(!['motif-halo','transcript-flank'].includes(input.purpose))throw TypeError('Unsupported reference dependency purpose.');
      const lease=owner.store.acquire({source,chrom,start:input.start,end:input.end,consumerId:input.consumerId,generation:input.generation,purpose:input.purpose,...(input.signal!==undefined?{signal:input.signal}:{}),...(Object.hasOwn(input,'dependency')?{dependency:input.dependency}:{})});
      const release=()=>{leases.delete(release);lease.release();};leases.add(release);
      const ready=lease.ready.then(value=>{if(!current())throw Error('Reference dependency access retired.');return value;});ready.catch(()=>{});
      return {...lease,ready,coverage:()=>scopeReferenceSequenceCoverage(lease.coverage(),current),release};
    }});
    return {access,retire(){for(const release of [...leases])release();}};
  },[publishedOwner,scope,accessToken,enabled]);
  const referenceAccess=accessLifetime?.access??null;
  useEffect(()=>()=>accessLifetime?.retire(),[accessLifetime]);
  return referenceAccess&&storeOwner.current===publishedOwner&&committedScope.current===scope?referenceAccess:null;
}
