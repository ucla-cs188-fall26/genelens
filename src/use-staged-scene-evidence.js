import { useInsertionEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createStagedSceneEvidenceReader, readSceneProjectionGate } from './staged-scene-evidence.js';
import { trackProjectionScheduler } from './staged-track-projection.js';
const empty = Object.freeze([]);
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
      reader: null
    };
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
    isCurrent: () => committed.current === token && runtime.current === captured
  };
}
