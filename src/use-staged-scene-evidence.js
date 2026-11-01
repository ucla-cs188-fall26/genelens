import {useThree} from '@react-three/fiber';
import {signalObservationOwner,signalObservationVisualGate} from './scene-signal-observation-manager.js';
import {combinedPresentationGate} from '../shared/combined-presentation-gate.js';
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
  owner, prepareSignalObservation, enabled=true,presentationKey,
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
  const sceneRoot=useThree(state=>state.get);
  const token = useMemo(() => Object.freeze({}), [owner, limit, scheduler,prepareSignalObservation,sceneRoot,enabled]),
    committed = useRef(null),viewportCommitted=useRef(null),
    runtime = useRef(null),
    [, changed] = useState(0);
  const viewportToken=useMemo(()=>({}),[token,min,max,presentationKey]),viewport=useMemo(()=>scopeGate(()=>committed.current===token&&viewportCommitted.current===viewportToken),[token,viewportToken]);
  useInsertionEffect(()=>{viewportCommitted.current=viewportToken;return()=>{if(viewportCommitted.current===viewportToken)viewportCommitted.current=null;};},[viewportToken]);
  useLayoutEffect(()=>()=>viewport.retire(),[viewport]);
  const gateFor=useMemo(()=>{const gates=new WeakMap();return track=>{const source=readSceneProjectionGate(track);if(!source)return null;let gate=gates.get(track);if(!gate){gate=combinedPresentationGate(source,viewport.gate);gates.set(track,gate);}return gate;};},[viewport]);
  const input = useMemo(() => ({
    owner: token,
    isCurrent: () => enabled&&committed.current === token,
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
    committed.current = enabled?token:null;
    return () => {
      if (committed.current === token) committed.current = null;
    };
  }, [token]);
  useLayoutEffect(() => {
    if(!enabled)return;
    const captured = {
      token,
      reader: null
    };

    captured.reader = createStagedSceneEvidenceReader({
      scheduler,prepareSignalObservation,sceneRoot,
      onChange: () => {
        if (runtime.current === captured && committed.current === token) changed(value => value + 1);
      }
    });
    runtime.current = captured;
    captured.reader.commit(input);
    changed(value => value + 1);
    return () => {

      if (runtime.current === captured) runtime.current = null;
      captured.reader.dispose();
    };
  }, [token]);
  useLayoutEffect(() => {
    if (enabled&&runtime.current?.token === token) runtime.current.reader.commit(input);
  }, [input]);
  const captured = runtime.current?.token === token ? runtime.current : null;
  const initial = () => ({
    status: enabled?'pending':'idle',
    tracks: empty,
    layers: !enabled?empty:tracks.filter(track => (!excludeGenes || track.kind !== 'genes') && overlays?.[track.kind] !== false && overlays?.[track.id] !== false).map(track => ({
      track,
      status: 'pending'
    }))
  });
  const value = captured ? captured.reader.read(input) : initial();
  useLayoutEffect(()=>{captured?.reader.acknowledgeSignalObservations(value.signalObservationTokens);});
  const requestObservation=useMemo(()=>token=>captured?.reader.requestObservation(token)??(()=>{}),[captured]);
  const acknowledgeObservation=useMemo(()=>token=>captured?.reader.acknowledgeObservation(token),[captured]);
  return {
    ...value,
    observationOwnerFor:signalObservationOwner,visualGateFor:signalObservationVisualGate,requestObservation,acknowledgeObservation,
    gateFor,
    viewportGate:captured?viewport.gate:unavailableGate,
    isCurrent:captured?viewport.gate.isCurrent:unavailable
  };
}
