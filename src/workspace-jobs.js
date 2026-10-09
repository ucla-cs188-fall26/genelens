// A single monitor per workspace, independent of panel subscribers. Monitoring
// only reconciles existing server identities; it never submits scientific work.
export function createWorkspaceJobService({ request, delay = 10000, schedule = setTimeout, unschedule = clearTimeout, retainedWorkspaces = 32, readPaused = () => false, writePaused = () => {} }) {
  if (!Number.isInteger(retainedWorkspaces) || retainedWorkspaces < 1) throw new Error('retainedWorkspaces must be a positive integer.');
  const entries = new Map();
  let suspended=false, disposed=false;
  const active = job => ['queued','running','submitting','loading','training','cancelling','cancellation-requested','RUNNING','PENDING'].includes(job.status);
  const hasActiveJobs = e => [...e.snapshot.models, ...e.snapshot.jobs, ...e.snapshot.similarity].some(active) || e.snapshot.computations.some(run=>['reserved','running','cancelling','cancellation-requested'].includes(run.status));
  // Only dormant caches are evicted. Active jobs and mounted subscribers keep
  // their one monitor; the server ledger remains authoritative after eviction.
  function prune(protectedId) {
    for (const [id,e] of entries) {
      if(entries.size <= retainedWorkspaces) break;
      if(id!==protectedId && !e.listeners.size && !e.pending && !e.timer && !hasActiveJobs(e)) entries.delete(id);
    }
  }
  function entry(id) {
    if (!entries.has(id)) {
      let userPaused=false;try { userPaused=readPaused(id)===true; } catch {}
      entries.set(id, { snapshot: { models: [], jobs: [], similarity: [], computations: [], status: userPaused?'paused':'idle', monitoringPaused:userPaused, error: null }, listeners: new Set(), timer: null, pending: null, rediscover: false, failures: 0, userPaused, stopped: userPaused || suspended || disposed });
    }
    const e=entries.get(id);entries.delete(id);entries.set(id,e);
    prune(id);
    return entries.get(id);
  }
  function publish(e, patch) { e.snapshot = { ...e.snapshot, ...patch }; [...e.listeners].forEach(fn => fn()); }
  async function refresh(id, discover = false) {
    const e = entry(id);
    if (e.pending) { if(discover)e.rediscover=true; return e.pending; }
    if (e.stopped || suspended || disposed) return e.snapshot;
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
        if (!disposed) publish(e, { models, jobs, similarity, computations, status: e.stopped || suspended ? 'paused' : 'current', error: null });
      } catch (error) {
        e.failures++;
        if (!disposed) publish(e, { status: e.stopped || suspended || e.failures >= 5 ? 'paused' : 'retrying', error: error.message });
      } finally {
        e.pending = null;
        const pending = hasActiveJobs(e);
        if(e.rediscover && !e.stopped && !suspended && !disposed){e.rediscover=false;e.timer=schedule(()=>{e.timer=null;refresh(id,true);},0);}
        else if (!e.stopped && !suspended && !disposed && e.failures < 5 && (pending || e.failures)) {
          e.timer = schedule(() => { e.timer = null; refresh(id, e.failures > 0); }, delay * Math.max(1, Math.min(4, e.failures)));
        }
        prune(id);
      }
      return e.snapshot;
    })();
    return e.pending;
  }
  return {
    snapshot: id => entry(id).snapshot,
    subscribe(id, listener) { const e = entry(id); e.listeners.add(listener); return () => {e.listeners.delete(listener);prune();}; },
    ensure(id) { const e = entry(id); if(e.pending)return e.pending; if (e.snapshot.status === 'idle') return refresh(id, true); return e.pending; },
    refresh(id) { const e = entry(id); if(suspended || disposed || e.userPaused)return Promise.resolve(e.snapshot); e.stopped = false; e.failures = 0; return refresh(id, true); },
    stop(id) { const e = entry(id); e.userPaused=true; try {writePaused(id,true);} catch {} e.stopped = true; e.rediscover=false; if (e.timer) unschedule(e.timer); e.timer = null; publish(e, { status: 'paused', monitoringPaused:true }); },
    resumeWorkspace(id) { const e=entry(id); e.userPaused=false;try {writePaused(id,false);} catch {} publish(e,{monitoringPaused:false});return this.refresh(id); },
    stopAll() { for (const id of [...entries.keys()]) this.stop(id); },
    // Snapshot reads refresh LRU order via entry(). A subscriber can read while
    // publish runs, so traversing the live Map would revisit that entry forever.
    suspend() { suspended=true;for(const e of [...entries.values()]){e.stopped=true;e.rediscover=false;if(e.timer)unschedule(e.timer);e.timer=null;publish(e,{status:'paused'});} },
    resume() { suspended=false; },
    diagnostics() { return {workspaces:entries.size,monitors:[...entries.values()].filter(e=>e.pending || e.timer).length,subscribers:[...entries.values()].reduce((sum,e)=>sum+e.listeners.size,0),retainedWorkspaces,protectedWorkspaces:[...entries.values()].filter(e=>e.listeners.size||e.pending||e.timer||hasActiveJobs(e)).length,pressure:entries.size>retainedWorkspaces}; },
    dispose() { disposed=true; for (const e of entries.values()) { e.stopped = true; e.listeners.clear(); if (e.timer) unschedule(e.timer); } entries.clear(); },
  };
}
