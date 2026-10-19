import crypto from 'node:crypto';
import {applyAction,replay,transformEdit,dna,inverseAction,prepareUndo} from '../shared/model.js';
import {trackSettings} from './track-settings.js';
import {evidenceSourceIdentity,sameEvidenceSource} from '../shared/evidence-source-identity.js';

export function installWorkspaceMutationRoutes(app,{authorize,workspace,save,data,broadcast,catalog,trackData,chromosomes,region,demonstration}){
app.post("/api/workspaces/:id/events", authorize, async (req, res) => {
  const w = workspace(req),
    { revision, type, payload, id } = req.body;
  if (!["browse", "bookmark", "removeBookmark", "edit", "annotation", "updateAnnotation", "restoreAnnotation", "removeAnnotation", "freeformAnnotation", "removeFreeformAnnotation", "overlay", "view", "selection", "load", "rename", "analysis", "restore", "track", "removeTrack", "research"].includes(type))
    return res.status(400).json({ error: "This action is not client-writable." });
  if (!Number.isInteger(revision) || revision < 0 || revision > w.revision)
    return res.status(400).json({ error: "Invalid revision." });
  if (typeof id !== "string" || id.length > 80)
    return res.status(400).json({ error: "An action id is required." });
  const existing = w.events.find((e) => e.id === id);
  if (existing) {
    // The original request may have mutated memory but failed its disk write.
    // An idempotent retry acknowledges the event only after durable persistence.
    await save({ workspaceIds: [w.id] });
    return res.json(req.body.compact === true ? { event: existing, revision: w.revision } : { event: existing, workspace: data(w) });
  }
  let p = { ...(payload || {}) };
  delete p.restoreAnnotations;
  delete p.restoreSegments;
  delete p.bookmarkId;
  if (type === 'bookmark' && (!Number.isSafeInteger(p.revision) || p.revision < 0 || p.revision > w.revision)) throw new Error('Choose an existing revision for the named version.');
  if (type === "restore") {
    if (
      !Number.isInteger(p.revision) ||
      p.revision < 0 ||
      p.revision > w.revision
    )
      throw new Error("Invalid version.");
    p = {
      revision: p.revision,
      state: replay(w.initial, w.events, p.revision),
    };
  }
  if (type === "track") {
    const settings = trackSettings(p);
    if(p.catalogSelection===true){
      const location=w.state.browseLocation||w.state;
      if(typeof p.catalogId!=='string'||p.assembly!==location.genome)throw Object.assign(new Error('Catalog selection must match the current assembly.'),{status:400});
      const definition=(await catalog(location.genome,{hubUrl:p.hubUrl})).find(track=>track.id===p.catalogId);
      if(!definition||definition.compatibility?.state!=='available')throw Object.assign(new Error('Select an available source from the current catalog.'),{status:400});
      const selected={...definition,catalogId:definition.id,sourceSample:definition.sample??null};
      const kind=definition.compatibility.renderer==='gene'?'genes':definition.compatibility.renderer==='signal'?((definition.sourceTrack||definition.id)==='phastCons100way'&&p.kind==='conservation'?'conservation':'signal'):'custom';
      const existing=w.state.tracks.find(track=>sameEvidenceSource(track,selected));
      if(existing)p=existing; // Deliberate selection never resets pins/sample/scales.
      else{
        const id='source-'+crypto.createHash('sha256').update(JSON.stringify(evidenceSourceIdentity(selected))).digest('hex').slice(0,32);
        if(w.state.tracks.some(track=>track.id===id))throw Object.assign(new Error('Source identity conflicts with an existing local track.'),{status:409});
        p={...selected,...await trackData(location.genome,location.chrom,location.start,Math.min(location.end,location.start+1000000),definition.id,kind,{hubUrl:definition.hubUrl}),id,catalogId:definition.id,sourceSample:definition.sample??null};
      }
    }else{
    const existing = w.state.tracks.find(track => track.id === p.id);
    if(existing) {
      p = {...existing, ...settings};
    } else {
    const location = w.state.browseLocation || w.state;
    const definition = (await catalog(location.genome, {hubUrl:p.hubUrl})).find(item => item.id === p.id);
    if(!definition)throw Object.assign(new Error('Track is not in the selected assembly/source catalog.'),{status:400});
    p = { ...definition, ...await trackData(
      location.genome,
      location.chrom,
      location.start,
      Math.min(location.end, location.start + 1000000),
      p.id,
      p.kind || "custom",
      {hubUrl:p.hubUrl},
    ), ...settings };
    }
    }
  }
  if (revision < w.revision) {
    const later = w.events.slice(revision);
    if (type === "edit") {
      try {
        p = transformEdit(p, later);
      } catch (e) {
        const conflict = { id: crypto.randomUUID(), operationId: id, actor: req.auth.userId, actorName: req.auth.user.name,
          parentRevision: revision, currentRevision: w.revision, type, payload: p, reason: e.message, time: Date.now(), status: "open" };
        w.conflicts = [...(w.conflicts || []), conflict].slice(-200);
        await save({ workspaceIds: [w.id] });
        return res.status(409).json({ error: e.message, conflict, workspace: data(w) });
      }
    } else if (type === "annotation") {
      if (p.anchor?.domain !== 'reference' && later.some(event => ["edit", "batch", "load", "restore"].includes(event.type))) return res.status(409).json({ error: "Sequence changed while placing this annotation. The preview must be reviewed at the current revision.", workspace: data(w) });
    } else if (
      ["load", "restore", "removeAnnotation", "updateAnnotation", "restoreAnnotation", "analysis", "track"].includes(
        type,
      )
    )
      return res.status(409).json({
        error: "Workspace changed. Review the latest revision and retry.",
        workspace: data(w),
      });
  }
  if (type === "load") {
    const bundledDemo=p.demonstration===true;
    if(bundledDemo){
      const trusted=await demonstration();
      if(w.revision!==revision)return res.status(409).json({error:'Workspace changed while loading the demonstration. Retry.',workspace:data(w)});
      p={...trusted,manifest:{...trusted.sourceManifest,organism:trusted.organism||'Synthetic example',assemblyName:trusted.assemblyName||'Custom',representation:trusted.representation,sourceStatus:trusted.sourceStatus}};
    }
    if (
      typeof p.genome !== "string" ||
      typeof p.chrom !== "string" ||
      !Number.isInteger(p.start) ||
      p.start < 0
    )
      throw new Error("Invalid region.");
    dna(p.sequence, true);
    if (p.source === "UCSC"&&!bundledDemo) {
      let trusted;
      if (p.overview === true && !p.sequence.length) {
        const chromosome = (await chromosomes(p.genome)).find(c => c.name === p.chrom);
        if (!chromosome || p.start >= chromosome.size) throw new Error("Unknown chromosome or invalid overview position.");
        trusted = { genome: p.genome, chrom: chromosome.name, start: p.start, end: p.start, sequence: "", source: "UCSC", tracks: [], warnings: [] };
      } else trusted = await region({
        genome: p.genome,
        chrom: p.chrom,
        start: p.start,
        end: p.start + p.sequence.length,
        tracks: false,
      });
      if (w.revision !== revision)
        return res.status(409).json({
          error: "Workspace changed while loading. Retry.",
          workspace: data(w),
        });
      p = { ...trusted, ...(p.view ? { view: p.view } : {}) };
    } else if(!bundledDemo) {
      if (p.genome !== "custom") throw new Error("Imported or simulated DNA must use a custom sequence identity.");
      const simulationTracks = p.source === "SIMULATED" && Array.isArray(p.tracks) ? p.tracks.slice(0, 12).map(track => {
        if (!Array.isArray(track.features) || track.features.length > 20000 || !track.features.every(f => Number.isSafeInteger(f.start) && Number.isSafeInteger(f.end) && f.start >= p.start && f.end > f.start && f.end <= p.start + p.sequence.length)) throw new Error("Simulated evidence is outside the supplied sequence window.");
        return { ...track, source: "SIMULATED", provenance: { ...track.provenance, source: "SIMULATED" } };
      }) : [];
      p = { ...p, source: p.source === "SIMULATED" ? "SIMULATED" : "Custom sequence", tracks: simulationTracks };
    }
  }
  const event = {
    id,
    type,
    payload: p,
    userId: req.auth.userId,
    userName: req.auth.user.name,
    color: req.auth.user.color,
    time: Date.now(),
    revision: w.revision + 1,
  };
  const next = applyAction(w.state, event);
  event.inverse = inverseAction(w.state, event);
  w.state = next;
  w.events.push(event);
  w.revision++;
  w.updatedAt = event.time;
  await save({ workspaceIds: [w.id] });
  broadcast(w.id, { type: "event", event, revision: w.revision });
  res.json(req.body.compact === true ? { event, revision: w.revision } : { event, workspace: data(w) });
});
app.post("/api/workspaces/:id/undo", authorize, async (req, res) => {
  const w = workspace(req);
  try {
    const operation = prepareUndo(w.events, req.auth.userId, { redo: req.body.redo === true });
    const event = { ...operation, id: crypto.randomUUID(), userId: req.auth.userId, userName: req.auth.user.name,
      color: req.auth.user.color, time: Date.now(), revision: w.revision + 1 };
    event.inverse = inverseAction(w.state, event);
    w.state = applyAction(w.state, event); w.events.push(event); w.revision++; w.updatedAt = event.time;
    await save({ workspaceIds: [w.id] }); broadcast(w.id, { type: "event", event, revision: w.revision });
    res.json({ event, workspace: data(w) });
  } catch (error) { res.status(409).json({ error: error.message, workspace: data(w) }); }
});
}

