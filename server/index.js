import {publishOwnedEventNotice} from '../shared/owned-event-notice.js';
import express from "express";
import compression from "compression";
import {createSocketLifecycleDiagnostic} from './socket-lifecycle-diagnostic.js';
import {createServerShutdown} from './server-shutdown.js';
import {createHttpRequestPolicy} from './http-request-policy.js';
import {startWorkspacePeerHeartbeat} from './workspace-peer-heartbeat.js';
import {apiNotFound} from './api-not-found.js';
import {installGenomeReferenceRoutes} from './genome-reference-routes.js';
import {installDeployWebhook} from './deploy-webhook.js';
import {installDesignToolRoutes} from './design-tool-routes.js';
import {installAuthRoutes} from './auth-routes.js';
import {installStructureRoutes} from './structure-routes.js';
import {installModelRoutes} from './model-routes.js';
import {createWorkspaceModelEventRecorder} from './workspace-model-events.js';
import {installWorkspaceCollectionRoutes,installWorkspaceImportRoutes} from './workspace-document-routes.js';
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
import { WebSocketServer, WebSocket } from "ws";
import bcrypt from "bcryptjs";
import { db, init, save, transactAuth,transactInvitation,transactRecoveryMetadata, indexWorkspaceHistory,getCommittedDescriptor,listCommittedDescriptors,readCommittedWorkspace } from "./store.js";
import {installGenerationRecoveryRoutes} from './generation-recovery-routes.js';
import {publicGenerationWorkspace} from './generation-recovery-contract.js';
import {workspaceSummary,publicWorkspaceMembers} from './workspace-summary.js';
import {createWorkspaceDurableReads} from './workspace-durable-reads.js';
import {installWorkspaceSocket} from './workspace-socket.js';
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
  warmLocalAnnotations,
} from "./genome.js";
import {
  initialState,
  applyAction,
} from "../shared/model.js";
import { prepareImportedTracks } from './import-tracks.js';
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
  waitForTrainingCompletion,
} from "./training.js";
import { runResearch, cancelResearch, researchArtifacts, artifactPath } from "./research.js";
import {runPretrainedRecorded} from './pretrained-run.js';
import { stopAllPythonAndWait } from "./python.js";
import { alphaFoldConfig, lookupAlphaFold, submitAlphaFoldJob, pollAlphaFoldJob, cancelAlphaFoldJob } from "./alphafold.js";
import { submitProteinSearch, pollProteinSearch } from "./protein-similarity.js";
import { dispatchComputation, reconcileComputationJob, installComputationPolicyRoutes } from './computation-policy.js';
import { observeJobStatus } from './job-history.js';
import { observeProviderReplay } from './provider-replay.js';
import { lookupAlphaFoldCoordinates } from './structure-files.js';
import { retrieveStructureEvidence } from './structure-evidence.js';
import {recordStructureCorrespondence} from './structure-correspondence.js';
import { createAutomaticPolicyService } from './automatic-policy-service.js';
import {recoverRemoteSubmissions} from './recover-remote-submissions.js';
import {createWorkspaceRequestAccess} from './workspace-request-access.js';
import {markStartupStage} from './startup-diagnostic.js';
markStartupStage('init-begin');
await init();
markStartupStage('init-end');
markStartupStage('recovery-begin');
await recoverRemoteSubmissions({db,save,observeJobStatus,observeProviderReplay});
markStartupStage('recovery-end');
const app = express(),
  server = http.createServer(app),
  wss = new WebSocketServer({ noServer: true, maxPayload: 20000 }),
  peers = new Map(),
  rates = new Map();
// Separate diagnostic authority only; default creates no observer or clock read.
const socketDiagnostic=process.env.BIOLENS_SERVER_SOCKET_DIAGNOSTIC==='1'?createSocketLifecycleDiagnostic(server,{enabled:true}):null;
if(socketDiagnostic)process.once('exit',()=>socketDiagnostic.finish('process-exit'));
const port = Number(process.env.PORT || 3001),
  host = process.env.HOST || "127.0.0.1";
