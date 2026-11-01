import {acquisitionLayerPlan} from '../shared/navigation-layer-producers.js';
import {useNavigationLayerProducer} from './use-navigation-layer-producer.js';
import { useEffect, useMemo, useRef, useState, useInsertionEffect, useCallback } from 'react';
import {resolveEvidenceSourceIntents} from '../shared/evidence-source-intents.js';
import {isImportedTrack,sourceScopedImportedTracks} from '../shared/import-source-context.js';
import { enabledTrackIntents } from '../shared/browsing.js';
import { evidenceTiles, mergeEvidenceTiles } from '../shared/evidence-viewport.js';
import { EvidenceCache } from '../shared/evidence-cache.js';
import {evidenceSourceIdentity} from '../shared/evidence-source-identity.js';
import {useMountedResourceDiagnostics} from './use-resource-snapshot.js';
import {cancelledEvidence,initialRetrievalTracks,evidenceRetrievalIdentity} from '../shared/evidence-retrieval-state.js';
import {useCompactVcfTracks} from './use-compact-vcf-tracks.js';
import {retryEvidenceTransport} from '../shared/evidence-transport-retry.js';
import {createEvidenceSharedReader} from './evidence-shared-reader.js';
import {useOwnedEvidenceTracks,remoteEvidenceIntent} from './use-owned-evidence-tracks.js';