export function installWorkspaceConflictRoutes(app,{authorize,workspace,save,data,broadcast}){
app.post("/api/workspaces/:id/conflicts/:conflictId/resolve", authorize, async (req, res) => {
  const w = workspace(req), conflict = w.conflicts?.find(c => c.id === req.params.conflictId);
  if (!conflict || conflict.status !== "open") throw new Error("Conflict is unavailable or already resolved.");
  if (req.body.revision !== w.revision) return res.status(409).json({ error: "Project changed. Review the conflict again.", workspace: data(w) });
  if (!["keep-current", "apply-reviewed"].includes(req.body.resolution)) throw new Error("Choose an explicit conflict resolution.");
  if (req.body.resolution === "apply-reviewed") {
    const p = req.body.payload;
    if (!p || !Number.isInteger(p.start) || !Number.isInteger(p.end)) throw new Error("Specify the reviewed current interval.");
    const event = { id: crypto.randomUUID(), type: "edit", payload: { start: p.start, end: p.end, sequence: dna(p.sequence, true), conflictId: conflict.id },
      userId: req.auth.userId, userName: req.auth.user.name, time: Date.now(), revision: w.revision + 1 };
    event.inverse = inverseAction(w.state, event); w.state = applyAction(w.state, event); w.events.push(event); w.revision++;
    broadcast(w.id, { type: "event", event, revision: w.revision });
  }
  conflict.status = "resolved"; conflict.resolution = req.body.resolution; conflict.resolvedBy = req.auth.userId; conflict.resolvedAt = Date.now();
  const resolution = { id: crypto.randomUUID(), type: "conflictResolution", payload: { id: conflict.id, resolution: req.body.resolution, parentRevision: conflict.parentRevision }, userId: req.auth.userId, userName: req.auth.user.name, time: Date.now(), revision: w.revision + 1 };
  w.state = applyAction(w.state, resolution); w.events.push(resolution); w.revision++;
  broadcast(w.id, { type: "event", event: resolution, revision: w.revision });
  await save({ workspaceIds: [w.id] }); res.json({ workspace: data(w) });
});
}
