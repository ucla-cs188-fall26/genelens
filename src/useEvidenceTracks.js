import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import {isImportedTrack,sourceScopedImportedTracks} from '../shared/import-source-context.js';
import { enabledTrackIntents } from '../shared/browsing.js';
import { evidenceTiles, mergeEvidenceTiles } from '../shared/evidence-viewport.js';
import { EvidenceCache } from '../shared/evidence-cache.js';
import {evidenceProviderId} from '../shared/evidence-source-identity.js';
import {useMountedResourceDiagnostics} from './use-resource-snapshot.js';

// One intent list survives all viewport/layout changes. Cache data, never intent.
export function useEvidenceTracks(state, location, view, enabled = true, owner = null, readAutomaticScene = null) {
  const cache = useRef(null);
  if (!cache.current) cache.current = new EvidenceCache();
  useMountedResourceDiagnostics(owner,location,view,enabled,cache,readAutomaticScene);
  const [result, setResult] = useState({ key: '', tracks: [] });
  const [retry, setRetry] = useState(0);
  const lastRetry = useRef(0);
  const retrySource = useRef(null);
  const intentsKey = JSON.stringify(enabledTrackIntents(state, location.genome));
  const intents = useMemo(() => JSON.parse(intentsKey), [intentsKey]);
  const start=Math.max(0,Math.floor(view.center-view.span/2)),end=Math.min(location.size||5e9,Math.ceil(view.center+view.span/2));
  const tiles = evidenceTiles(view.center, view.span, location.size).sort((a,b)=>Number(!(a.end>start&&a.start<end))-Number(!(b.end>start&&b.start<end))||Math.abs((a.start+a.end)/2-view.center)-Math.abs((b.start+b.end)/2-view.center));
  const key = `${location.genome}:${location.chrom}:${start}:${end}:${intentsKey}`;
  useEffect(() => {
    if (!enabled || location.genome === 'custom') return;
    const forceRetry = retry !== lastRetry.current;
    lastRetry.current = retry;
    let dead = false;
    const tracks = intents.map(intent => ({ ...intent, features: [], status: forceRetry ? 'retrying' : 'loading' }));
    setResult({ key, tracks });
    const timer = setTimeout(() => {
      Promise.all(intents.map(async (intent, index) => {
        const retryThisSource=forceRetry&&(!retrySource.current||retrySource.current===intent.id);
        const sourceIdentity=JSON.stringify({assembly:location.genome,chrom:location.chrom,id:intent.id,source:intent.source,sourceTrack:intent.sourceTrack,hubUrl:intent.hubUrl,version:intent.sourceVersion,schema:intent.schemaVersion,type:intent.type,adapter:intent.compatibility?.adapter});
        const sourceKey = `${sourceIdentity}:${start}:${end}`;
        try {
          if (intent.assembly && intent.assembly !== location.genome) {
            tracks[index] = { ...intent, features: [], status: 'unavailable', error: `This source is bound to ${intent.assembly}, not ${location.genome}. Its enabled intent is retained; no coordinate conversion is assumed.` };
            if (!dead) setResult({ key, tracks: [...tracks] });
            return;
          }
          if (intent.source && intent.source !== 'UCSC') {
            const saved = state.tracks.find(track => track.id === intent.id);
            tracks[index] = isImportedTrack(saved)?sourceScopedImportedTracks([{...intent,...saved}],location)[0]:{ ...intent, ...saved, features: (saved?.features || []).filter(feature => (!feature.anchor?.contig || feature.anchor.contig === location.chrom) && feature.end > start && feature.start < end) };
            if (!dead) setResult({ key, tracks: [...tracks] });
            return;
          }
          const pages = tiles.map(tile => cache.current.get(`${sourceIdentity}:${tile.start}:${tile.end}`));
          const publish = () => { tracks[index] = mergeEvidenceTiles(intent, tiles, pages, { start, end }); if (!dead) setResult({ key, tracks: [...tracks] }); };
          publish();
          // Sequential tiles per source, service-wide pacing across all callers.
          // Publish each completed tile; one failure does not discard its neighbors.
          for (let tileIndex=0;tileIndex<tiles.length&&!dead;tileIndex++) {
            const tile=tiles[tileIndex], tileKey=`${sourceIdentity}:${tile.start}:${tile.end}`;
            if(pages[tileIndex] && !retryThisSource && !['partial','failed'].includes(pages[tileIndex].status))continue;
            pages[tileIndex]={...pages[tileIndex],features:pages[tileIndex]?.features||[],status:retryThisSource?'retrying':'loading'};publish();
            try {
              const data=await api('/track?' + new URLSearchParams({genome:location.genome,chrom:location.chrom,...tile,id:evidenceProviderId(intent),kind:intent.kind||'custom',...(intent.hubUrl?{hubUrl:intent.hubUrl}:{})}));
              if(!data||!Array.isArray(data.features))throw new Error('Source returned an invalid evidence record list; coverage is unavailable.');
              cache.current.set(tileKey,data);pages[tileIndex]=data;
            } catch(error){pages[tileIndex]={...pages[tileIndex],features:pages[tileIndex]?.features||[],status:'failed',error:error.message};}
            publish();
          }
        } catch (error) {
          tracks[index] = { ...intent, ...(cache.current.get(sourceKey) || {}), status: 'failed', error: error.message };
        }
        if (!dead) setResult({ key, tracks: [...tracks] });
      }));
    }, 100);
    return () => { dead = true; clearTimeout(timer); };
  }, [key, enabled, retry]);
  return { tracks: !enabled || location.genome === 'custom' ? state.tracks : result.key === key ? result.tracks : intents.map(intent => ({ ...intent, features: [], status: 'waiting' })), retry: id => {retrySource.current=typeof id==='string'?id:null;setRetry(value => value + 1);}, hasIntent: enabled && intents.length > 0 };
}