const startupRecoveries=new Set();
const shutdown=createServerShutdown({server,peers,save,stopWorkers:stopAllPythonAndWait,clearHeartbeat:()=>clearInterval(heartbeat),drainBackground:async()=>{await Promise.all([...startupRecoveries]);await automaticPolicyService.wait();await waitForTrainingCompletion();}});
app.use(shutdown.admission);
const {session,authorize,workspace}=createWorkspaceRequestAccess({getDatabase:()=>db});
app.disable("x-powered-by");
if (process.env.TRUST_PROXY) app.set("trust proxy", process.env.TRUST_PROXY);
// Gene overviews and the app bundle compress to under a third of their size.
// Evidence progress streams (per-base signal pages are several MB of JSON each)
// compress too; their writer flushes after every frame so pages still arrive
// as written.
const ndjson=res=>String(res.getHeader('content-type')||'').includes('ndjson');
app.use(compression({filter:(req,res)=>!ndjson(res)&&compression.filter(req,res)}));
app.use(compression({level:1,filter:(req,res)=>ndjson(res)}));
installDeployWebhook(app);
// Larger bodies are authorized and parsed only on the project-import endpoint.
app.use(projectImportBody(authorize));
app.use(express.json({ limit: "12mb" }));
const {allowedOrigin,securityHeaders,limited,issueSession}=createHttpRequestPolicy({port,rates,readEnvironment:()=>process.env,now:()=>Date.now()});
app.use(securityHeaders);
function publicUser(u) {
  return { id: u.id, name: u.name, color: u.color, guest: u.guest };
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
  return workspaceSummary(w);
}
function data(w) {
  // Own-prefix ACKs are captured before the writer's save callback. Keep their
  // derived history metadata at that same prefix using the canonical indexer.
  indexWorkspaceHistory(w);
  return {
    ...publicGenerationWorkspace(w),
    invite: undefined,
    members: publicWorkspaceMembers(w,id=>db.users[id],publicUser),
  };
}
app.get("/api/health", (req, res) => res.json({ status: "ok", cache: stats }));
const authSessions=createAuthSessionService({transactAuth});
installAuthRoutes(app,{limited,session,publicUser,issueSession,getDatabase:()=>db,bcrypt,peers,authSessions});
const durableReads=createWorkspaceDurableReads({session,getDatabase:()=>db,getDescriptor:getCommittedDescriptor,listDescriptors:listCommittedDescriptors,readWorkspace:readCommittedWorkspace,data});
installWorkspaceCollectionRoutes(app,{authorize,limited,workspace,save,transactInvitation,newWorkspace,summary,data,publicUser,broadcast,getDatabase:()=>db,durableReads});
function broadcast(id, message) {
  for (const p of peers.values())
    if (p.workspaceId === id && p.socket.readyState === WebSocket.OPEN)
      if(!publishOwnedEventNotice(p,message))p.socket.send(JSON.stringify(message));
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
installWorkspaceMutationRoutes(app,{authorize,workspace,save,data,broadcast,catalog,trackData,chromosomes,region,demonstration,durableReads});
installWorkspaceImportRoutes(app,{authorize,workspace,save,newWorkspace,data,broadcast,chromosomes,prepareImportedTracks,durableReads,getDatabase:()=>db});
installWorkspaceResearchRoutes(app,{authorize,limited,workspace,cancelResearch,dispatchComputation,save,runResearch});
installWorkspaceConflictRoutes(app,{authorize,workspace,save,data,broadcast,durableReads});
app.get("/api/organisms", (req, res) => res.json(organisms));
const automaticPolicyService=createAutomaticPolicyService({isStopping:shutdown.isStopping,getUser:id=>db.users[id],config:alphaFoldConfig,submitAlphaFold:submitAlphaFoldJob,validateTraining,validateGeneration,persist:id=>save({workspaceIds:[id]}),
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
installGenerationRecoveryRoutes(app,{authorize,limited,workspace,transactRecoveryMetadata});
installStructureRoutes(app,{authorize,limited,workspace,alphaFoldConfig,lookupAlphaFold,lookupAlphaFoldCoordinates,recordStructureCorrespondence,retrieveStructureEvidence,dispatchComputation,submitAlphaFoldJob,pollAlphaFoldJob,reconcileComputationJob,save,cancelAlphaFoldJob,submitProteinSearch,pollProteinSearch,getDatabase:()=>db,isStopping:shutdown.isStopping});
installResearchArtifactRoutes(app,{authorize,limited,researchArtifacts,artifactPath,runResearch});
const recordModelEvent=createWorkspaceModelEventRecorder({applyAction,reconcileComputationJob,save,broadcast,randomUUID:()=>crypto.randomUUID(),now:()=>Date.now()});
installModelRoutes(app,{authorize,limited,workspace,progress,reconcileComputationJob,save,cancelTraining,recordModelEvent,dispatchComputation,startTraining,runPretrainedRecorded,broadcast,generate,checkpointDirectory});
const readDependencyWorkspace=(req,identity,id)=>workspace({...req,method:'GET',params:{...req.params,id},auth:identity});
installGenomeReferenceRoutes(app, {chromosomes, demonstration, chromosomeOverview, catalog, trackSchema, search, region, trackData, session,readDependencyWorkspace});
installDesignToolRoutes(app,{authorize,limited,discoverGuides,primerCandidates,executeSolver,workspace,optimizationExecutionContext,dispatchComputation,save});
app.get('/api/ancestry/classifier', authorize, async (req,res) => {
  try { res.json(await ancestryClassifierMetadata()); }
  catch { res.status(503).json({status:'unavailable',message:'The validated local ancestry classifier bundle is unavailable. No ancestry estimate was made.'}); }
});
installWorkspaceSocket(server,{isStopping:shutdown.isStopping,wss,session,getDatabase:()=>db,getDescriptor:getCommittedDescriptor,durableReads,allowedOrigin,peers,broadcast,presence,randomUUID:()=>crypto.randomUUID()});
const heartbeat=startWorkspacePeerHeartbeat({peers,rates,getDatabase:()=>db,now:()=>Date.now(),schedule:setInterval});
app.use(apiNotFound);
const dist = path.resolve("dist");
try {
  await fs.access(path.join(dist, "index.html"));
  // Vite content-hashes everything under assets/, so a cached copy never goes stale.
  app.use("/assets", express.static(path.join(dist, "assets"), { immutable: true, maxAge: "1y", fallthrough: false }));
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
markStartupStage('listen-request');
server.listen(port, host, () => {
  markStartupStage('listening');
  console.log(`BioLens server listening on http://${host}:${server.address().port}`);
  // Local track indexes load in the background; the UCSC API answers until they are ready.
  warmLocalAnnotations();
  // Recover only durable, explicitly armed activations. Unknown prior dispatches
  // retain their request identity and never acquire a fresh reservation.
  for(const w of Object.values(db.workspaces)){
    const task=automaticPolicyService.recover(w).catch(error=>console.error('Automatic policy recovery failed:',error.message));
    startupRecoveries.add(task);task.finally(()=>startupRecoveries.delete(task));
  }
});
for (const sig of ["SIGTERM", "SIGINT"])
  process.on(sig, shutdown.start);
