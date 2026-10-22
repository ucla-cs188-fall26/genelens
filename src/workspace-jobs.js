// A single monitor per workspace, independent of panel subscribers. Monitoring
// only reconciles existing server identities; it never submits scientific work.
export function createWorkspaceJobService({ request, delay = 10000, schedule = setTimeout, unschedule = clearTimeout, retainedWorkspaces = 32, readPaused = () => false, writePaused = () => {},canDiscover=()=>false }) {
  if (!Number.isInteger(retainedWorkspaces) || retainedWorkspaces < 1) throw new Error('retainedWorkspaces must be a positive integer.');
  const entries = new Map();
  const resumeCandidates = new Map();
  let actorBound=false, actor=null,actorEpoch;
  let suspended=false, disposed=false;
  let discoveryOwner=null;
  const idleDelay=60000;
  function admitted(userId){try{return actorBound&&actor!==null&&actor===userId&&canDiscover(userId)===true;}catch{return false;}}
  const currentDiscovery=owner=>owner?.active===true&&discoveryOwner===owner&&admitted(owner.actor)&&entries.get(owner.id)===owner.entry&&!owner.entry.stopped&&!suspended&&!disposed;
  function retireDiscovery(owner){
    if(!owner)return;owner.active=false;
    if(discoveryOwner===owner)discoveryOwner=null;
    if(owner.entry.timerToken?.idleOwner===owner)cancelTimer(owner.entry);
  }
  const active = job => ['queued','running','submitting','loading','training','cancelling','cancellation-requested','RUNNING','PENDING'].includes(job.status);
  // Status names are provider-owned; absent legacy status is not fabricated.
  const validRecords = list => Array.isArray(list) && list.every(record=>record!==null && typeof record==='object' && !Array.isArray(record) && typeof record.id==='string' && record.id.length>0 && (record.status===undefined || typeof record.status==='string'));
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
      entries.set(id, { snapshot: { models: [], jobs: [], similarity: [], computations: [], status: userPaused?'paused':'idle', monitoringPaused:userPaused, error: null }, listeners: new Set(), timer: null, timerToken:null, pending: null, rediscover: false, failures: 0, userPaused, stopped: userPaused || suspended || disposed });
    }
    const e=entries.get(id);entries.delete(id);entries.set(id,e);
    prune(id);
    return entries.get(id);
  }
  function publish(e, patch) { e.snapshot = { ...e.snapshot, ...patch }; [...e.listeners].forEach(fn => fn()); }
  function cancelTimer(e) {const handle=e.timer;e.timerToken=null;e.timer=null;if(handle!==null)unschedule(handle);}
  function startTimer(id,e,discover,wait,idleOwner=null) {
    cancelTimer(e);const token={idleOwner};e.timerToken=token;
    const handle=schedule(()=>{
      if(e.timerToken!==token || entries.get(id)!==e || e.stopped || suspended || disposed)return;
      if(idleOwner&&!currentDiscovery(idleOwner)){e.timerToken=null;e.timer=null;return;}
      e.timerToken=null;e.timer=null;refresh(id,discover);
    },wait);
    if(e.timerToken===token)e.timer=handle;else unschedule(handle);
  }
  async function refresh(id, discover = false) {
    const e = entry(id);
    if (e.pending) { if(discover)e.rediscover=true; return e.pending; }
    if (e.stopped || suspended || disposed || (actorBound && actor===null)) return e.snapshot;
    cancelTimer(e);
    const base = `/workspaces/${id}`;
    e.pending = (async () => {
      try {
        const [models, jobs, similarity, computationData] = await Promise.all([
          discover || e.snapshot.models.some(active) ? request(base + '/models') : e.snapshot.models,
          discover ? request(base + '/alphafold/jobs') : Promise.all(e.snapshot.jobs.map(job => active(job) ? request(base + '/alphafold/jobs/' + job.id) : job)),
          discover ? request(base + '/alphafold/similarity') : Promise.all(e.snapshot.similarity.map(job => active(job) ? request(base + '/alphafold/similarity/' + job.id) : job)),
          request(base + '/computation-policies'),
        ]);
        if(![models,jobs,similarity,computationData?.runs].every(validRecords))throw new Error('Job service returned invalid status lists; previous job identities are retained.');
        const computations=computationData.runs;
        e.failures = 0;
        if (!disposed && entries.get(id)===e) publish(e, { models, jobs, similarity, computations, status: e.stopped || suspended ? 'paused' : 'current', error: null });
      } catch (error) {
        e.failures++;
        if (!disposed && entries.get(id)===e) publish(e, { status: e.stopped || suspended || e.failures >= 5 ? 'paused' : 'retrying', error: error.message });
      } finally {
        e.pending = null;
        const pending = hasActiveJobs(e);
        if(e.rediscover && !e.stopped && !suspended && !disposed && entries.get(id)===e){e.rediscover=false;startTimer(id,e,true,0);}
        else if (!e.stopped && !suspended && !disposed && entries.get(id)===e && e.failures < 5 && (pending || e.failures)) {
          startTimer(id,e,e.failures>0,delay * Math.max(1, Math.min(4, e.failures)));
        }
        else if(e.failures===0&&discoveryOwner?.entry===e&&currentDiscovery(discoveryOwner))startTimer(id,e,true,idleDelay,discoveryOwner);
        prune(id);
      }
      return e.snapshot;
    })();
    return e.pending;
  }
  return {
    bindActor(userId,epoch) {
      const next=userId??null;
      if(actorBound && actor===next&&actorEpoch===epoch)return;
      retireDiscovery(discoveryOwner);
      actorBound=true;actor=next;actorEpoch=epoch;resumeCandidates.clear();
      const retired=[...entries.values()];entries.clear();
      for(const e of retired){e.stopped=true;e.rediscover=false;cancelTimer(e);for(const listener of [...e.listeners])listener();e.listeners.clear();}
    },
    snapshot: id => entry(id).snapshot,
    // One explicit current-workspace owner; ordinary cached entries never arm idle work.
    watchWorkspace(id,userId){
      if(!id||disposed||suspended||!admitted(userId))return()=>{};
      retireDiscovery(discoveryOwner);
      const e=entry(id),owner={id,actor:userId,entry:e,active:true};discoveryOwner=owner;
      if(!e.userPaused){e.stopped=false;refresh(id,true);}
      return()=>retireDiscovery(owner);
    },
    subscribe(id, listener) { const e = entry(id); e.listeners.add(listener); return () => {e.listeners.delete(listener);prune();}; },
    ensure(id) { const e = entry(id); if(e.pending)return e.pending; if (e.snapshot.status === 'idle') return refresh(id, true); return e.pending; },
    refresh(id) { const e = entry(id); if(suspended || disposed || e.userPaused)return Promise.resolve(e.snapshot); e.stopped = false; e.failures = 0; return refresh(id, true); },
    stop(id) { const e = entry(id); resumeCandidates.delete(id);e.userPaused=true; try {writePaused(id,true);} catch {} e.stopped = true; e.rediscover=false;cancelTimer(e);publish(e, { status: 'paused', monitoringPaused:true }); },
    resumeWorkspace(id) { const e=entry(id); e.userPaused=false;try {writePaused(id,false);} catch {} publish(e,{monitoringPaused:false});return this.refresh(id); },
    stopAll() { for (const id of [...entries.keys()]) this.stop(id); },
    // Snapshot reads refresh LRU order via entry(). A subscriber can read while
    // publish runs, so traversing the live Map would revisit that entry forever.
    suspend() { if(suspended || disposed)return;suspended=true;for(const [id,e] of [...entries]){if(!e.userPaused && !e.stopped && (e.pending || e.timer))resumeCandidates.set(id,e);e.stopped=true;e.rediscover=false;cancelTimer(e);publish(e,{status:'paused'});} },
    resume() { if(!suspended || disposed)return;suspended=false;const candidates=[...resumeCandidates];resumeCandidates.clear();for(const [id,e] of candidates)if(entries.get(id)===e && !e.userPaused && e.failures<5){e.stopped=false;refresh(id,true);} },
    diagnostics() { return {workspaces:entries.size,monitors:[...entries.values()].filter(e=>e.pending || e.timer).length,subscribers:[...entries.values()].reduce((sum,e)=>sum+e.listeners.size,0),retainedWorkspaces,protectedWorkspaces:[...entries.values()].filter(e=>e.listeners.size||e.pending||e.timer||hasActiveJobs(e)).length,pressure:entries.size>retainedWorkspaces}; },
    dispose() { disposed=true;retireDiscovery(discoveryOwner);resumeCandidates.clear(); for (const e of entries.values()) { e.stopped = true; e.listeners.clear();cancelTimer(e); } entries.clear(); },
  };
}
