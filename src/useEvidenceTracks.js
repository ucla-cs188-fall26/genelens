import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { enabledTrackIntents } from '../shared/browsing.js';

// One intent list survives all viewport/layout changes. Cache data, never intent.
export function useEvidenceTracks(state, location, view, enabled = true) {
  const cache = useRef(new Map());
  const [result, setResult] = useState({ key: '', tracks: [] });
  const [retry, setRetry] = useState(0);
  const lastRetry = useRef(0);
  const intentsKey = JSON.stringify(enabledTrackIntents(state, location.genome));
  const intents = useMemo(() => JSON.parse(intentsKey), [intentsKey]);
  const width = Math.min(1000000, Math.max(1000, 2 ** Math.ceil(Math.log2(Math.max(1, view.span * 2)))));
  const start = Math.max(0, Math.floor((view.center - width / 2) / (width / 4)) * (width / 4));
  const end = start + width;
  const key = `${location.genome}:${location.chrom}:${start}:${end}:${intentsKey}`;
  useEffect(() => {
    if (!enabled || location.genome === 'custom') return;
    const forceRetry = retry !== lastRetry.current;
    lastRetry.current = retry;
    let dead = false;
    const tracks = intents.map(intent => ({ ...intent, features: [], status: 'loading' }));
    setResult({ key, tracks });
    const timer = setTimeout(() => {
      Promise.all(intents.map(async (intent, index) => {
        const sourceKey = `${location.genome}:${location.chrom}:${start}:${end}:${intent.id}`;
        try {
          if (intent.assembly && intent.assembly !== location.genome) {
            tracks[index] = { ...intent, features: [], status: 'unavailable', error: `This source is bound to ${intent.assembly}, not ${location.genome}. Its enabled intent is retained; no coordinate conversion is assumed.` };
            if (!dead) setResult({ key, tracks: [...tracks] });
            return;
          }
          if (intent.source && intent.source !== 'UCSC') {
            const saved = state.tracks.find(track => track.id === intent.id);
            tracks[index] = { ...intent, ...saved, features: (saved?.features || []).filter(feature => (!feature.anchor?.contig || feature.anchor.contig === location.chrom) && feature.end > start && feature.start < end) };
            if (!dead) setResult({ key, tracks: [...tracks] });
            return;
          }
          let data = cache.current.get(sourceKey);
          if (!data || forceRetry) {
            data = await api('/track?' + new URLSearchParams({ genome: location.genome, chrom: location.chrom, start, end, id: intent.id, kind: intent.kind || 'custom' }));
            if(!data||!Array.isArray(data.features))throw new Error('Source returned an invalid evidence record list; coverage is unavailable.');
            if (cache.current.size >= 48) cache.current.delete(cache.current.keys().next().value);
            cache.current.set(sourceKey, data);
          }
          tracks[index] = { ...data, ...intent, features: data.features, status: data.status, completeness: data.completeness, fetchedAt: data.fetchedAt, displayedAt: new Date().toISOString(), viewportCoverage: { start, end, partial: view.span > 1000000 } };
          if (view.span > 1000000) tracks[index] = { ...tracks[index], status: 'partial', completeness: { ...data.completeness, complete: false, limitation: 'Only the central 1 Mb is retrieved at this scale; zoom in for complete viewport coverage.' } };
        } catch (error) {
          tracks[index] = { ...intent, ...(cache.current.get(sourceKey) || {}), status: 'failed', error: error.message };
        }
        if (!dead) setResult({ key, tracks: [...tracks] });
      }));
    }, 100);
    return () => { dead = true; clearTimeout(timer); };
  }, [key, enabled, retry]);
  return { tracks: !enabled || location.genome === 'custom' ? state.tracks : result.key === key ? result.tracks : intents.map(intent => ({ ...intent, features: [], status: 'waiting' })), retry: () => setRetry(value => value + 1), hasIntent: enabled && intents.length > 0 };
}
