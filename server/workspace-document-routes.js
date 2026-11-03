import {workspaceSourceReservation} from '../shared/workspace-source-reservation.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape} from './workspace-json-publication.js';
import {sendWorkspaceJSON} from './workspace-json-publication.js';
import crypto from 'node:crypto';
import {savedAnnotationRegionCopyRequest,savedAnnotationRegionCopyState} from './saved-annotation-region-copy.js';
import {isDeepStrictEqual} from 'node:util';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {archiveWorkspaceProjection} from '../shared/archive-catalog.js';
import {verifyProjectArchive} from '../shared/project-archive.js';
import {archiveSupplement} from '../shared/archive-format.js';
import {captureWorkspaceAck} from './workspace-ack.js';
import {publicWorkspaceMembers} from './workspace-summary.js';

export function installWorkspaceCollectionRoutes(app,{authorize,limited,workspace,save,transactInvitation,newWorkspace,summary,data,publicUser,broadcast,getDatabase,durableReads}){
const invitationWrites=new Set();
app.get("/api/workspaces", authorize, (req, res) =>
  res.json(durableReads.list(req)),
);
app.post("/api/workspaces", authorize, async (req, res) => {
  const name =
    typeof req.body.name === "string"
      ? req.body.name.trim().slice(0, 120)
      : "Untitled genome";
  const w = newWorkspace(req.auth.user, name || "Untitled genome");
  const ack=captureWorkspaceAck(w,data);
  await save({ workspaceIds: [w.id] });
  if(req.headers?.['x-biolens-owned-source']==='birth-v1')sendWorkspaceJSON(res.status(201),ack);else res.status(201).json(ack);
});
app.get("/api/workspaces/:id", authorize, (req, res) =>
  durableReads.detail(req,res),
);
app.get('/api/workspaces/:id/event',authorize,(req,res)=>durableReads.event(req,res));
app.get("/api/workspaces/:id/invite", authorize, (req,res)=>durableReads.invitation(req,res));
app.post("/api/workspaces/:id/invite", authorize, async (req, res) => {
  const w = workspace(req);
  if (w.owner !== req.auth.userId)
    return res
      .status(403)
      .json({ error: "Only the owner can create invitations." });
  if(invitationWrites.has(w.id))return res.status(409).json({error:'An invitation change is already saving. Read the saved invitation before trying again.'});
  invitationWrites.add(w.id);
  try{
    const result=await transactInvitation(w.id,{actor:req.auth.userId,invite:crypto.randomBytes(24).toString('hex'),role:req.body.role==='viewer'?'viewer':'editor'});
    res.json(result);
  }finally{invitationWrites.delete(w.id);}
});
app.post("/api/join", authorize, limited, async (req, res) => {
  const w = Object.values(getDatabase().workspaces).find(
    (w) => w.invite && w.invite === req.body.invite,
  );
  if (!w) {
    res.status(404);const error={error:"Invitation is invalid or was replaced."};
    return req.headers?.['x-biolens-owned-source']==='birth-v1'?sendWorkspaceJSON(res,error):res.json(error);
  }
  if (!w.members.includes(req.auth.userId)) { w.members.push(req.auth.userId); w.roles = { ...(w.roles || {}), [req.auth.userId]: w.inviteRole || "editor" }; }
  const ack=captureWorkspaceAck(w,data),members=structuredClone(publicWorkspaceMembers(w,id=>getDatabase().users[id],publicUser));
  await save({ workspaceIds: [w.id] });
  broadcast(w.id, {
    type: "members",
    members,
  });
  if(req.headers?.['x-biolens-owned-source']==='birth-v1')sendWorkspaceJSON(res,ack);else res.json(ack);
});
}

