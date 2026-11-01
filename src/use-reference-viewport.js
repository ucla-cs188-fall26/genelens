import {recordDiagnosticTrigger} from '../shared/commit-diagnostic.js';
import {prepareReferenceViewportRepublisher} from './reference-republication-control.js';
import {referenceViewportRegion} from '../shared/reference-viewport-region.js';
import {useEffect,useMemo,useRef,useState,useInsertionEffect,startTransition} from 'react';
import {api} from './api.js';
import {prepareReferenceStreamPresentation} from '../shared/reference-stream-presentation.js';
import {isReferenceStreamPublication,abandonReferenceStreamPublication} from './reference-stream-presentation-receiver.js';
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
  const producerContext=useRef(null),publishedProducer=useRef(null);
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
  const tilePlan = useMemo(() => {
    if (!Number.isFinite(view.center)||!Number.isFinite(view.span)||view.span<=0||view.span>100000||sceneLevel!=="sequence")return null;
    // Preserve the original bounded spatial tile: tiny view changes inside a
    // resident tile must not retire its genuine publication and Canvas control.
    const size=Math.min(100000,2**Math.ceil(Math.log2(Math.max(512,view.span*2)))),step=view.span>size/2?1:size/2;
    const chr=chromosomes.find(c=>c.name===state.chrom);
    const start=Math.max(0,Math.floor((view.center-view.span/2)/step)*step),end=Math.min(chr?.size??5e9,start+size);
    if(end<=start)return null;
    return {start,end,key:`${state.genome}:${state.chrom}:${start}:${end}`};
  }, [view.center, view.span, sceneLevel, state.genome, state.chrom, chromosomes]);
  const sourceKey=JSON.stringify(referenceSource??{provider:'UCSC',assembly:state.genome,hubUrl:null,version:null});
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
    const demandProducer=ownedStream?publishedProducer.current:null,demandAttempt=demandProducer?.pending();
    const settleDemand=()=>demandAttempt&&publishedProducer.current===demandProducer&&demandProducer.settle(demandAttempt);
    const optional=()=>evidenceContextOwner==='source-intent'?null:[...owner.optional.entries.values()].map(entry=>entry.value).reverse().find(value=>value.sourceKey===sourceKey&&value.chrom===query.chrom&&value.start<=query.start&&value.end>=query.end);
    const region=coverage=>referenceViewportRegion(coverage,{genome:state.genome,chrom:state.chrom,context:optional(),optionalError,governed});
    let presentationGeneration=0,presentationController=null,currentIdle=null,typedReadyOwnsLoading=false;
    const publish=coverage=>{if(owns()){
      if(coverage.status==='ready')recordDiagnosticTrigger(globalThis.window,'reference-native-coverage-ready');
      visibleReady(coverage);typedReadyOwnsLoading=false;const serial=++presentationGeneration;presentationController?.abort();presentationController=null;
      let value=intent?scopeReferenceSequenceCoverage(coverage,intent.isCurrent):coverage;
      if(ownedStream&&governed&&evidenceContextOwner==='source-intent'&&coverage.status==='ready'){
        // This publication (or its current failure) settles loading. The
        // acquisition finally must not enqueue an urgent old-receipt render.
        typedReadyOwnsLoading=true;
        const ownController=new AbortController();presentationController=ownController;
        // The constructor captures physical source synchronously BEFORE either
        // its own metadata wait or the receiver-control/callback wait.
        const pending=prepareReferenceStreamPresentation(value,{signal:ownController.signal});
        value=null;coverage=null; // constructor owns the physical source before retained callbacks exist
        void(async()=>{let root,cell,producer,acceptedProducer;
          try{root=await pending;if(!owns()||serial!==presentationGeneration||ownController.signal.aborted)return;
            recordDiagnosticTrigger(globalThis.window,'reference-root-prepared');
            const idle=()=>{
              if(publishedProducer.current!==acceptedProducer)return;
              presentationGeneration++;presentationController?.abort();
              const old=lease;lease=null;old?.release();
            };
            producer=await prepareReferenceViewportRepublisher(root,{identity:producerIdentity,contextRef:producerContext,dispatch:setPresentationEpoch,storeRef:storeOwner,rebuildStore:setStoreEpoch,onIdle:idle,signal:ownController.signal});
            if(!owns()||serial!==presentationGeneration||ownController.signal.aborted)return;
            cell=await prepareStreamPresentation(root,{signal:ownController.signal});
            if(!isReferenceStreamPublication(cell,root))throw Error('Reference presentation was not accepted.');
            if(!owns()||serial!==presentationGeneration||ownController.signal.aborted){abandonReferenceStreamPublication(cell,root);return;}
            const previousProducer=publishedProducer.current;
            acceptedProducer=producer;currentIdle=idle;publishedProducer.current=producer;previousProducer?.retire();producer=null;
            const acceptedRoot=root,acceptedCell=cell;
            startTransition(()=>{if(owns()&&serial===presentationGeneration&&!ownController.signal.aborted){recordDiagnosticTrigger(globalThis.window,'reference-receipt-enqueue');publishStreamReceipt(acceptedCell);setLoadingTiles(false);}else abandonReferenceStreamPublication(acceptedCell,acceptedRoot);});
            root=null;
          }catch(error){if(root&&cell)abandonReferenceStreamPublication(cell,root);if(owns()&&serial===presentationGeneration&&!ownController.signal.aborted){setLoadingTiles(false);if(error?.name!=='AbortError')fail(error.message);}}
          finally{producer?.retire();root?.abandon();if(presentationController===ownController)settleDemand();}
        })();return;
      }
      if(ownedStream&&demandAttempt&&publishedProducer.current===demandProducer&&demandProducer.isCurrent())return;
      if(ownedStream)publishStreamReceipt(null);
      startTransition(()=>{if(owns())setStream(region(value));});
    }};
    let cached;
    try{cached=owner.store.coverage({...query,onTiming:timingObservers?.onTiming});}catch(error){settleDemand();fail(error.message);setLoadingTiles(false);return;}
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
    const retire=()=>{dead=true;presentationGeneration++;presentationController?.abort();if(timer!==null)clearTimeout(timer);controller.abort();const old=lease;lease=null;old?.release();currentIdle=null;};
    if(cached.status==='ready'){
      try{lease=owner.store.acquire({...query,...timingObservers,consumerId:'viewport',generation,purpose:'visible-sequence',signal:controller.signal});publish(lease.coverage());if(!typedReadyOwnsLoading)setLoadingTiles(false);startOptional();}catch(error){settleDemand();fail(error.message);setLoadingTiles(false);}
      return retire;
    }
    publish(cached);
    timer = setTimeout(async () => {
      if(dead)return;
      setLoadingTiles(true);
      try {
        let readyNotified=false;
        lease=owner.store.acquire({...query,...timingObservers,consumerId:'viewport',generation,purpose:'visible-sequence',signal:controller.signal,onUpdate:coverage=>{publish(coverage);if(coverage.status==='ready'&&owns())readyNotified=true;}});
        const result=await lease.ready;
        // The original store notifies before settling this exact acquisition.
        // Its ready callback already owns the publication; do not abort that
        // genuine pending constructor only to rebuild it in the ready microtask.
        if(owns()){if(result.status!=='ready'||!readyNotified)publish(lease.coverage());if(result.error)fail(result.error);if(result.status==='ready')startOptional();else settleDemand();}
      } catch (e) {
        if (!dead){typedReadyOwnsLoading=false;settleDemand();fail(e.message);}
      } finally {
        if (!dead&&!typedReadyOwnsLoading) setLoadingTiles(false);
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
    work?.id,scope,sourceKey,evidenceContextOwner,intent,prepareStreamPresentation,publishStreamReceipt,
    presentationEpoch,storeEpoch,
  ]);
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