// One intent list survives all viewport/layout changes. Cache data, never intent.
export function useEvidenceTracks(state, location, view, enabled = true, owner = null, readAutomaticScene = null, acquisition = null) {
  const scope=useMemo(()=>({actorId:acquisition?.actorId,sessionToken:acquisition?.sessionToken,isCurrent:acquisition?.isCurrent}),[acquisition?.actorId,acquisition?.sessionToken,acquisition?.isCurrent]),committedScope=useRef(null);
  useInsertionEffect(()=>{committedScope.current=scope;return()=>{if(committedScope.current===scope)committedScope.current=null;};},[scope]);
  const ownsScope=()=>committedScope.current===scope&&(!scope.isCurrent||scope.isCurrent())&&(!acquisition?.intent||acquisition.intent.isCurrent());
  const acquisitionValid=!acquisition||typeof scope.actorId==='string'&&scope.actorId.length>0&&scope.sessionToken&&typeof scope.sessionToken==='object';
  const resolution=acquisition?resolveEvidenceSourceIntents({state,assembly:location.genome,catalog:acquisition.catalog,geneSource:acquisition.geneSource}):null;
  const cache = useRef(null);
  const cacheOwner=useRef(owner);
  const cacheScope=useRef(scope);
  if (!cache.current) cache.current = new EvidenceCache();
  const [result, setResult] = useState({ key: '', tracks: [] });
  const [retry, setRetry] = useState(0);
  const lastRetry = useRef(0);
  const retrySource = useRef(null);
  const published=useRef(null),active=useRef(null),stopped=useRef(new Set()),activePages=useRef(null);
  const intentsKey = JSON.stringify(resolution?.intents??enabledTrackIntents(state, location.genome));
  const intents = useMemo(() => JSON.parse(intentsKey), [intentsKey]);
  const start=Math.max(0,Math.floor(view.center-view.span/2)),end=Math.min(location.size||5e9,Math.ceil(view.center+view.span/2));
  const canonicalCompactSources=useMemo(()=>{
    const grouped=new Map();for(const track of state.tracks||[])if(track.vcfDataset)grouped.set(track.id,grouped.has(track.id)?null:track);
    return grouped;
  },[state.tracks]);
  const compactSources=useMemo(()=>{
    const accepted=new Map();
    for(const intent of intents){const track=canonicalCompactSources.get(intent.id);if(track&&evidenceRetrievalIdentity(track,location.genome,owner)===evidenceRetrievalIdentity(intent,location.genome,owner)&&(!intent.vcfDatasetIdentity||intent.vcfDatasetIdentity===track.vcfDatasetIdentity))accepted.set(track.id,track);}
    return accepted;
  },[canonicalCompactSources,intentsKey,location.genome,owner]);
  // Remote routing reads membership only. Immutable DNA/metadata replacements
  // must not restart remote work when compact ownership itself is unchanged.
  const compactOwnershipKey=JSON.stringify([...compactSources.keys()].sort());
  const localRoutingSources=!enabled||location.genome==='custom'?canonicalCompactSources:compactSources;
  const localInputs=useMemo(()=>!enabled||location.genome==='custom'?state.tracks||[]:(state.tracks||[]).filter(track=>!track.vcfDataset||compactSources.get(track.id)===track),[state.tracks,enabled,location.genome,compactSources]);
  const localCompact=useCompactVcfTracks(localInputs,{genome:location.genome,chrom:location.chrom,start,end},owner,state.overlays||{});
  const tiles = evidenceTiles(view.center, view.span, location.size).sort((a,b)=>Number(!(a.end>start&&a.start<end))-Number(!(b.end>start&&b.start<end))||Math.abs((a.start+a.end)/2-view.center)-Math.abs((b.start+b.end)/2-view.center));
  const sourceKeys=new Map(intents.map(intent=>[intent.id,acquisition?JSON.stringify([evidenceRetrievalIdentity(intent,location.genome,owner),evidenceSourceIdentity(intent)]):evidenceRetrievalIdentity(intent,location.genome,owner)]));
  const sourceEnd=Number.isSafeInteger(location.size)&&location.size>=0?location.size:null;
  const key = JSON.stringify([owner,location.genome,location.chrom,start,end,sourceEnd]);
  const budgeted=acquisition?.resources!==undefined;
  const owned=useOwnedEvidenceTracks({active:budgeted,enabled:enabled&&acquisitionValid&&location.genome!=='custom',owner,scope,acquisition,intents:intents.filter(intent=>!compactSources.has(intent.id)),intentsKey,sourceKeys,key,location,tiles,start,end});
  useMountedResourceDiagnostics(owner,location,view,enabled,owned.cache?{current:owned.cache}:cache,readAutomaticScene);
  const cachedViewportTrack=intent=>{
    const identity=sourceKeys.get(intent.id);
    if(stopped.current.has(identity))return cancelledEvidence({...intent,features:[]});
    if(cacheOwner.current!==owner||cacheScope.current!==scope||intent.assembly&&intent.assembly!==location.genome)return {...intent,features:[],status:'waiting'};
    const sourceIdentity=JSON.stringify([identity,location.chrom]);
    const pages=tiles.map(tile=>{const pageKey=`${sourceIdentity}:${tile.start}:${tile.end}`;return activePages.current?.pages.get(pageKey)||cache.current.peek(pageKey);});
    return pages.some(Boolean)?mergeEvidenceTiles(intent,tiles,pages,{start,end,sourceEnd:location.size}):{...intent,features:[],status:'waiting'};
  };
  useEffect(() => {
    if (!enabled || !acquisitionValid || !ownsScope() || location.genome === 'custom') return;
    if(cacheOwner.current!==owner||cacheScope.current!==scope){cache.current=new EvidenceCache();cacheOwner.current=owner;cacheScope.current=scope;published.current=null;activePages.current=null;stopped.current=new Set();}
    const requestCache=cache.current;
    const forceRetry = retry !== lastRetry.current;
    lastRetry.current = retry;
    let dead = false;
    // Real App supplies verified actor/session authority. Legacy standalone
    // callers receive only this effect-local isolated lifetime, never a shared
    // account cache or an inferred workspace-owner identity.
    const sharedReaders=createEvidenceSharedReader({actorId:scope.actorId||'isolated-unverified-view',sessionToken:scope.sessionToken||scope,isCurrent:()=>!dead&&ownsScope()});
    const sourceControllers=new Map(intents.map(intent=>[intent.id,new AbortController()]));
    const allowed=new Set(sourceKeys.values());stopped.current=new Set([...stopped.current].filter(identity=>allowed.has(identity)));
    const cancelled=new Set(intents.filter(intent=>stopped.current.has(sourceKeys.get(intent.id))).map(intent=>intent.id)),target=retrySource.current;
    // Exact raw pages, bounded to this owner/source/viewport session, survive
    // retry even when too large for the dormant cache. Never synthesize a page
    // from viewport-clipped merged rows or its first source version.
    const pageKeys=new Set(intents.flatMap(intent=>tiles.map(tile=>`${JSON.stringify([sourceKeys.get(intent.id),location.chrom])}:${tile.start}:${tile.end}`)));
    const pageSnapshot={key,pages:new Map(activePages.current?[...activePages.current.pages].filter(([pageKey])=>pageKeys.has(pageKey)):[])};activePages.current=pageSnapshot;
    const tracks = initialRetrievalTracks(intents,published.current,{key,retry:forceRetry,source:target,cancelled,identities:sourceKeys}).map((track,index)=>
      track.features.length||cancelled.has(track.id)||budgeted&&remoteEvidenceIntent(intents[index])?track:cachedViewportTrack(intents[index]));
    const publishAll=()=>{if(dead||!ownsScope())return;const next={key,intentsKey,scope,identities:sourceKeys,tracks:[...tracks]};published.current=next;setResult(next);};
    const session={key,cancel(id){for(let index=0;index<intents.length;index++)if(!id||intents[index].id===id){cancelled.add(intents[index].id);sourceControllers.get(intents[index].id)?.abort();tracks[index]=cancelledEvidence(tracks[index]);}publishAll();}};
    active.current=session;publishAll();
    const timer = budgeted&&intents.every(intent=>remoteEvidenceIntent(intent)&&!compactSources.has(intent.id))?null:setTimeout(() => {
      Promise.all(intents.map(async (intent, index) => {
        if(dead||!ownsScope()||cancelled.has(intent.id))return;
        const retryThisSource=forceRetry&&(!target||target===intent.id);
        const sourceIdentity=JSON.stringify([sourceKeys.get(intent.id),location.chrom]);
        const sourceKey = `${sourceIdentity}:${start}:${end}`;
        try {
          if (intent.assembly && intent.assembly !== location.genome) {
            tracks[index] = { ...intent, features: [], status: 'unavailable', error: `This source is bound to ${intent.assembly}, not ${location.genome}. Its enabled intent is retained; no coordinate conversion is assumed.` };
            publishAll();
            return;
          }
          // The local compact hook owns this source's lifecycle and targeted
          // recovery. Intent DTOs omit datasets and must not start a second job.
          if(compactSources.has(intent.id))return;
          if (intent.source && intent.source !== 'UCSC') {
            const saved = state.tracks.find(track => track.id === intent.id);
            tracks[index] = isImportedTrack(saved)?sourceScopedImportedTracks([{...intent,...saved}],location)[0]:{ ...intent, ...saved, features: (saved?.features || []).filter(feature => (!feature.anchor?.contig || feature.anchor.contig === location.chrom) && feature.end > start && feature.start < end) };
            publishAll();
            return;
          }
          if(budgeted)return; // The owned lane admits and funds remote work.
          const pages = tiles.map(tile => {const tileKey=`${sourceIdentity}:${tile.start}:${tile.end}`,page=pageSnapshot.pages.get(tileKey)||requestCache.get(tileKey);if(page)pageSnapshot.pages.set(tileKey,page);return page;});
          const publish = () => { if(dead||cancelled.has(intent.id))return;tracks[index] = mergeEvidenceTiles(intent, tiles, pages, { start, end,sourceEnd:location.size });publishAll(); };
          // On retry the current displayed snapshot can exceed cache capacity.
          // Keep it until the first response instead of briefly replacing it
          // with incomplete cached pages.
          if(!retryThisSource||!tracks[index].features.length)publish();
          // Sequential tiles per source, service-wide pacing across all callers.
          // Publish each completed tile; one failure does not discard its neighbors.
          for (let tileIndex=0;tileIndex<tiles.length&&!dead&&!cancelled.has(intent.id);tileIndex++) {
            const tile=tiles[tileIndex], tileKey=`${sourceIdentity}:${tile.start}:${tile.end}`;
            if(pages[tileIndex] && !retryThisSource && !['partial','failed'].includes(pages[tileIndex].status))continue;
            pages[tileIndex]={...pages[tileIndex],features:pages[tileIndex]?.features||[],status:retryThisSource?'retrying':'loading'};
            if(!retryThisSource||!tracks[index].features.length)publish();
            try {
              const signal=sourceControllers.get(intent.id).signal;
              const data=await retryEvidenceTransport(()=>sharedReaders.acquire({intent,assembly:location.genome,chrom:location.chrom,tile,signal,isCurrent:()=>!dead&&ownsScope()&&!cancelled.has(intent.id),onRoot:page=>{if(dead||!ownsScope()||cancelled.has(intent.id)||signal.aborted)return;pages[tileIndex]=page;pageSnapshot.pages.set(tileKey,page);publish();}}).ready,{signal,onRetry:({attempt,maxAttempts,delay})=>{
                if(dead||cancelled.has(intent.id))return;
                pages[tileIndex]={...pages[tileIndex],status:'retrying'};
                tracks[index]={...tracks[index],status:'retrying',retrievalMessage:`Retrying evidence transport (${attempt}/${maxAttempts}) in ${delay} ms; loaded observations retained.`};publishAll();
              }});
              // Some transports can still resolve after abort. Never admit an
              // obsolete page into either the active pages or dormant cache.
              if(dead||!ownsScope()||cancelled.has(intent.id)||signal.aborted)return;
              if(!data||!Array.isArray(data.features))throw new Error('Source returned an invalid evidence record list; coverage is unavailable.');
              if(acquisition&&intent.sourceVersion&&intent.sourceVersion!=='not supplied'&&(data.sourceVersion!==intent.sourceVersion||data.versionStatus==='conflicting'||data.sourceVersions?.some(version=>version!==intent.sourceVersion)))throw Error('Evidence context source version differs from the requested source; no coherent context was admitted.');
              requestCache.set(tileKey,data);pages[tileIndex]=data;pageSnapshot.pages.set(tileKey,data);
            } catch(error){if(dead||cancelled.has(intent.id))return;pages[tileIndex]={...pages[tileIndex],features:pages[tileIndex]?.features||[],status:'failed',error:error.message};}
            publish();
          }
        } catch (error) {
          if(!dead&&!cancelled.has(intent.id))tracks[index] = { ...tracks[index], ...intent, ...(requestCache.get(sourceKey) || {}), status: 'failed', error: error.message };
        }
        publishAll();
      }));
    }, 100);
    return () => { dead = true;sharedReaders.dispose();for(const controller of sourceControllers.values())controller.abort();clearTimeout(timer);if(active.current===session)active.current=null; };
  }, [key,intentsKey, enabled, retry,compactOwnershipKey,scope,acquisitionValid,acquisition?.intent,budgeted]);
  // Zoom often stays within already fetched tiles. Project those exact pages
  // immediately instead of blanking the overlays until the retrieval effect runs.
  // Keys bind owner/source/chromosome; missing coverage retains loading semantics.
  const waitingTracks=result.key===key&&result.intentsKey===intentsKey&&result.scope===scope?null:intents.map(intent=>budgeted&&remoteEvidenceIntent(intent)?{...intent,features:[],status:'waiting'}:cachedViewportTrack(intent));
  const legacyRendered=waitingTracks||result.tracks;
  const rendered=useMemo(()=>!enabled||location.genome==='custom'?state.tracks:budgeted?intents.map(intent=>owned.tracks.find(track=>track.id===intent.id)||legacyRendered.find(track=>track.id===intent.id)||{...intent,features:[],status:'waiting'}):legacyRendered,[enabled,location.genome,state.tracks,budgeted,intents,owned.tracks,legacyRendered]);
  // Preserve unchanged immutable evidence through caret/status renders. Keep
  // fresh waiting/retrieval arrays and compact completions as real invalidations;
  // this memo owns only the final materialization, never retrieval or permission.
  const materializedTracks=useMemo(()=>rendered.map(track=>{
    const canonical=localRoutingSources.get(track.id);
    const compatible=canonical&&evidenceRetrievalIdentity(track,location.genome,owner)===evidenceRetrievalIdentity(canonical,location.genome,owner);
    return (track.vcfDataset||compatible)?localCompact.tracks.find(item=>item.id===track.id&&item.vcfDataset===canonical?.vcfDataset)||track:track;
  }),[rendered,localCompact.tracks,key,enabled,compactSources,canonicalCompactSources]);
  // Resolution is rebuilt to recheck authority on every render, but equal ID
  // membership must not manufacture a new scientific snapshot on hover/focus.
  const enabledIdsKey=resolution?JSON.stringify(resolution.enabledIds):null,contextIdsKey=resolution?JSON.stringify(resolution.contextIds):null;
  const resolvedTracks=useMemo(()=>resolution?materializedTracks.filter(track=>resolution.enabledIds.includes(track.id)):materializedTracks,[materializedTracks,enabledIdsKey]);
  const resolvedContextTracks=useMemo(()=>resolution?materializedTracks.filter(track=>resolution.contextIds.includes(track.id)):[],[materializedTracks,contextIdsKey]);
  const navigationOwner=useMemo(()=>({}),[scope,key,intentsKey,materializedTracks,resolution?.status,state.tracks]);
  const navigationPlanOwner=useMemo(()=>({}),[scope,key,intentsKey,state.tracks]);
  const navigationPlan=useMemo(()=>acquisitionLayerPlan({known:acquisitionValid&&(location.genome==='custom'||!acquisition||resolution?.status==='resolved'),intents,tracks:materializedTracks,start,end,residentSources:new Map((state.tracks||[]).map(track=>[track.id,track]))}),[acquisitionValid,location.genome,!!acquisition,resolution?.status,intents,materializedTracks,start,end,state.tracks]);
  const navigationLayers=useNavigationLayerProducer({owner:navigationOwner,planOwner:navigationPlanOwner,isCurrent:ownsScope,read:()=>navigationPlan});
  const retryOwner=useMemo(()=>({}),[scope,key,intentsKey,owner,enabled,location.genome,compactOwnershipKey,state.tracks]),committedRetry=useRef(null);
  useInsertionEffect(()=>{const entry={owner:retryOwner,run:id => {if(!ownsScope())return;const target=typeof id==='string'?id:null;for(const intent of intents)if(!target||target===intent.id)stopped.current.delete(sourceKeys.get(intent.id));if(!target||localRoutingSources.get(target))localCompact.retry(target);if(target&&localRoutingSources.get(target))return;if(budgeted)owned.retry(target);retrySource.current=target;setRetry(value => value + 1);}};committedRetry.current=entry;return()=>{if(committedRetry.current===entry)committedRetry.current=null;};});
  const retryEvidence=useCallback(id=>{const entry=committedRetry.current;if(entry?.owner===retryOwner)entry.run(id);},[retryOwner]);
  const sourceTracks=useMemo(()=>resolution?owned.sourceTracks.filter(track=>resolution.enabledIds.includes(track.id)):owned.sourceTracks,[owned.sourceTracks,enabledIdsKey]);
  const contextSourceTracks=useMemo(()=>resolution?owned.sourceTracks.filter(track=>resolution.contextIds.includes(track.id)):[],[owned.sourceTracks,contextIdsKey]);
  return { navigationLayers,tracks:resolvedTracks,sourceTracks,contextSourceTracks,
    contextTracks:resolvedContextTracks,contextResolution:resolution?.status??'legacy',contextReason:resolution?.reason??null,
    cancel:enabled&&location.genome!=='custom'?id=>{if(!ownsScope()||active.current?.key!==key)return;const target=typeof id==='string'?id:null;if(budgeted)owned.cancel(target);localCompact.cancel(target);for(const intent of intents)if(!target||target===intent.id)stopped.current.add(sourceKeys.get(intent.id));active.current.cancel(target);}:undefined,
    retry: retryEvidence, hasIntent: enabled && (resolution?resolution.enabledIds.length:intents.length) > 0 };
}
