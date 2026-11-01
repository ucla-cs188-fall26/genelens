import {referenceViewportRegion} from '../shared/reference-viewport-region.js';
import {createReferenceViewportPublication} from './reference-viewport-publication.js';

// One committed viewport request. Cache/store lifetime and public read access
// stay outside; this acquisition owns its native lease and completion cleanup.
export function startReferenceViewportAcquisition({api,setTimeout,clearTimeout,storeOwner,committedScope,scope,governed,resources,work,historyIndex,state,tilePlan,viewportInsideLoaded,timing,sourceKey,intent,isCurrent,ownedStream,publishedProducer,evidenceContextOwner,visibleReady,setStream,setLoadingTiles,publishStreamReceipt,prepareStreamPresentation,fail,producerIdentity,producerContext,setPresentationEpoch,setStoreEpoch,residentPlan,retainedViewport,retainedOwner,viewportSourceOwner}){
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
      const retained=retainedViewport?.current;if(retained?.owner===viewportSourceOwner){retainedViewport.current=null;retained.release();}
      setStream(null);
      setLoadingTiles(false);
      return;
    }
    const timingObservers=timing?.isCurrent()?timing.reference:null;
    let dead=false,lease=null,timer=null,optionalError=null,leaseCommitted=false;const controller=new AbortController(),generation=timingObservers?.generation??{};
    const query={source:JSON.parse(sourceKey),chrom:state.chrom,start:tilePlan.start,end:tilePlan.end};
    const owns=()=>!dead&&storeOwner.current===owner&&committedScope.current===scope&&(!isCurrent||isCurrent())&&(!intent||intent.isCurrent());
    const planningHint={timingGeneration:timingObservers?.generation,scope,owner,workId:work.id,historyIndex,sourceKey,genome:state.genome,chrom:state.chrom,intent,signal:controller.signal,plan:tilePlan};
    const forgetPlan=()=>{if(residentPlan?.current===planningHint)residentPlan.current=null;};
    const demandProducer=ownedStream?publishedProducer.current:null,demandAttempt=demandProducer?.pending();
    const settleDemand=()=>demandAttempt&&publishedProducer.current===demandProducer&&demandProducer.settle(demandAttempt);
    const optional=()=>evidenceContextOwner==='source-intent'?null:[...owner.optional.entries.values()].map(entry=>entry.value).reverse().find(value=>value.sourceKey===sourceKey&&value.chrom===query.chrom&&value.start<=query.start&&value.end>=query.end);
    const region=coverage=>referenceViewportRegion(coverage,{genome:state.genome,chrom:state.chrom,context:optional(),optionalError,governed});
    const publicationCommitted=()=>{if(dead||!lease)return;leaseCommitted=true;const old=retainedViewport?.current;if(old?.owner===viewportSourceOwner){retainedViewport.current=null;old.release();}};
    const publication=createReferenceViewportPublication({publicationCommitted,ownedStream,governed,evidenceContextOwner,owns,visibleReady,intent,region,setStream,prepareStreamPresentation,publishStreamReceipt,setLoadingTiles,fail,producerIdentity,producerContext,setPresentationEpoch,storeOwner,setStoreEpoch,publishedProducer,releaseViewportLease:()=>{forgetPlan();const old=lease;lease=null;old?.release();},settleDemand,demandAttempt,demandProducer});
    const publish=coverage=>{
      if(coverage.status==='ready'&&lease&&owns()&&!controller.signal.aborted){if(residentPlan)residentPlan.current=planningHint;}
      else forgetPlan();
      publication.publish(coverage);
    };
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
    const retire=()=>{dead=true;forgetPlan();publication.retire();if(timer!==null)clearTimeout(timer);const old=lease;lease=null;
      if(ownedStream&&leaseCommitted&&old&&retainedViewport&&retainedOwner.current===viewportSourceOwner){const previous=retainedViewport.current;retainedViewport.current={owner:viewportSourceOwner,release(){controller.abort();old.release();}};previous?.release();}
      else{controller.abort();old?.release();}
    };
    if(cached.status==='ready'){
      try{lease=owner.store.acquire({...query,...timingObservers,consumerId:'viewport',generation,purpose:'visible-sequence',signal:controller.signal});publish(lease.coverage());if(!publication.ownsLoading())setLoadingTiles(false);startOptional();}catch(error){settleDemand();fail(error.message);setLoadingTiles(false);}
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
        if (!dead){publication.acquisitionFailed();settleDemand();fail(e.message);}
      } finally {
        if (!dead&&!publication.ownsLoading()) setLoadingTiles(false);
      }
    }, 80);
    return retire;
}
