import {useThree} from '@react-three/fiber';
import {signalObservationOwner,signalObservationVisualGate} from './scene-signal-observation-manager.js';
import {combinedPresentationGate} from '../shared/combined-presentation-gate.js';
import { useInsertionEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createStagedSceneEvidenceReader, readSceneProjectionGate } from './staged-scene-evidence.js';
import { trackProjectionScheduler } from './staged-track-projection.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
const empty = Object.freeze([]);
const GENERATED_LANE_GRACE_MS=3000;
const unavailable=()=>false;
const unavailableGate=Object.freeze({isCurrent:unavailable,subscribe:()=>()=>{}});
function scopeGate(read){
 const state={active:true,read,listeners:new Set()};
 return {gate:Object.freeze({isCurrent:()=>state.active&&state.read?.()===true,subscribe(listener){if(state.active)state.listeners.add(listener);return()=>state.listeners.delete(listener);}}),retire(){state.active=false;state.read=null;for(const listener of [...state.listeners])try{Promise.resolve(listener()).catch(()=>{});}catch{}state.listeners.clear();}};
}
export function useStagedSceneEvidence({
  owner, prepareSignalObservation, enabled=true,presentationKey,dnaKey,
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
  const token = useMemo(() => Object.freeze({}), [owner, scheduler,prepareSignalObservation,sceneRoot,enabled]),
    committed = useRef(null),viewportCommitted=useRef(null),
    runtime = useRef(null),
    retainedTracks = useRef(null),retiredOutputs = useRef(new WeakSet()),
    displayCopies=useRef(new WeakMap()),retiredSources=useRef(new WeakMap()),absentSince=useRef(new Map()),
    [, changed] = useState(0),[graceTick,setGraceTick]=useState(0);
  const viewportToken=useMemo(()=>({}),[token,min,max,limit,presentationKey]),viewport=useMemo(()=>scopeGate(()=>committed.current===token&&viewportCommitted.current===viewportToken),[token,viewportToken]);
  useInsertionEffect(()=>{viewportCommitted.current=viewportToken;return()=>{if(viewportCommitted.current===viewportToken)viewportCommitted.current=null;};},[viewportToken]);
  useLayoutEffect(()=>()=>viewport.retire(),[viewport]);
  const gateFor=useMemo(()=>{const gates=new WeakMap();return track=>{if(retiredOutputs.current.has(track))return unavailableGate;const source=readSceneProjectionGate(track);if(!source)return null;let gate=gates.get(track);if(!gate){gate=combinedPresentationGate(source,viewport.gate);gates.set(track,gate);}return gate;};},[viewport]);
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
  // Keep each lane's last output on screen while its window is prepared. It stays
  // noncurrent: its retired gate withholds picking and actions. A generated
  // automatic lane is kept as a display-only copy without its analysis gate, which
  // turns off as soon as the new window's analysis starts.
  const displayOnly=track=>{
    if(!String(track.id).startsWith('automatic-')){retiredOutputs.current.add(track);return track;}
    const original=retiredSources.current.get(track)??track;let copy=displayCopies.current.get(original);
    if(!copy){copy={...original};delete copy[AUTOMATIC_PRESENTATION_GATE];displayCopies.current.set(original,copy);retiredSources.current.set(copy,original);}
    retiredOutputs.current.add(copy);return copy;
  };
  const presentedTracks=useMemo(()=>{
    const known=retainedTracks.current?.token===token?retainedTracks.current.tracks:null,ready=new Map(value.tracks.map(track=>[track.id,track]));
    const pending=value.layers.some(layer=>layer.status==='pending'),listed=new Set(value.layers.map(layer=>layer.track.id)),now=Date.now();
    // Only across view changes of the same DNA: after an edit the old result is wrong.
    const sameDNA=retainedTracks.current?.dnaKey===dnaKey;
    const generated=id=>sameDNA&&String(id).startsWith('automatic-'),shown=track=>overlays?.[track.kind]!==false&&overlays?.[track.id]!==false;
    // Generated lanes (automatic motifs/ORFs) are re-analysed for every new window:
    // meanwhile they leave the list or turn unavailable. Keep their last drawing
    // until the new one is ready, or briefly once everything else has settled.
    const kept=new Map();
    if(known)for(const track of known.values())if(generated(track.id)&&!ready.has(track.id)&&shown(track)){
      const since=absentSince.current.get(track.id)??now;
      if(pending||now-since<GENERATED_LANE_GRACE_MS){kept.set(track.id,track);if(!absentSince.current.has(track.id))absentSince.current.set(track.id,now);}
    }
    for(const id of [...absentSince.current.keys()])if(!kept.has(id))absentSince.current.delete(id);
    const retainPending=known&&value.layers.some(layer=>layer.status==='pending'&&!ready.has(layer.track.id)&&known.has(layer.track.id));
    if(!known||!kept.size&&!retainPending)return value.tracks;
    return [...value.layers.flatMap(layer=>{const id=layer.track.id,current=ready.get(id);if(current)return [current];const track=kept.get(id)??(layer.status==='pending'?known.get(id):null);kept.delete(id);return track?[displayOnly(track)]:[];}),...[...kept.values()].filter(track=>!listed.has(track.id)).map(displayOnly)];
  },[token,value.tracks,value.layers,overlays,graceTick,dnaKey]);
  useLayoutEffect(()=>{retainedTracks.current={token,dnaKey,tracks:new Map(presentedTracks.map(track=>[track.id,track]))};},[token,dnaKey,presentedTracks]);
  // Re-evaluate once the grace for kept generated lanes runs out.
  useLayoutEffect(()=>{if(!absentSince.current.size)return;const timer=setTimeout(()=>setGraceTick(value=>value+1),GENERATED_LANE_GRACE_MS);return()=>clearTimeout(timer);},[presentedTracks]);
  useLayoutEffect(()=>{captured?.reader.acknowledgeSignalObservations(value.signalObservationTokens);});
  const requestObservation=useMemo(()=>token=>captured?.reader.requestObservation(token)??(()=>{}),[captured]);
  const acknowledgeObservation=useMemo(()=>token=>captured?.reader.acknowledgeObservation(token),[captured]);
  return {
    ...value,
    tracks:presentedTracks,
    observationOwnerFor:signalObservationOwner,visualGateFor:signalObservationVisualGate,requestObservation,acknowledgeObservation,
    gateFor,
    viewportGate:captured?viewport.gate:unavailableGate,
    isCurrent:captured?viewport.gate.isCurrent:unavailable
  };
}
