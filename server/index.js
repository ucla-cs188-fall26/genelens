import express from "express";
import {apiNotFound} from './api-not-found.js';
import {optimizationExecutionContext} from '../shared/optimization-source.js';
import './runtime-lineage.js';
import {executeSolver} from './local-solver-execution.js';
import {ancestryClassifierMetadata} from './ancestry-classifier.js';
import http from "node:http";
import crypto from "node:crypto";
import path from "node:path";
import fs from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { WebSocketServer, WebSocket } from "ws";
import bcrypt from "bcryptjs";
import {trackSettings} from './track-settings.js';
import {evidenceSourceIdentity,sameEvidenceSource} from '../shared/evidence-source-identity.js';
import { db, init, save } from "./store.js";
import {
  organisms,
  demonstration,
  chromosomes,
  chromosomeOverview,
  catalog,
  trackSchema,
  region,
  search,
  trackData,
  stats,
} from "./genome.js";
import {
  initialState,
  applyAction,
  replay,
  transformEdit,
  dna,
  inverseAction,
  prepareUndo,
} from "../shared/model.js";
import { validateProjectBundle } from "../shared/import-format.js";
import { archiveWorkspaceProjection } from "../shared/archive-catalog.js";
import { prepareImportedTracks } from './import-tracks.js';
import { verifyProjectArchive } from "../shared/project-archive.js";
import {archiveSupplement} from '../shared/archive-format.js';
import {projectImportBody} from './project-import-body.js';
import { discoverGuides, primerCandidates } from "./optimization.js";
import {
  startTraining,
  validateTraining,
  validateGeneration,
  cancelTraining,
  progress,
  generate,
  checkpointDirectory,
} from "./training.js";
import { runResearch, cancelResearch, researchArtifacts, artifactPath } from "./research.js";
import {runPretrainedRecorded} from './pretrained-run.js';
import { stopAllPython } from "./python.js";
import { alphaFoldConfig, lookupAlphaFold, submitAlphaFoldJob, pollAlphaFoldJob, cancelAlphaFoldJob } from "./alphafold.js";
import { submitProteinSearch, pollProteinSearch } from "./protein-similarity.js";
import { dispatchComputation, reconcileComputationJob, installComputationPolicyRoutes } from './computation-policy.js';
import { observeJobStatus } from './job-history.js';
import { observeProviderReplay } from './provider-replay.js';
import { lookupAlphaFoldCoordinates } from './structure-files.js';
import { retrieveStructureEvidence } from './structure-evidence.js';
import {recordStructureCorrespondence} from './structure-correspondence.js';
import { createAutomaticPolicyService } from './automatic-policy-service.js';
await init();
const recoveredRemoteSubmission = new Set();
// A restart must not blindly resubmit a request that the remote GPU may have accepted.
for (const w of Object.values(db.workspaces)) {
  for(const run of w.computationRuns || []) {
    if(['reserved','running'].includes(run.status)) {
      recoveredRemoteSubmission.add(w.id);
      run.status='unknown';run.updatedAt=Date.now();
      run.error='Server restarted before this computation acknowledged a result. Its original request identity is retained; reconcile recorded/provider outputs before starting another job.';
      observeJobStatus(run,{source:'restart-recovery'});
    }
  }
  for (const job of w.alphafoldJobs || []) {
    if (job.status === "submitting") {
      recoveredRemoteSubmission.add(w.id);
      job.status = "failed";
      job.error = "BioLens restarted during submission. The job may have reached the backend; check it before retrying.";
      job.updatedAt = Date.now();
      observeProviderReplay(w,job,{source:'restart-recovery'});
    }
  }
  for (const job of w.proteinSearchJobs || []) {
    if (job.status === "submitting") {
      recoveredRemoteSubmission.add(w.id);
      job.status = "failed";
      job.error = "BioLens restarted during protein search submission. Check the remote service before retrying.";
      job.updatedAt = Date.now();
      observeProviderReplay(w,job,{source:'restart-recovery'});
    }
  }
}
if (recoveredRemoteSubmission.size) await save({ workspaceIds: [...recoveredRemoteSubmission] });
const app = express(),
  server = http.createServer(app),
  wss = new WebSocketServer({ noServer: true, maxPayload: 20000 }),
  peers = new Map(),
  rates = new Map();
