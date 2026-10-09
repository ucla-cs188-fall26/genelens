// A single monitor per workspace, independent of panel subscribers. Monitoring
// only reconciles existing server identities; it never submits scientific work.
export function createWorkspaceJobService({ request, delay = 10000, schedule = setTimeout, unschedule = clearTimeout }) {
  const entries = new Map();
  let suspended=false;
  const active = job => ['queued','running','submitting','loading','training','RUNNING','PENDING'].includes(job.status);
  function entry(id) {
    if (!entries.has(id)) entries.set(id, { snapshot: { models: [], jobs: [], similarity: [], computations: [], status: 'idle', error: null }, listeners: new Set(), timer: null, pending: null, rediscover: false, failures: 0, stopped: false });
    return entries.get(id);
  }
  function publish(e, patch) { e.snapshot = { ...e.snapshot, ...patch }; e.listeners.forEach(fn => fn()); }
  async function refresh(id, discover = false) {
    const e = entry(id);
    if (e.pending) { if(discover)e.rediscover=true; return e.pending; }
    if (e.stopped) return e.snapshot;
    if (e.timer) { unschedule(e.timer); e.timer = null; }
    const base = `/workspaces/${id}`;
    e.pending = (async () => {
      try {
        const [models, jobs, similarity, computationData] = await Promise.all([
          discover || e.snapshot.models.some(active) ? request(base + '/models') : e.snapshot.models,
          discover ? request(base + '/alphafold/jobs') : Promise.all(e.snapshot.jobs.map(job => active(job) ? request(base + '/alphafold/jobs/' + job.id) : job)),
          discover ? request(base + '/alphafold/similarity') : Promise.all(e.snapshot.similarity.map(job => active(job) ? request(base + '/alphafold/similarity/' + job.id) : job)),
          request(base + '/computation-policies'),
        ]);
        if(![models,jobs,similarity].every(Array.isArray))throw new Error('Job service returned invalid status lists; previous job identities are retained.');
        const computations=Array.isArray(computationData?.runs)?computationData.runs:[];
        e.failures = 0;
        publish(e, { models, jobs, similarity, computations, status: 'current', error: null });
      } catch (error) {
        e.failures++;
        publish(e, { status: e.failures >= 5 ? 'paused' : 'retrying', error: error.message });
      } finally {
        e.pending = null;
        const pending = [...e.snapshot.models, ...e.snapshot.jobs, ...e.snapshot.similarity].some(active) || e.snapshot.computations.some(run=>['reserved','running'].includes(run.status));
        if(e.rediscover && !e.stopped){e.rediscover=false;e.timer=schedule(()=>{e.timer=null;refresh(id,true);},0);}
        else if (!e.stopped && e.failures < 5 && (pending || e.failures)) {
          e.timer = schedule(() => { e.timer = null; refresh(id, e.failures > 0); }, delay * Math.max(1, Math.min(4, e.failures)));
        }
      }
      return e.snapshot;
    })();
    return e.pending;
  }
  return {
    snapshot: id => entry(id).snapshot,
    subscribe(id, listener) { const e = entry(id); e.listeners.add(listener); return () => e.listeners.delete(listener); },
    ensure(id) { const e = entry(id); if(e.pending)return e.pending; if (e.snapshot.status === 'idle') return refresh(id, true); return e.pending; },
    refresh(id) { const e = entry(id); if(suspended)return Promise.resolve(e.snapshot); e.stopped = false; e.failures = 0; return refresh(id, true); },
    stop(id) { const e = entry(id); e.stopped = true; if (e.timer) unschedule(e.timer); e.timer = null; publish(e, { status: 'paused' }); },
    stopAll() { for (const id of entries.keys()) this.stop(id); },
    suspend() { suspended=true;this.stopAll(); },
    resume() { suspended=false; },
    dispose() { for (const e of entries.values()) { e.stopped = true; if (e.timer) unschedule(e.timer); } entries.clear(); },
  };
}
