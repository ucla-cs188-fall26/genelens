// One media-query subscription shared by all mounted consumers. Preference
// changes are presentation-only: they must never create a document command.
export function createReducedMotionStore(getQuery) {
  const listeners = new Set();
  let query = null;
  const resolve = () => query ??= getQuery();
  const notify = () => { for (const listener of listeners) listener(); };
  return {
    getSnapshot: () => Boolean(resolve()?.matches),
    subscribe(listener) {
      const media = resolve();
      if (!listeners.size) media?.addEventListener('change', notify);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (!listeners.size) media?.removeEventListener('change', notify);
      };
    },
  };
}

export function settleMotionTransition(previous, shape, reducedMotion) {
  if (reducedMotion) return previous.to === shape && previous.t === 1
    ? previous : {from: shape, to: shape, t: 1};
  return previous.to === shape ? previous
    : {from: previous.t > .5 ? previous.to : previous.from, to: shape, t: 0};
}