const port = Number(process.env.PORT || 3001),
  host = process.env.HOST || "127.0.0.1";
app.disable("x-powered-by");
// Larger bodies are authorized and parsed only on the project-import endpoint.
app.use(projectImportBody(authorize));
app.use(express.json({ limit: "12mb" }));
const allowedOrigin = (origin) =>
  !origin ||
  [
    process.env.PUBLIC_ORIGIN,
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
    "http://localhost:5173",
    "http://127.0.0.1:5173",
  ]
    .filter(Boolean)
    .includes(origin);
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  if (!allowedOrigin(req.headers.origin))
    return res.status(403).json({ error: "Origin not allowed." });
  if (req.path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store");
  next();
});
function session(req) {
  const match = (req.headers.cookie || "").match(
      /(?:^|;\s*)biolens=([a-f0-9]{64})/,
    ),
    s = match && db.sessions[match[1]];
  return s && s.expires > Date.now() && db.users[s.userId]
    ? { ...s, token: match[1], user: db.users[s.userId] }
    : null;
}
function publicUser(u) {
  return { id: u.id, name: u.name, color: u.color, guest: u.guest };
}
function authorize(req, res, next) {
  const s = session(req);
  if (!s)
    return res.status(401).json({ error: "Sign in to open this workspace." });
  req.auth = s;
  next();
}
function limited(req, res, next) {
  const k = req.ip + ":" + req.path,
    n = rates.get(k) || { time: Date.now(), count: 0 };
  if (Date.now() - n.time > 60000) {
    n.time = Date.now();
    n.count = 0;
  }
  n.count++;
  rates.set(k, n);
  if (n.count > 30)
    return res
      .status(429)
      .json({ error: "Too many requests. Try again shortly." });
  next();
}
function workspace(req) {
  const w = db.workspaces[req.params.id];
  if (!w || !w.members.includes(req.auth.userId)) {
    const e = new Error("Workspace not found.");
    e.status = 404;
    throw e;
  }
  if (req.method !== "GET" && w.owner !== req.auth.userId && w.roles?.[req.auth.userId] === "viewer" && !req.path.endsWith("/copy")) {
    const error = new Error("This project is read-only. Create your own copy to edit."); error.status = 403; throw error;
  }
  return w;
}
async function issueSession(res, u) {
  const token = crypto.randomBytes(32).toString("hex");
  db.sessions[token] = { userId: u.id, expires: Date.now() + 30 * 86400000 };
  res.cookie("biolens", token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.COOKIE_SECURE === "1",
    maxAge: 30 * 86400000,
    path: "/",
  });
  await save({ auth: true });
}
function createUser(name, guest = true) {
  const u = {
    id: crypto.randomUUID(),
    name: name.slice(0, 60),
    color: ["#66dfb1", "#ad9cfa", "#f6b96b", "#6bbdf7"][
      Object.keys(db.users).length % 4
    ],
    guest,
  };
  db.users[u.id] = u;
  return u;
}
function newWorkspace(u, name = "Untitled genome") {
  const id = crypto.randomUUID(),
    initial = { ...initialState(), name };
  const w = {
    id,
    owner: u.id,
    members: [u.id],
    roles: { [u.id]: "owner" },
    initial,
    state: structuredClone(initial),
    events: [],
    revision: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    invite: null,
  };
  db.workspaces[id] = w;
  return w;
}
function summary(w) {
  return {
    id: w.id,
    name: w.state.name,
    revision: w.revision,
    updatedAt: w.updatedAt,
    owner: w.owner,
    members: w.members.length,
  };
}
function data(w) {
  return {
    ...w,
    invite: undefined,
    members: w.members.map((id) => publicUser(db.users[id])),
  };
}
app.get("/api/health", (req, res) => res.json({ status: "ok", cache: stats }));
app.get("/api/auth/me", (req, res) => {
  const s = session(req);
  res.json({ user: s ? publicUser(s.user) : null });
});
app.post("/api/auth/guest", limited, async (req, res) => {
  let s = session(req);
  if (s) return res.json({ user: publicUser(s.user) });
  const u = createUser("Researcher " + (Object.keys(db.users).length + 1));
  await issueSession(res, u);
  res.json({ user: publicUser(u) });
});
app.post("/api/auth/register", limited, async (req, res) => {
  const { email, password, name } = req.body;
  if (
    typeof email !== "string" ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    email.length > 254 ||
    typeof password !== "string" ||
    password.length < 10 ||
    password.length > 100 ||
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 60
  )
    return res.status(400).json({
      error: "Use a valid email, name, and a password of 10–100 characters.",
    });
  const normalized = email.toLowerCase();
  if (Object.values(db.users).some((u) => u.email === normalized))
    return res
      .status(409)
      .json({ error: "An account with this email already exists." });
  const s = session(req),
    u = s?.user.guest ? s.user : createUser(name, false);
  u.name = name;
  u.guest = false;
  u.email = normalized;
  u.passwordHash = await bcrypt.hash(password, 12);
  await issueSession(res, u);
  res.json({ user: publicUser(u) });
});
app.post("/api/auth/login", limited, async (req, res) => {
  const { email, password } = req.body;
  const u = Object.values(db.users).find(
    (u) => u.email === String(email).toLowerCase(),
  );
  if (
    typeof password !== "string" ||
    password.length > 100 ||
    !u ||
    !(await bcrypt.compare(password, u.passwordHash || ""))
  )
    return res.status(401).json({ error: "Email or password is incorrect." });
  await issueSession(res, u);
  res.json({ user: publicUser(u) });
});
app.post("/api/auth/logout", async (req, res) => {
  const s = session(req);
  if (s) {
    delete db.sessions[s.token];
    for (const peer of peers.values())
      if (peer.token === s.token) peer.socket.close(4001, "Signed out");
    await save({ auth: true });
  }
  res.clearCookie("biolens", { path: "/" });
  res.json({ ok: true });
});
app.get("/api/workspaces", authorize, (req, res) =>
  res.json(
    Object.values(db.workspaces)
      .filter((w) => w.members.includes(req.auth.userId))
      .map(summary)
      .sort((a, b) => b.updatedAt - a.updatedAt),
  ),
);
app.post("/api/workspaces", authorize, async (req, res) => {
  const name =
    typeof req.body.name === "string"
      ? req.body.name.trim().slice(0, 120)
      : "Untitled genome";
  const w = newWorkspace(req.auth.user, name || "Untitled genome");
  await save({ workspaceIds: [w.id] });
  res.status(201).json(data(w));
});
app.get("/api/workspaces/:id", authorize, (req, res) =>
  res.json(data(workspace(req))),
);
app.post("/api/workspaces/:id/invite", authorize, async (req, res) => {
  const w = workspace(req);
  if (w.owner !== req.auth.userId)
    return res
      .status(403)
      .json({ error: "Only the owner can create invitations." });
  w.invite = crypto.randomBytes(24).toString("hex");
  w.inviteRole = req.body.role === "viewer" ? "viewer" : "editor";
  await save({ workspaceIds: [w.id] });
  res.json({ invite: w.invite });
});
app.post("/api/join", authorize, limited, async (req, res) => {
  const w = Object.values(db.workspaces).find(
    (w) => w.invite && w.invite === req.body.invite,
  );
  if (!w)
    return res
      .status(404)
      .json({ error: "Invitation is invalid or was replaced." });
  if (!w.members.includes(req.auth.userId)) { w.members.push(req.auth.userId); w.roles = { ...(w.roles || {}), [req.auth.userId]: w.inviteRole || "editor" }; }
  await save({ workspaceIds: [w.id] });
  broadcast(w.id, {
    type: "members",
    members: w.members.map((id) => publicUser(db.users[id])),
  });
  res.json(data(w));
});
function broadcast(id, message) {
  for (const p of peers.values())
    if (p.workspaceId === id && p.socket.readyState === WebSocket.OPEN)
      p.socket.send(JSON.stringify(message));
}
function presence(id) {
  return [...peers.values()]
    .filter((p) => p.workspaceId === id)
    .map((p) => ({
      connectionId: p.id,
      user: publicUser(db.users[p.userId]),
      cursor: p.cursor,
    }));
}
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
app.post("/api/workspaces/:id/import-tracks", authorize, async (req, res) => {
  const w = workspace(req);
  if (req.body.revision !== w.revision) return res.status(409).json({ error: "Workspace changed. Preview this import again.", workspace: data(w) });
  const prepared = await prepareImportedTracks({request:req.body,workspace:w,readContigs:chromosomes,datasetId:crypto.randomUUID()});
  if(workspace(req)!==w)throw Object.assign(new Error('Workspace changed while validating import.'),{status:409});
  if (req.body.revision !== w.revision) return res.status(409).json({ error: "Workspace changed while validating the import. Preview it again.", workspace: data(w) });
  const event = { id: crypto.randomUUID(), type: "batch", payload: {actions:prepared.tracks.map(track=>({type:'track',payload:track}))}, userId: req.auth.userId, userName: req.auth.user.name, time: Date.now(), revision: w.revision + 1 };
  event.inverse = inverseAction(w.state,event);
  w.state = applyAction(w.state, event); w.events.push(event); w.revision++; w.updatedAt = event.time;
  await save({ workspaceIds: [w.id] }); broadcast(w.id, { type: "event", event, revision: w.revision }); res.json({ workspace: data(w) });
});
app.post("/api/workspaces/import", authorize, async (req, res) => {
  const bundle = validateProjectBundle(req.body), source = archiveWorkspaceProjection(bundle);
  await verifyProjectArchive(bundle);
  const imported = { ...initialState(), ...structuredClone(source.state) };
  const importedInitial = { ...initialState(), ...structuredClone(source.initial || imported) };
  const importedEvents = Array.isArray(source.events) ? structuredClone(source.events) : [];
  let historical = structuredClone(importedInitial);
  for (const event of importedEvents) {
    // Inverse metadata is derived from the imported operation history, never trusted from the file.
    event.inverse = inverseAction(historical, event);
    historical = applyAction(historical, event);
  }
  // Replay only local data; external provider jobs are never restarted by import.
  if (importedEvents.length) {
    const restored = JSON.parse(JSON.stringify(historical));
    for (const field of new Set([...Object.keys(restored), ...Object.keys(imported)]))
      if (!isDeepStrictEqual(restored[field], imported[field])) throw new Error(`Project history does not match the exported ${field}.`);
  }
  const w = newWorkspace(req.auth.user, `${imported.name || "Project"} · imported`);
  w.initial = importedInitial; w.events = importedEvents;
  w.state = imported; w.revision = w.events.length; w.importedFrom = { project: source.id, revision: source.revision, importedAt: Date.now() };
  // Inert provenance only: do not restore executable policies, jobs, or reservations.
  if (bundle.archive) w.archivedSnapshots = structuredClone(bundle.archive);
  const structures=archiveSupplement(bundle,'structureEvidence');
  if(Array.isArray(structures)&&structures.length<=32&&Buffer.byteLength(JSON.stringify(structures))<=8_000_000)w.structureEvidence=structuredClone(structures);
  await save({ workspaceIds: [w.id] }); res.status(201).json(data(w));
});
app.post("/api/workspaces/:id/copy", authorize, async (req, res) => {
  const source = workspace(req), w = newWorkspace(req.auth.user, `${source.state.name} · my copy`);
  w.initial = { ...structuredClone(source.state), name: w.state.name, versionBookmarks: [] }; w.state = structuredClone(w.initial);
  w.parentProject = { id: source.id, revision: source.revision }; await save({ workspaceIds: [w.id] }); res.status(201).json(data(w));
});
app.post("/api/workspaces/:id/research/:runId/cancel", authorize, async (req, res) => {
  const w = workspace(req); res.json(await cancelResearch(w.id, req.params.runId));
});
app.post("/api/workspaces/:id/research/:kind", authorize, limited, async (req, res) => {
  const w = workspace(req);
  res.json(await dispatchComputation({workspace:w,userId:req.auth.userId,action:'research',provider:'local-research',input:{kind:req.params.kind,input:req.body.input},authorization:{...req.body.computation,requestId:req.body.runId},persist:()=>save({workspaceIds:[w.id]}),execute:()=>runResearch(req.params.kind,req.body.input,{workspaceId:w.id,runId:req.body.runId})}));
});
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
app.get("/api/organisms", (req, res) => res.json(organisms));
const automaticPolicyService=createAutomaticPolicyService({getUser:id=>db.users[id],config:alphaFoldConfig,submitAlphaFold:submitAlphaFoldJob,validateTraining,validateGeneration,persist:id=>save({workspaceIds:[id]}),
  submitProtein:(w,body,userId,persist)=>{
    const activeCount=Object.values(db.workspaces).reduce((count,item)=>count+(item.proteinSearchJobs||[]).filter(job=>!['completed','failed'].includes(job.status)).length,0);
    if(activeCount>=30)throw Object.assign(new Error('Thirty protein searches are already active on this server.'),{status:429});
    return submitProteinSearch(w,body,userId,persist);
  },solve:executeSolver,research:runResearch,generate:async(w,user,model,input)=>{
    const recordedInput=structuredClone(input);
    const result=await generate(w.id,model,input);await recordModelEvent(w,user,'generation',{...result,modelId:model.id,input:recordedInput});return result;
  },train:async(w,user,input)=>{
  const created=await startTraining(w.id,input,completed=>recordModelEvent(w,user,'training',completed),update=>{if(reconcileComputationJob(w,update))save({workspaceIds:[w.id]}).catch(error=>console.error('Could not persist automatic training progress:',error.message));});
  await recordModelEvent(w,user,'training',{...created,status:'loading'});return {...created,status:'loading'};
}});
installComputationPolicyRoutes(app, { authorize, workspace, persist: id => save({workspaceIds:[id]}),createAutomatic:(w,userId,body)=>automaticPolicyService.arm(w,userId,body) });
app.get("/api/alphafold/config", authorize, (req, res) => res.json(alphaFoldConfig()));
app.get("/api/alphafold/database/:accession", authorize, limited, async (req, res) =>
  res.json(await lookupAlphaFold(req.params.accession)),
);
app.get('/api/alphafold/database/:accession/structure',authorize,limited,async(req,res)=>res.json(await lookupAlphaFoldCoordinates(req.params.accession,req.query.entryId)));
app.get('/api/workspaces/:id/structure-evidence',authorize,(req,res)=>res.json(workspace(req).structureEvidence||[]));
app.get('/api/workspaces/:id/structure-correspondences',authorize,(req,res)=>res.json(workspace(req).structureCorrespondences||[]));
app.post('/api/workspaces/:id/structure-correspondences',authorize,limited,async(req,res)=>{const w=workspace(req);res.json(await recordStructureCorrespondence(w,req.body,()=>save({workspaceIds:[w.id]})));});
app.post('/api/workspaces/:id/structure-evidence',authorize,limited,async(req,res)=>{
  const w=workspace(req);res.json(await retrieveStructureEvidence(w,req.body,()=>save({workspaceIds:[w.id]})));
});
app.get("/api/workspaces/:id/alphafold/jobs", authorize, (req, res) =>
  res.json(workspace(req).alphafoldJobs || []),
);
app.post("/api/workspaces/:id/alphafold/jobs", authorize, limited, async (req, res) => {
  const w = workspace(req), persist = () => save({workspaceIds:[w.id]});
  res.status(202).json(await dispatchComputation({workspace:w,userId:req.auth.userId,action:'alphafold3',provider:'configured-af3',input:{input:req.body.input,providerIdentity:alphaFoldConfig().providerIdentity},authorization:req.body.computation,persist,
    execute:()=>submitAlphaFoldJob(w,req.body,req.auth.userId,persist)}));
});
app.get("/api/workspaces/:id/alphafold/jobs/:jobId", authorize, limited, async (req, res) => {
  const w=workspace(req), job=await pollAlphaFoldJob(w,req.params.jobId,()=>save({workspaceIds:[w.id]}));
  if(reconcileComputationJob(w,job)) await save({workspaceIds:[w.id]}); res.json(job);
});
app.post('/api/workspaces/:id/alphafold/jobs/:jobId/cancel',authorize,limited,async(req,res)=>{
  const w=workspace(req),job=w.alphafoldJobs?.find(item=>item.id===req.params.jobId);
  if(!job)return res.status(404).json({error:'AlphaFold job not found.'});
  if(job.userId!==req.auth.userId&&w.owner!==req.auth.userId)return res.status(403).json({error:'Only the submitter or workspace owner can cancel this job.'});
  const persist=async()=>{reconcileComputationJob(w,job);await save({workspaceIds:[w.id]});};
  res.json(await cancelAlphaFoldJob(w,job.id,persist));
});
app.get("/api/workspaces/:id/alphafold/similarity", authorize, (req, res) =>
  res.json(workspace(req).proteinSearchJobs || []),
);
app.post("/api/workspaces/:id/alphafold/similarity", authorize, limited, async (req, res) => {
  const w = workspace(req);
  const activeCount = Object.values(db.workspaces).reduce((count, item) =>
    count + (item.proteinSearchJobs || []).filter(job => !["completed", "failed"].includes(job.status)).length, 0);
  if (activeCount >= 30) return res.status(429).json({ error: "Thirty protein searches are already active on this server. Wait for existing jobs to finish." });
  const persist=()=>save({workspaceIds:[w.id]});
  res.status(202).json(await dispatchComputation({workspace:w,userId:req.auth.userId,action:'protein-similarity',provider:'embl-ebi-blastp',input:{sequence:req.body.sequence,email:req.body.email},authorization:req.body.computation,persist,
    execute:()=>submitProteinSearch(w,req.body,req.auth.userId,persist)}));
});
app.get("/api/workspaces/:id/alphafold/similarity/:jobId", authorize, limited, async (req, res) => {
  const w=workspace(req), job=await pollProteinSearch(w,req.params.jobId,()=>save({workspaceIds:[w.id]}));
  if(reconcileComputationJob(w,job)) await save({workspaceIds:[w.id]}); res.json(job);
});
app.get("/api/research/artifacts", authorize, async (req, res) =>
  res.json(await researchArtifacts()),
);
app.get("/api/research/artifacts/:file", authorize, async (req, res) =>
  res.sendFile(await artifactPath(req.params.file)),
);
app.get("/api/research/artifact-sets/:set/:file", authorize, async (req, res) =>
  res.sendFile(await artifactPath(req.params.file,req.params.set)),
);
app.post("/api/research/:kind", authorize, limited, async (req, res) =>
  res.json(await runResearch(req.params.kind, req.body)),
);
async function recordModelEvent(w, user, type, payload) {
  if (type === 'training') reconcileComputationJob(w, payload);
  const event = {
    id: crypto.randomUUID(),
    type,
    payload,
    userId: user.id,
    userName: user.name,
    color: user.color,
    time: Date.now(),
    revision: w.revision + 1,
  };
  w.state = applyAction(w.state, event);
  w.events.push(event);
  w.revision++;
  w.updatedAt = event.time;
  await save({ workspaceIds: [w.id] });
  broadcast(w.id, { type: "event", event, revision: w.revision });
}
app.get("/api/workspaces/:id/models", authorize, async (req, res) => {
  const w=workspace(req), models=progress(w.state.models || []);
  let changed=false; for(const model of models) changed=reconcileComputationJob(w,model)||changed;
  if(changed) await save({workspaceIds:[w.id]}); res.json(models);
});
app.post('/api/workspaces/:id/models/:modelId/cancel',authorize,limited,async(req,res)=>{
  const w=workspace(req),run=w.computationRuns?.find(item=>item.action==='training'&&item.jobId===req.params.modelId);
  const model=w.state.models?.find(item=>item.id===req.params.modelId);
  if(!model)return res.status(404).json({error:'Training job not found.'});
  if(w.owner!==req.auth.userId&&run?.userId!==req.auth.userId)return res.status(403).json({error:'Only the submitter or workspace owner can cancel this job.'});
  if(['complete','completed','failed','cancelled','interrupted'].includes(model.status))return res.json(model);
  res.json(await cancelTraining(w.id,model.id,job=>recordModelEvent(w,req.auth.user,'training',structuredClone(job))));
});
app.post("/api/workspaces/:id/train", authorize, limited, async (req, res) => {
  const w = workspace(req),
    user = req.auth.user;
  const {computation,...input}=req.body;
  const job = await dispatchComputation({workspace:w,userId:req.auth.userId,action:'training',provider:'local-training',input,authorization:computation,persist:()=>save({workspaceIds:[w.id]}),execute:async()=>{
    const created=await startTraining(w.id,input,completed=>recordModelEvent(w,user,'training',completed),update=>{
      if(reconcileComputationJob(w,update))save({workspaceIds:[w.id]}).catch(error=>console.error('Could not persist training progress:',error.message));
    });
    await recordModelEvent(w,user,'training',{...created,status:'loading'}); return {...created,status:'loading'};
  }});
  res.status(202).json(job);
});
app.post("/api/workspaces/:id/pretrained-generate", authorize, limited, async (req, res) => {
  const w = workspace(req);
  res.json(await runPretrainedRecorded({workspace:w,user:req.auth.user,body:req.body,persist:()=>save({workspaceIds:[w.id]}),broadcast:message=>broadcast(w.id,message)}));
});
app.post(
  "/api/workspaces/:id/generate",
  authorize,
  limited,
  async (req, res) => {
    const w = workspace(req),
      model = progress(w.state.models || []).find(
        (m) => m.id === req.body.modelId,
      );
    if (!model) throw new Error("Training run not found.");
    const {computation,...input}=req.body;
    const result = await dispatchComputation({workspace:w,userId:req.auth.userId,action:'generation',provider:'local-generation',input,authorization:computation,persist:()=>save({workspaceIds:[w.id]}),execute:async()=>{
      const recordedInput=structuredClone(input),generated=await generate(w.id,model,input);
      await recordModelEvent(w,req.auth.user,'generation',{...generated,modelId:model.id,input:recordedInput});return generated;
    }});
    res.json(result);
  },
);
app.get(
  "/api/workspaces/:id/models/:modelId/:file",
  authorize,
  async (req, res) => {
    const w = workspace(req),
      model = (w.state.models || []).find((m) => m.id === req.params.modelId);
    if (
      !model ||
      ![
        "adapter_model.safetensors",
        "adapter_config.json",
        "metrics.json",
        "dataset.json",
      ].includes(req.params.file)
    )
      return res.status(404).json({ error: "Artifact not found." });
    res.download(
      path.join(checkpointDirectory(w.id, model.id), req.params.file),
    );
  },
);
app.get("/api/genome/:genome/chromosomes", async (req, res) =>
  res.json(await chromosomes(req.params.genome)),
);
app.get('/api/demo',async(req,res)=>res.json(await demonstration()));
app.get("/api/genome/:genome/chromosome-overview",async(req,res)=>
  res.json(await chromosomeOverview(req.params.genome,req.query.chrom)),
);
app.get("/api/genome/:genome/tracks", async (req, res) =>
  res.json(await catalog(req.params.genome, {hubUrl:req.query.hubUrl})),
);
app.get("/api/genome/:genome/schema", async (req,res) =>
  res.json(await trackSchema(req.params.genome,req.query.id,{hubUrl:req.query.hubUrl})),
);
app.get("/api/genome/:genome/search", async (req, res) =>
  res.json(await search(req.params.genome, req.query.q)),
);
app.get("/api/region", async (req, res) =>
  res.json(
    await region({ ...req.query, tracks: req.query.tracks !== "false" }),
  ),
);
app.get("/api/track", async (req, res) => {
  const { genome, chrom, id, kind } = req.query,
    start = Number(req.query.start),
    end = Number(req.query.end);
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end <= start ||
    end > 5000000000
  )
    throw Object.assign(new Error("Track coordinates must be safe integers with 0 <= start < end <= 5,000,000,000."), {status:400});
  res.json(await trackData(genome, chrom, start, end, id, kind, {hubUrl:req.query.hubUrl}));
});
app.post("/api/guides", authorize, (req, res) =>
  res.json(
    discoverGuides(
      req.body.sequence,
      req.body.offset,
      req.body.target,
      req.body.chrom,
    ),
  ),
);
app.post("/api/primers", authorize, (req, res) =>
  res.json(primerCandidates(req.body)),
);
app.post("/api/optimize/:kind", authorize, limited, async (req, res) => {
  const {computation,...input}=req.body;
  if(!computation?.workspaceId){
    if(computation?.trigger && computation.trigger!=='user') throw Object.assign(new Error('Policy computation requires an owning workspace.'),{status:400});
    return res.json(await executeSolver(req.params.kind,input));
  }
  const contextReq=Object.create(req);contextReq.params={id:computation.workspaceId};
  const w=workspace(contextReq);
  const context=optimizationExecutionContext(w.state);
  res.json(await dispatchComputation({workspace:w,userId:req.auth.userId,action:'optimization',provider:'local-optimizer',input:{kind:req.params.kind,input},context,invocation:computation.invocation,dispatchContext:context,authorization:computation,persist:()=>save({workspaceIds:[w.id]}),execute:()=>executeSolver(req.params.kind,input)}));
});
app.get('/api/ancestry/classifier', authorize, async (req,res) => {
  try { res.json(await ancestryClassifierMetadata()); }
  catch { res.status(503).json({status:'unavailable',message:'The validated local ancestry classifier bundle is unavailable. No ancestry estimate was made.'}); }
});
server.on("upgrade", (req, socket, head) => {
  const s = session(req);
  let url;
  try {
    url = new URL(req.url, "http://localhost");
  } catch {
    socket.destroy();
    return;
  }
  const w = db.workspaces[url.searchParams.get("workspace")];
  if (
    url.pathname !== "/socket" ||
    !allowedOrigin(req.headers.origin) ||
    !s ||
    !w?.members.includes(s.userId)
  ) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    const id = crypto.randomUUID(),
      peer = {
        id,
        socket: ws,
        userId: s.userId,
        token: s.token,
        workspaceId: w.id,
        cursor: null,
        alive: true,
      };
    peers.set(id, peer);
    ws.send(JSON.stringify({ type: "sync", workspace: data(w) }));
    broadcast(w.id, { type: "presence", peers: presence(w.id) });
    ws.on("pong", () => (peer.alive = true));
    let lastCursor = 0;
    ws.on("message", (raw) => {
      try {
        const m = JSON.parse(raw);
        if (m.type === "cursor" && Date.now() - lastCursor > 50) {
          lastCursor = Date.now();
          const pos = Number(m.position);
          if (
            Number.isFinite(pos) &&
            pos >= 0 &&
            pos <= w.state.sequence.length
          ) {
            peer.cursor = pos;
            broadcast(w.id, { type: "presence", peers: presence(w.id) });
          }
        }
      } catch {}
    });
    ws.on("close", () => {
      peers.delete(id);
      broadcast(w.id, { type: "presence", peers: presence(w.id) });
    });
  });
});
const heartbeat = setInterval(() => {
  for (const p of peers.values()) {
    if (
      !db.sessions[p.token] ||
      db.sessions[p.token].expires < Date.now() ||
      !p.alive
    ) {
      p.socket.terminate();
      continue;
    }
    p.alive = false;
    p.socket.ping();
  }
  for (const [k, v] of rates) if (Date.now() - v.time > 120000) rates.delete(k);
}, 20000);
heartbeat.unref();
app.use(apiNotFound);
const dist = path.resolve("dist");
try {
  await fs.access(path.join(dist, "index.html"));
  app.use(express.static(dist));
  app.get("/{*splat}", (req, res) =>
    res.sendFile(path.join(dist, "index.html")),
  );
} catch {}
app.use((err, req, res, next) => {
  console.error(req.path, err.message);
  res
    .status(err.status || 400)
    .json({ error: err.message || "Request failed." });
});
server.listen(port, host, () => {
  console.log(`BioLens server listening on http://${host}:${server.address().port}`);
  // Recover only durable, explicitly armed activations. Unknown prior dispatches
  // retain their request identity and never acquire a fresh reservation.
  for(const w of Object.values(db.workspaces))automaticPolicyService.recover(w).catch(error=>console.error('Automatic policy recovery failed:',error.message));
});
for (const sig of ["SIGTERM", "SIGINT"])
  process.on(sig, async () => {
    for (const p of peers.values()) p.socket.close();
    // Drain captured saves/retry failed scopes without serializing unrelated projects.
    await save({});
    await stopAllPython();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
  });
