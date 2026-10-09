/** Coalesce pending generations, acknowledging only the snapshot that captured them. */
export function createSnapshotWriter({ snapshot, persist, schedule = setImmediate }) {
  let pending = [], writing = false, generation = 0;
  async function drain() {
    while (pending.length) {
      const captured = pending;
      pending = [];
      try {
        // Serialize synchronously at writer start: later generations cannot be
        // acknowledged by this snapshot, even if they arrive during disk I/O.
        const text = snapshot(captured.at(-1).generation);
        await persist(text);
        for (const waiter of captured) waiter.resolve();
      } catch (error) {
        for (const waiter of captured) waiter.reject(error);
      }
    }
    writing = false;
  }
  return function save() {
    const promise = new Promise((resolve, reject) => pending.push({ generation: ++generation, resolve, reject }));
    if (!writing) { writing = true; schedule(drain); }
    return promise;
  };
}
