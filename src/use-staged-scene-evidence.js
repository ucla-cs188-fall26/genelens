import { useInsertionEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createStagedSceneEvidenceReader, readSceneProjectionGate } from './staged-scene-evidence.js';
import { trackProjectionScheduler } from './staged-track-projection.js';
const empty = Object.freeze([]);
const unavailable=()=>false;
const unavailableGate=Object.freeze({isCurrent:unavailable,subscribe:()=>()=>{}});
function scopeGate(read){
 const state={active:true,read,listeners:new Set()};
 return {gate:Object.freeze({isCurrent:()=>state.active&&state.read?.()===true,subscribe(listener){if(state.active)state.listeners.add(listener);return()=>state.listeners.delete(listener);}}),retire(){state.active=false;state.read=null;for(const listener of [...state.listeners])try{Promise.resolve(listener()).catch(()=>{});}catch{}state.listeners.clear();}};
}
export function useStagedSceneEvidence({
  owner,
  tracks = empty,
  overlays,
  min,
  max,
  limit,
  displayedGuides,
  selected,
  excludeGenes = false,
  fullOverflow = false,
  maximaById = false,
  scheduler = trackProjectionScheduler
}) {
  const token = useMemo(() => Object.freeze({}), [owner, min, max, limit, scheduler]),
    committed = useRef(null),
    runtime = useRef(null),
    [, changed] = useState(0);
  const input = useMemo(() => ({
    owner: token,
    isCurrent: () => committed.current === token,
    tracks,
    overlays,
    min,
    max,
    limit,
    displayedGuides,
    selected,
    excludeGenes,
    fullOverflow,
    maximaById
  }), [token, tracks, overlays, min, max, limit, displayedGuides, selected, excludeGenes, fullOverflow, maximaById]);
  useInsertionEffect(() => {
    committed.current = token;
    return () => {
      if (committed.current === token) committed.current = null;
    };
  }, [token]);
  useLayoutEffect(() => {
    const captured = {
      token,
      reader: null,
      viewport: null
    };
    captured.viewport=scopeGate(()=>runtime.current===captured&&committed.current===token);
    captured.reader = createStagedSceneEvidenceReader({
      scheduler,
      onChange: () => {
        if (runtime.current === captured && committed.current === token) changed(value => value + 1);
      }
    });
    runtime.current = captured;
    captured.reader.commit(input);
    changed(value => value + 1);
    return () => {
      captured.viewport.retire();
      if (runtime.current === captured) runtime.current = null;
      captured.reader.dispose();
    };
  }, [token]);
  useLayoutEffect(() => {
    if (runtime.current?.token === token) runtime.current.reader.commit(input);
  }, [input]);
  const captured = runtime.current?.token === token ? runtime.current : null;
  const initial = () => ({
    status: 'pending',
    tracks: empty,
    layers: tracks.filter(track => (!excludeGenes || track.kind !== 'genes') && overlays?.[track.kind] !== false && overlays?.[track.id] !== false).map(track => ({
      track,
      status: 'pending'
    }))
  });
  const value = captured ? captured.reader.read(input) : initial();
  return {
    ...value,
    gateFor: readSceneProjectionGate,
    viewportGate:captured?.viewport.gate||unavailableGate,
    isCurrent:captured?.viewport.gate.isCurrent||unavailable
  };
}