export function installWorkspaceImportRoutes(app,{authorize,workspace,save,newWorkspace,data,broadcast,chromosomes,prepareImportedTracks,durableReads,getDatabase,importCapacity}){
app.post("/api/workspaces/:id/import-tracks", authorize, async (req, res) => {
  if(req.headers?.['x-biolens-owned-source']==='tracks-v1')res.json=function(value){return sendWorkspaceJSON(this,value);};
  const w = workspace(req);
  if (req.body.revision !== w.revision) return durableReads?durableReads.error(req,res,409,"Workspace changed. Preview this import again."):res.status(409).json({ error: "Workspace changed. Preview this import again." });
  const ownedImport=req.headers?.['x-biolens-owned-source']==='tracks-v1',vcfStorage=ownedImport&&['expanded','compact'].includes(req.body.vcfStorage)?req.body.vcfStorage:undefined;
  const datasetId=crypto.randomUUID();
  let prepared = await prepareImportedTracks({request:req.body,workspace:w,readContigs:chromosomes,datasetId,vcfStorage});
  if(workspace(req)!==w)throw Object.assign(new Error('Workspace changed while validating import.'),{status:409});
  if (req.body.revision !== w.revision) return durableReads?durableReads.error(req,res,409,"Workspace changed while validating the import. Preview it again."):res.status(409).json({ error: "Workspace changed while validating the import. Preview it again." });
  const id=crypto.randomUUID(),time=Date.now();
  const proposed=()=>{
    const event={id,type:'batch',payload:{actions:prepared.tracks.map(track=>({type:'track',payload:track}))},userId:req.auth.userId,userName:req.auth.user.name,time,revision:w.revision+1};
    event.inverse=inverseAction(w.state,event);
    const candidate={...w,snapshots:[...(w.snapshots||[])],state:applyAction(w.state,event),events:[...w.events,event],revision:event.revision,updatedAt:time};
    return {event,candidate,ack:{workspace:captureWorkspaceAck(candidate,data)}};
  };
  let next=proposed();
  if(ownedImport){
    const capacity=importCapacity??evidenceRuntimePolicy('desktop-wire-logical-v2-selected').evidence.capacity;
    // Exact native ACK and GET constructor costs, not a VCF row heuristic.
    // Retain the original head during decode; unrelated cache pressure remains
    // ordinary client scheduling, not a new server capacity guarantee.
    const old=workspaceSourceReservation(workspaceJSONShape(JSON.stringify(data({...w,snapshots:[...(w.snapshots||[])]})))).retained;
    const fits=value=>Object.entries(value).every(([key,count])=>count+(old[key]||0)<=(capacity[key]??Infinity));
    const admissible=()=>fits(workspaceSourceReservation(workspaceJSONShape(JSON.stringify(next.ack))).reservation)&&fits(workspaceSourceReservation(workspaceJSONShape(JSON.stringify(next.ack.workspace)),{following:true}).reservation);
    let admitted=admissible();
    if(!admitted&&req.body.format==='vcf'&&req.body.vcfStorage!=='expanded'&&!req.body.vcfRange){
      prepared=await prepareImportedTracks({request:req.body,workspace:w,readContigs:chromosomes,datasetId,vcfStorage:'compact'});
      next=proposed();admitted=admissible();
    }
    if(!admitted)throw Object.assign(new Error('Imported records cannot fit the native workspace publication capacity. No records were saved. Use compact VCF storage or import into a smaller workspace.'),{status:413});
    if(workspace(req)!==w||req.body.revision!==w.revision)throw Object.assign(new Error('Workspace changed while validating import. Preview it again.'),{status:409});
  }
  const {event,ack,candidate}=next;
  w.state=candidate.state;w.events.push(event);w.revision=candidate.revision;w.updatedAt=candidate.updatedAt;
  for(const field of ['snapshots','documentEvents','presentationEvents'])if(Object.hasOwn(candidate,field))w[field]=candidate[field];
  const packet={type:'event',event:structuredClone(event),revision:event.revision};
  await save({ workspaceIds: [w.id] }); broadcast(w.id,packet); res.json(ack);
});
app.post("/api/workspaces/import", authorize, async (req, res) => {
  if(req.headers?.['x-biolens-owned-source']==='import-v1')res.json=function(value){return sendWorkspaceJSON(this,value);};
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
  const ack=captureWorkspaceAck(w,data);
  await save({ workspaceIds: [w.id] });
  const requestId=req.headers?.['x-biolens-import-handoff'];
  if(req.headers?.['x-biolens-owned-source']==='import-v1'&&typeof requestId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(requestId)){
    res.set('X-BioLens-Import-Receipt','1');
    return res.status(201).json({schema:'biolens-durable-import-receipt/1',id:w.id,actor:req.auth.userId,requestId,revision:w.revision,sourceId:source.id,sourceRevision:source.revision});
  }
  res.status(201).json(ack);
});
app.post("/api/workspaces/:id/copy", authorize, async (req, res) => {
  if(req.headers?.['x-biolens-owned-source']==='copy-v1')res.json=function(value){return sendWorkspaceJSON(this,value);};
  const source = workspace(req),body=req.body??{};
  if(Object.hasOwn(body,'operationId')&&!Object.hasOwn(body,'savedAnnotationRegion'))throw Object.assign(new Error('The original saved-region copy is incomplete. Review its retained occurrence.'),{status:409});
  if(Object.hasOwn(body,'savedAnnotationRegion')){
    if(!getDatabase||!durableReads?.capture||!durableReads?.authority)throw Object.assign(new Error('Saved annotation region copying is unavailable.'),{status:503});
    const owner=durableReads.capture(req,source.id),request=savedAnnotationRegionCopyRequest(body,source.id,req.auth.userId);
    const current=()=>durableReads.authority(req,owner)===200;
    if(!current())throw Object.assign(new Error('The account or source workspace changed.'),{status:401});
    const candidates=Object.values(getDatabase().workspaces).filter(value=>value.savedAnnotationRegionCopy?.operationId===request.operationId&&value.savedAnnotationRegionCopy?.actor===request.actor&&value.savedAnnotationRegionCopy?.sourceWorkspaceId===request.sourceWorkspaceId);
    if(candidates.length>1)throw Object.assign(new Error('This original saved-region copy has ambiguous recovery records.'),{status:409});
    let w=candidates[0];
    if(w&&!isDeepStrictEqual(w.savedAnnotationRegionCopy,request))throw Object.assign(new Error('This original copy request refers to a different saved annotation region.'),{status:409});
    if(!w){
      const state=savedAnnotationRegionCopyState(source,request);
      if(!current()||workspace(req)!==source||source.revision!==request.sourceRevision)throw Object.assign(new Error('Workspace changed. Inspect the saved annotation region again.'),{status:409});
      w=newWorkspace(req.auth.user,state.name);w.initial=state;w.state=structuredClone(state);w.parentProject={id:source.id,revision:request.sourceRevision};w.savedAnnotationRegionCopy=request;
    }
    const destinationOwner={...owner,id:w.id};
    if(!current()||durableReads.authority(req,destinationOwner)!==200)throw Object.assign(new Error('The original copy is not available to this account.'),{status:404});
    const ack=captureWorkspaceAck(w,data);
    // Repeated originals also wait for a save barrier. An in-memory receipt
    // after a failed/held first save cannot establish successful persistence.
    await save({workspaceIds:[w.id]});
    if(!current()||durableReads.authority(req,destinationOwner)!==200)throw Object.assign(new Error('The account or workspace changed while saving the copy.'),{status:401});
    return res.status(201).json(ack);
  }
  const w = newWorkspace(req.auth.user, `${source.state.name} · my copy`);
  w.initial = { ...structuredClone(source.state), name: w.state.name, versionBookmarks: [] }; w.state = structuredClone(w.initial);
  w.parentProject = { id: source.id, revision: source.revision };const ack=captureWorkspaceAck(w,data);await save({ workspaceIds: [w.id] });if(req.headers?.['x-biolens-owned-source']==='copy-v1')sendWorkspaceJSON(res.status(201),ack);else res.status(201).json(ack);
});
}
