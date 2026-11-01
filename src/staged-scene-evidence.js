import {createSignalObservationManager} from './scene-signal-observation-manager.js';
import {createSceneEvidenceBacking} from './scene-evidence-backing.js';
import { sceneProjectionWork, sceneSelectionWork, selectionSignature, sameKey } from './scene-evidence-work.js';
import { projectionWorkControl } from '../shared/projection-work.js';
import { trackProjectionScheduler } from './staged-track-projection.js';
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from '../shared/automatic-scene-gate.js';
const outputGates = new WeakMap(),signalProjectionOrigins=new WeakMap();
// Read-only original-producer receipt; there is deliberately no public registrar.
export function readSceneSignalProjectionOrigin(output){const origin=signalProjectionOrigins.get(output);return origin?.isCurrent()?origin:null;}
function outputOwner() {
  const owner = {
    active: true,
    current: null,
    listeners: new Set()
  };
  return {
    owner,
    gate: Object.freeze({
      isCurrent: () => owner.active && owner.current?.() === true,
      subscribe(listener) {
        if (owner.active) owner.listeners.add(listener);
        return () => owner.listeners.delete(listener);
      }
    })
  };
}
export const readSceneProjectionGate = track => outputGates.get(track) ?? null;
export function createStagedSceneEvidenceReader({
  scheduler = trackProjectionScheduler,
  workQuantum = 2048,
  onChange, prepareSignalObservation, sceneRoot
} = {}) {
  projectionWorkControl({
    workQuantum
  });
  if (typeof scheduler?.schedule !== 'function' || typeof scheduler?.cancel !== 'function') throw TypeError('Owned scene scheduler required');
  let disposed = false,
    scope = null,
    authority = null,
    entries = new Map(),
    queue = new Set(),
    timer = null,
    lastInput = null,
    lastRead = null,
    commitSerial = 0;
  const current = () => {
    try {
      return !disposed && authority?.() === true;
    } catch {
      return false;
    }
  };
  const live = entry => current() && entry.active && !entry.sourceRetired && automaticGateCurrent(entry.track[AUTOMATIC_PRESENTATION_GATE]) && entries.get(entry.track) === entry;
  const notify = () => {
    refresh();
    if (current()) try {
      Promise.resolve(onChange?.()).catch(() => {});
    } catch {}
  };
  const observations=createSignalObservationManager({prepare:prepareSignalObservation,changed:notify,root:sceneRoot});
  function retireOutput(entry) {
    if (entry.outputOwner) {
      const owner = entry.outputOwner;
      owner.active = false;
      owner.current = null;
      entry.outputOwner = null;
      for (const listener of [...owner.listeners]) try {
        Promise.resolve(listener()).catch(() => {});
      } catch {}
      owner.listeners.clear();
    }
    entry.output = null;
  }
  function retire(entry, preserveObservation=false) {
    if(!preserveObservation)observations.retire(entry.signalScope);
    entry.active = false;
    entry.backing?.release();entry.backing=null;
    retireOutput(entry);
    entry.work?.return();
    entry.work = null;entry.projection=null;
    try{entry.releaseSource?.();}catch{}entry.releaseSource=null;
  }
  function retireSource(entry) {
    if (!entry.active || entry.sourceRetired || entries.get(entry.track) !== entry) return;
    entry.sourceRetired = true;observations.retire(entry.signalScope);
    entry.backing?.release();entry.backing=null;
    entry.status = 'unavailable';
    entry.reason = 'Source presentation owner retired.';
    const release = entry.releaseSource;
    entry.releaseSource = null;
    try { release?.(); } catch {}
    retireOutput(entry);
    const work = entry.work;
    entry.work = null;
    if (!entry.running) work?.return();
    entry.projection = null;
    queue.delete(entry);
    if (!queue.size) stopTimer();
    notify();
  }
  function watchSource(entry) {
    if (entry.sourceSubscribed) return;
    entry.sourceSubscribed = true;
    const gate = entry.track[AUTOMATIC_PRESENTATION_GATE];
    if (gate?.subscribe) {
      const release = gate.subscribe(() => {
        if (!automaticGateCurrent(gate)) retireSource(entry);
      });
      if (entry.active && !entry.sourceRetired && entries.get(entry.track) === entry) entry.releaseSource = release;
      else release?.();
    }
    if (!automaticGateCurrent(gate)) retireSource(entry);
  }
  function stopTimer() {
    if (timer !== null) {
      const captured = timer;
      timer = null;
      captured.active = false;
      if (captured.id !== null) try {
        scheduler.cancel(captured.id);
      } catch {}
    }
  }
  function reset() {
    stopTimer();
    for (const entry of entries.values()) retire(entry);
    entries.clear();
    queue.clear();
    lastRead = null;
  }
  function desired(input) {
    const result = [],
      overlays = input.overlays || {},
      scaleById = new Map();
    if (input.maximaById) for (const track of input.tracks || []) scaleById.set(track.id, track);
    for (const track of input.tracks || []) {
      if (input.excludeGenes && track.kind === 'genes' || overlays[track.kind] === false || overlays[track.id] === false) continue;
      const guideIds = track.presentation === 'guide-binding-sites' && input.displayedGuides ? new Set(input.displayedGuides.filter(item => item.runId === track.runId).map(item => item.g.id)) : null;
      result.push({
        track,
        guideIds,
        scaleTrack: input.maximaById ? scaleById.get(track.id) : track,
        maximumProvided: !!input.maxima,
        maximumValue: input.maxima ? input.maxima.get(track.id) : undefined,
        min: input.min,
        max: input.max,
        limit: input.limit
      });
    }
    return result;
  }
  const compatible = (entry, item) => entry && entry.active && entry.track === item.track && (entry.min === item.min && entry.max === item.max || entry.backing?.covers(item.min,item.max)) && entry.limit === item.limit && entry.scaleTrack === item.scaleTrack && entry.maximumProvided === item.maximumProvided && Object.is(entry.maximumValue, item.maximumValue) && (entry.guideIds === null ? item.guideIds === null : item.guideIds !== null && entry.guideIds.size === item.guideIds.size && [...item.guideIds].every(id => entry.guideIds.has(id)));
  function makeOutput(entry, value) {
    const {
      owner,
      gate
    } = outputOwner();
    owner.current = () => entry.outputOwner === owner && live(entry) && observations.sourceCurrent(entry.signalScope,entry.track);
    entry.outputOwner = owner;
    entry.output = value;
    entry.status = 'ready';
    outputGates.set(value, gate);
    if(entry.projection.signal||entry.track.kind!=='genes')signalProjectionOrigins.set(value,Object.freeze({signal:entry.projection.signal,track:entry.track,min:entry.min,max:entry.max,limit:entry.limit,maximum:entry.projection.maximum,scaleTrack:entry.scaleTrack,isCurrent:gate.isCurrent}));
    observations.ready(entry.signalScope,value);
    entry.backing?.release();entry.backing=entry.guideIds===null?createSceneEvidenceBacking({track:entry.track,projection:entry.projection,output:value,limit:entry.limit,scaleTrack:entry.scaleTrack,isCurrent:()=>live(entry)}):null;
  }
  function select(entry, input) {
    if (!entry.projection) return;
    const signature = selectionSignature(entry.projection, input.selected),
      fullOverflow = !!input.fullOverflow;
    if (entry.status === 'ready' && sameKey(signature, entry.signature) && entry.fullOverflow === fullOverflow) return;
    entry.backing?.release();entry.backing=null;
    retireOutput(entry);
    entry.work?.return();
    entry.signature = signature;
    entry.fullOverflow = fullOverflow;
    entry.status = 'pending';
    entry.phase = 'selection';
    entry.work = sceneSelectionWork(entry.projection, signature, input.limit, fullOverflow, {
      workQuantum,
      isCurrent: () => live(entry)
    });
    enqueueEntry(entry);
  }
  function enqueueEntry(entry) {
    queue.add(entry);
  }
  function schedule() {
    if (timer !== null || !queue.size || !current()) return;
    let during = true,
      synchronous = false;
    const captured = {
      id: null,
      active: true
    };
    timer = captured;
    try {
      captured.id = scheduler.schedule(() => {
        if (during) {
          synchronous = true;
          return;
        }
        if (!captured.active || timer !== captured) return;
        timer = null;
        captured.active = false;
        tick();
      });
      during = false;
      if (!captured.active) {
        try {
          scheduler.cancel(captured.id);
        } catch {}
        return;
      }
      if (synchronous) {
        stopTimer();
        for (const entry of entries.values()) if (entry.work) {
          entry.work.return();
          entry.work = null;
          entry.status = 'failed';
          entry.reason = 'Scene scheduler must defer continuations.';
        }
        queue.clear();
        notify();
      }
    } catch (error) {
      during = false;
      stopTimer();
      for (const entry of entries.values()) if (entry.work) {
        entry.work.return();
        entry.work = null;
        entry.status = 'failed';
        entry.reason = error.message;
      }
      queue.clear();
      notify();
    }
  }
  function tick() {
    if (!current()) {
      reset();
      return;
    }
    const entry = queue.values().next().value;
    if (!entry) {
      return;
    }
    queue.delete(entry);
    if (!live(entry) || !entry.work) {
      if(!automaticGateCurrent(entry.track[AUTOMATIC_PRESENTATION_GATE]))retireSource(entry);
      schedule();
      return;
    }
    try {
      entry.running=true;
      const next = entry.work.next();
      entry.running=false;
      if (!live(entry)) {
        schedule();
        return;
      }
      if (next.done) {
        entry.work = null;
        if (entry.phase === 'projection') {
          entry.projection = next.value;
          select(entry, lastInput);
        } else {
          makeOutput(entry, next.value);
          notify();
        }
      } else enqueueEntry(entry);
    } catch (error) {
      entry.running=false;
      entry.work = null;
      if (live(entry)) {
        entry.status = 'failed';
        entry.reason = error?.message || 'Scene projection failed.';
        retireOutput(entry);
        notify();
      }else if(!automaticGateCurrent(entry.track[AUTOMATIC_PRESENTATION_GATE]))retireSource(entry);
    }
    schedule();
  }
  function commit(input) {
    if (disposed) return;
    if (!input.owner || typeof input.owner !== 'object' || typeof input.isCurrent !== 'function') throw TypeError('Explicit scene projection owner/currentness required');
    const serial = ++commitSerial;
    observations.cancelPending();
    if (scope !== input.owner) {
      reset();
      scope = input.owner;
    }
    authority = input.isCurrent;
    lastInput = input;
    if (!current()) {
      reset();
      return;
    }
    const items = desired(input),
      next = new Map();
    for (const item of items) {
      let entry = next.get(item.track) || entries.get(item.track);
      if (!compatible(entry, item)||entry.sourceRetired&&automaticGateCurrent(item.track[AUTOMATIC_PRESENTATION_GATE])) {
        const oldScope=entry?.signalScope;
        if (entry) retire(entry,true);
        if (disposed || serial !== commitSerial) return;
        entry = {
          ...item,
          active: true,
          status: 'pending',
          projection: null,
          output: null,
          outputOwner: null,
          work: null,
          phase: 'projection'
        };
        entry.signalScope=observations.obtain(entry,oldScope);
        entry.work = sceneProjectionWork(item.track, {
          ...input,
          scaleTrack: item.scaleTrack,
          maximumProvided: item.maximumProvided,
          maximumValue: item.maximumValue
        }, {
          workQuantum,
          isCurrent: () => live(entry)
        });
        enqueueEntry(entry);
      } else if (entry.projection) select(entry, input);
      next.set(item.track, entry);
    }
    for (const [track, entry] of entries) if (!next.has(track)) retire(entry,next.get(entry.signalScope?.track)?.signalScope===entry.signalScope);
    if (disposed || serial !== commitSerial) return;
    entries = next;
    for(const entry of entries.values()){watchSource(entry);if(disposed||serial!==commitSerial)return;}
    for (const entry of queue) if (entries.get(entry.track) !== entry || !entry.work) queue.delete(entry);
    refresh();
    schedule();
    // Optional admission canceled at commit entry can restart only after the
    // original publication has settled its exact ready entries.
    for(const entry of entries.values())if(entry.status==='ready'&&entry.output)observations.ready(entry.signalScope,entry.output);
  }
  function buildRead(input) {
    const items = desired(input),
      matching = current() && scope === input.owner;
    const layers = [],
      tracks = [], signalObservationTokens=[];
    for (const item of items) {
      const entry = matching ? entries.get(item.track) : null;
      const visualScope=entry?.signalScope??(matching?observations.find(item):null);
      let status = 'pending';
      if (compatible(entry, item)) {
        const signature = entry.projection ? selectionSignature(entry.projection, input.selected) : null;
        if(!automaticGateCurrent(item.track[AUTOMATIC_PRESENTATION_GATE])||entry.sourceRetired)status='unavailable';else if (entry.status === 'ready' && observations.sourceCurrent(entry.signalScope,item.track) && !(item.track.status==='waiting'&&item.track.features?.length===0) && sameKey(signature, entry.signature) && entry.fullOverflow === !!input.fullOverflow) status = 'ready';else if (entry.status === 'failed') status = 'failed';
      }
      layers.push({
        track: item.track,
        status,
        ...(['failed','unavailable'].includes(status) ? {
          reason: entry.reason||'Source presentation owner retired.'
        } : {})
      });
      if (status === 'ready') tracks.push(entry.output);
      else if(observations.matches(visualScope,item)){const observed=observations.observed(visualScope,input.min,input.max);if(observed){tracks.push(observed.output);signalObservationTokens.push(observed.token);outputGates.set(observed.output,Object.freeze({isCurrent:()=>false,subscribe:()=>()=>{}}));}}
    }
    const status = layers.some(layer => layer.status === 'pending') ? 'pending' : layers.some(layer => layer.status === 'failed') ? 'failed' : layers.some(layer=>layer.status==='unavailable')?'unavailable':'ready';
    return {
      status,
      layers,
      signalObservationTokens,
      tracks
    };
  }
  const sameRead = (a, b) => a?.status === b.status && a.tracks.length === b.tracks.length && a.tracks.every((track, index) => track === b.tracks[index]) && a.layers.length === b.layers.length && a.layers.every((layer, index) => layer.track === b.layers[index].track && layer.status === b.layers[index].status && layer.reason === b.layers[index].reason);
  function refresh() {
    if (!lastInput) return;
    const value = buildRead(lastInput);
    if (!lastRead || lastRead.owner !== lastInput.owner || !sameRead(lastRead.value, value)) lastRead = {
      owner: lastInput.owner,
      value
    };
  }
  function read(input) {
    const value = buildRead(input);
    return lastRead?.owner === input.owner && sameRead(lastRead.value, value) ? lastRead.value : value;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    reset();observations.dispose();
    authority = null;
    scope = null;
    lastInput = null;
  }
  return Object.freeze({
    commit,
    read,
    dispose,
    requestObservation:token=>observations.request(token),
    acknowledgeObservation:token=>observations.acknowledgeOwner(token),
    acknowledgeSignalObservations:tokens=>observations.acknowledge(tokens)
  });
}
