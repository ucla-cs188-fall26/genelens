import express from "express";
import {apiNotFound} from './api-not-found.js';
import {installGenomeReferenceRoutes} from './genome-reference-routes.js';
import {installDesignToolRoutes} from './design-tool-routes.js';
import {installAuthRoutes} from './auth-routes.js';
import {installStructureRoutes} from './structure-routes.js';
import {installModelRoutes} from './model-routes.js';
import {installWorkspaceMutationRoutes,installWorkspaceConflictRoutes} from './workspace-mutation-routes.js';
import {installWorkspaceResearchRoutes,installResearchArtifactRoutes} from './research-routes.js';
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
import { db, init, save, transactAuth } from "./store.js";
import {createAuthSessionService} from './auth-session-service.js';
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
  inverseAction,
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
async function issueSession(res, token) {
  // Called only after the shared persistence barrier publishes committed auth.
  res.cookie("biolens", token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.COOKIE_SECURE === "1",
    maxAge: 30 * 86400000,
    path: "/",
  });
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
const authSessions=createAuthSessionService({transactAuth});
installAuthRoutes(app,{limited,session,publicUser,issueSession,getDatabase:()=>db,bcrypt,peers,authSessions});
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
installWorkspaceMutationRoutes(app,{authorize,workspace,save,data,broadcast,catalog,trackData,chromosomes,region,demonstration});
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
installWorkspaceResearchRoutes(app,{authorize,limited,workspace,cancelResearch,dispatchComputation,save,runResearch});
installWorkspaceConflictRoutes(app,{authorize,workspace,save,data,broadcast});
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
installStructureRoutes(app,{authorize,limited,workspace,alphaFoldConfig,lookupAlphaFold,lookupAlphaFoldCoordinates,recordStructureCorrespondence,retrieveStructureEvidence,dispatchComputation,submitAlphaFoldJob,pollAlphaFoldJob,reconcileComputationJob,save,cancelAlphaFoldJob,submitProteinSearch,pollProteinSearch,getDatabase:()=>db});
installResearchArtifactRoutes(app,{authorize,limited,researchArtifacts,artifactPath,runResearch});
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
installModelRoutes(app,{authorize,limited,workspace,progress,reconcileComputationJob,save,cancelTraining,recordModelEvent,dispatchComputation,startTraining,runPretrainedRecorded,broadcast,generate,checkpointDirectory});
installGenomeReferenceRoutes(app, {chromosomes, demonstration, chromosomeOverview, catalog, trackSchema, search, region, trackData});
installDesignToolRoutes(app,{authorize,limited,discoverGuides,primerCandidates,executeSolver,workspace,optimizationExecutionContext,dispatchComputation,save});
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
