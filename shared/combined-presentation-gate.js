import { automaticGateCurrent } from './automatic-scene-gate.js';
// Currentness only. Never replaces the original scientific gate on source data.
export function combinedPresentationGate(scientific, projection) {
  if (!projection) return scientific;
  return Object.freeze({
    isCurrent: () => automaticGateCurrent(scientific) && automaticGateCurrent(projection),
    subscribe(listener) {
      const releases = [];
      try {
        for (const gate of [scientific, projection]) if (gate?.subscribe) releases.push(gate.subscribe(listener));
      } catch (error) {
        for (const release of releases) release?.();
        throw error;
      }
      return () => {
        for (const release of releases) release?.();
      };
    }
  });
}
