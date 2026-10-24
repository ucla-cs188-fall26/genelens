import {useEffect,useMemo,useRef,useInsertionEffect,startTransition} from 'react';
import {api} from './api.js';
import {createReferenceSequenceStore,scopeReferenceSequenceCoverage} from '../shared/reference-sequence-store.js';
import {EvidenceCache} from '../shared/evidence-cache.js';
import {validChromosomeMetadata} from '../shared/chromosome-metadata.js';
import {createChromosomeMetadataRequest} from './chromosome-metadata-request.js';
import {fetchReferenceRegion} from './reference-region-client.js';
import {useReferencePrefetch} from './use-reference-prefetch.js';

export function useReferenceViewport(options){
  const {work,state,view,sceneLevel,chromosomes,historyIndex,tileCache,actorId,sessionToken,isCurrent,intent,timing,referenceSource,evidenceContextOwner,setChromosomeAssembly,setChromosomes,setStream,setLoadingTiles,fail,metadataRetryEpoch=0,metadataOwnerToken,setMetadataStatus=()=>{},readMetadataScope,metadataSetTimer,metadataClearTimer,resources}=options;
  const governed=Object.hasOwn(options,'resources');
  // Equivalent presentation wrappers must not retire a compatible store.
  const resourceKey=JSON.stringify([
    ...['nativeReservation','storeReservation'].flatMap(name=>['readers','transientBytes','retainedBytes','rowSlots','keySlots'].map(field=>resources?.[name]?.[field])),
    ...['priorityByPurpose','serverClassByPurpose'].flatMap(name=>['visible-sequence','motif-halo','transcript-flank','prefetch'].map(purpose=>resources?.[name]?.[purpose])),
  ]);
  const storeOwner=useRef(null),committedScope=useRef(null);
  const scope=useMemo(()=>({actorId,sessionToken}),[actorId,sessionToken,isCurrent,governed,resources?.ledger,resourceKey]);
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
    try{store=createReferenceSequenceStore({actorId,sessionToken,...(governed?{resources}:{}),isCurrent:()=>committedScope.current===scope&&(!isCurrent||isCurrent()),request:query=>{
      const {source,chrom,start,end,signal,purpose}=query;
      // The existing standard UCSC endpoint has no verified hub sequence route.
      if(source.hubUrl!==null)throw Error('Hub reference sequence transport is unavailable; no standard-source substitution was made.');
      return governed?fetchReferenceRegion(query):api('/region?'+new URLSearchParams({genome:source.assembly,chrom,start,end,tracks:'false',purpose}),undefined,{signal});
    }});}catch(error){if(!governed)throw error;return;}
    const owner={scope,store,optional:new EvidenceCache({maxEntries:6,maxBytes:8*1024*1024})};storeOwner.current=owner;
    return()=>{if(storeOwner.current===owner)storeOwner.current=null;store.dispose();};
  },[scope]);
  const tilePlan = useMemo(() => {
    if (!Number.isFinite(view.center)||!Number.isFinite(view.span)||view.span<=0||view.span>100000||sceneLevel!=="sequence")return null;
    const chr = chromosomes.find(c => c.name === state.chrom);
    const start=Math.max(0,Math.floor(view.center-view.span/2)),end=Math.min(chr?.size??5e9,Math.ceil(view.center+view.span/2));
    if(end<=start)return null;
    return {start,end,key:`${state.genome}:${state.chrom}:${start}:${end}`};
  }, [view.center, view.span, sceneLevel, state.genome, state.chrom, chromosomes]);
  const sourceKey=JSON.stringify(referenceSource??{provider:'UCSC',assembly:state.genome,hubUrl:null,version:null});
  const viewportInsideLoaded = !state.browsingReference&&!!state.sequence&&!!tilePlan&&tilePlan.start>=state.start&&tilePlan.end<=state.start+state.sequence.length;
  const visibleReady=useReferencePrefetch({governed,resources,config:options.prefetch,scope,storeOwner,sourceKey,chrom:state.chrom,tilePlan,chromosomes,eligible:!!work&&historyIndex===null&&state.genome!=='custom'&&!viewportInsideLoaded,intent,isCurrent});
  useEffect(() => {
    const owner=storeOwner.current;
    if(governed&&owner?.scope!==scope&&work&&historyIndex===null&&state.genome!=='custom'&&tilePlan&&!viewportInsideLoaded){
      setLoadingTiles(false);
      setStream({genome:state.genome,chrom:state.chrom,start:tilePlan.start,end:tilePlan.end,source:'UCSC',tracks:[],sequenceStatus:'loading',resourceState:{status:resources==null?'waiting':'refused'},resourceMessage:resources==null?'Reference resources are pending.':'Reference resource policy is unavailable.'});
      return;
    }
    if (!work || historyIndex !== null || state.genome === "custom"||owner?.scope!==scope) {
      setLoadingTiles(false);
      if(owner?.scope!==scope)setStream(null);
      return;
    }
    if (
      !tilePlan ||
      viewportInsideLoaded
    ) {
      setStream(null);
      setLoadingTiles(false);
      return;
    }
    const timingObservers=timing?.isCurrent()?timing.reference:null;
    let dead=false,lease=null,timer=null,optionalError=null;const controller=new AbortController(),generation=timingObservers?.generation??{};
    const query={source:JSON.parse(sourceKey),chrom:state.chrom,start:tilePlan.start,end:tilePlan.end};
    const owns=()=>!dead&&storeOwner.current===owner&&committedScope.current===scope&&(!isCurrent||isCurrent())&&(!intent||intent.isCurrent());
    const optional=()=>evidenceContextOwner==='source-intent'?null:[...owner.optional.entries.values()].map(entry=>entry.value).reverse().find(value=>value.sourceKey===sourceKey&&value.chrom===query.chrom&&value.start<=query.start&&value.end>=query.end);
    const region=coverage=>{const context=optional();return {genome:state.genome,chrom:state.chrom,start:coverage.start,end:coverage.end,...(coverage.status==='ready'?{sequence:coverage.sequence}:{}),source:'UCSC',tracks:context?.tracks??[],warnings:[...(context?.warnings??[]),...(coverage.status==='ready'?[]:['Reference sequence coverage is incomplete; gaps are not DNA ambiguity.']),...(optionalError?[optionalError]:[])],optionalContextStatus:context?'ready':optionalError?'failed':'loading',optionalContextScope:context?{start:context.start,end:context.end}:null,referenceCoverage:coverage,...(governed?{resourceState:coverage.resourceState??null,resourceMessage:coverage.resourceState?.reason??null}:{}),sourceVersion:coverage.sourceVersion??null,versionStatus:coverage.versionStatus,fetchedAt:coverage.provenance?.[0]?.fetchedAt??null,sequenceStatus:coverage.status==='failed'?'failed':coverage.status==='ready'?'ready':'loading',sequenceError:coverage.error};};
    const publish=coverage=>{if(owns()){visibleReady(coverage);startTransition(()=>{if(owns())setStream(region(intent?scopeReferenceSequenceCoverage(coverage,intent.isCurrent):coverage));});}};
    let cached;
    try{cached=owner.store.coverage({...query,onTiming:timingObservers?.onTiming});}catch(error){fail(error.message);setLoadingTiles(false);return;}
    // Preserve legacy implicit gene context without putting optional payloads in
    // immutable DNA chunks. Unified enabled-source acquisition remains LOAD14.
    const startOptional=()=>{
      if(evidenceContextOwner==='source-intent'||optional()||query.source.hubUrl!==null)return;
      api('/region?'+new URLSearchParams({genome:state.genome,chrom:query.chrom,start:query.start,end:query.end,tracks:'true'}),undefined,{signal:controller.signal}).then(body=>{
        if(!owns()||controller.signal.aborted)return;
        if(body.genome!==state.genome||body.chrom!==query.chrom||body.start!==query.start||body.end!==query.end||body.source!=='UCSC'||(body.hubUrl??null)!==query.source.hubUrl||!Array.isArray(body.tracks))throw Error('Optional reference context has invalid source or bounds.');
        if(query.source.version!==null&&body.sourceVersion!==query.source.version)throw Error('Optional reference context version does not match the pinned source.');
        if(!owner.optional.set(JSON.stringify([sourceKey,query.chrom,query.start,query.end]),{sourceKey,chrom:query.chrom,start:query.start,end:query.end,tracks:body.tracks,warnings:Array.isArray(body.warnings)?body.warnings:[]}))throw Error('Optional reference context exceeds its bounded cache; sequence remains independently ready.');
        publish(lease?.coverage()??owner.store.coverage(query));
      }).catch(error=>{if(owns()&&error?.name!=='AbortError'){optionalError=error.message;fail(error.message);publish(lease?.coverage()??owner.store.coverage(query));}});
    };
    const retire=()=>{dead=true;if(timer!==null)clearTimeout(timer);controller.abort();lease?.release();};
    if(cached.status==='ready'){
      try{lease=owner.store.acquire({...query,...timingObservers,consumerId:'viewport',generation,purpose:'visible-sequence',signal:controller.signal});publish(lease.coverage());setLoadingTiles(false);startOptional();}catch(error){fail(error.message);setLoadingTiles(false);}
      return retire;
    }
    publish(cached);
    timer = setTimeout(async () => {
      if(dead)return;
      setLoadingTiles(true);
      try {
        lease=owner.store.acquire({...query,...timingObservers,consumerId:'viewport',generation,purpose:'visible-sequence',signal:controller.signal,onUpdate:publish});
        const result=await lease.ready;
        if(owns()){publish(lease.coverage());if(result.error)fail(result.error);if(result.status==='ready')startOptional();}
      } catch (e) {
        if (!dead) fail(e.message);
      } finally {
        if (!dead) setLoadingTiles(false);
      }
    }, 80);
    return retire;
  }, [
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
    work?.id,scope,sourceKey,evidenceContextOwner,intent,
  ]);
}
