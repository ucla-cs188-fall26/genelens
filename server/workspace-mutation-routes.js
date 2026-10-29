import {ownedWorkspaceActionHeader} from '../shared/owned-workspace-action-protocol.js';
import crypto from 'node:crypto';
import {applyAction,replay,transformEdit,dna,inverseAction,prepareUndo} from '../shared/model.js';
import {trackSettings} from './track-settings.js';
import {evidenceSourceIdentity,sameEvidenceSource} from '../shared/evidence-source-identity.js';
import {captureWorkspaceAck,captureEventAck} from './workspace-ack.js';
import {validateUndoIntent,prepareRetainedUndo,sameUndoRequest} from '../shared/retained-undo.js';
import {sendActionAckJSON} from './workspace-json-publication.js';

export function installWorkspaceMutationRoutes(app,{authorize,workspace,save,data,broadcast,catalog,trackData,chromosomes,region,demonstration,durableReads}){
const savedError=(req,res,status,message,options)=>durableReads?durableReads.error(req,res,status,message,options):res.status(status).json({error:message});
const compactEventAck=req=>req.headers?.['x-biolens-owned-source']!=='current-action-v1'&&req.body.compact===true&&ownedWorkspaceActionHeader(req.headers?.['x-biolens-owned-action'])?.mode!=='workspace';
const sendEventAck=(req,res,ack)=>req.headers?.['x-biolens-owned-source']==='document-v1'||ownedWorkspaceActionHeader(req.headers?.['x-biolens-owned-action'])?sendActionAckJSON(res,ack):res.json(ack);
// Ephemeral original-save barriers only; identity and recovery live in events.
const undoWrites=new Map();
async function persistUndo(w,event){
  const key=JSON.stringify([w.id,event.id]),original=undoWrites.get(key);
  if(original)return original;
  const pending=Promise.resolve().then(()=>save({workspaceIds:[w.id]}));
  undoWrites.set(key,pending);
  try{return await pending;}finally{if(undoWrites.get(key)===pending)undoWrites.delete(key);}
}
app.post("/api/workspaces/:id/events", authorize, async (req, res) => {
  if(req.headers?.['x-biolens-owned-source']==='document-v1'||ownedWorkspaceActionHeader(req.headers?.['x-biolens-owned-action']))res.json=function(value){return sendActionAckJSON(this,value);};
  const w = workspace(req),
    { revision, type, payload, id } = req.body;
  // These already-authorized durable writes retain their existing lifetime.
  // Account shares come only from canonical authorize middleware, not content.
  const providerPrincipal='account:'+req.auth.userId;
  const providerDemand=kind=>({principal:providerPrincipal,kind});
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
    const ack=captureEventAck(w,existing,compactEventAck(req),data);
    await save({ workspaceIds: [w.id] });
    return sendEventAck(req,res,ack);
  }
  let p = { ...(payload || {}) };
  delete p.restoreAnnotations;
  delete p.restoreSegments;
  delete p.restoreStatus;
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
      const definition=(await catalog(location.genome,{hubUrl:p.hubUrl},providerDemand('background'))).find(track=>track.id===p.catalogId);
      if(!definition||definition.compatibility?.state!=='available')throw Object.assign(new Error('Select an available source from the current catalog.'),{status:400});
      const selected={...definition,catalogId:definition.id,sourceSample:definition.sample??null};
      const kind=definition.compatibility.renderer==='gene'?'genes':definition.compatibility.renderer==='signal'?((definition.sourceTrack||definition.id)==='phastCons100way'&&p.kind==='conservation'?'conservation':'signal'):'custom';
      const existing=w.state.tracks.find(track=>sameEvidenceSource(track,selected));
      if(existing)p=existing; // Deliberate selection never resets pins/sample/scales.
      else{
        const id='source-'+crypto.createHash('sha256').update(JSON.stringify(evidenceSourceIdentity(selected))).digest('hex').slice(0,32);
        if(w.state.tracks.some(track=>track.id===id))throw Object.assign(new Error('Source identity conflicts with an existing local track.'),{status:409});
        p={...selected,...await trackData(location.genome,location.chrom,location.start,Math.min(location.end,location.start+1000000),definition.id,kind,{hubUrl:definition.hubUrl},providerDemand('background')),id,catalogId:definition.id,sourceSample:definition.sample??null};
      }
    }else{
    const existing = w.state.tracks.find(track => track.id === p.id);
    if(existing) {
      p = {...existing, ...settings};
    } else {
    const location = w.state.browseLocation || w.state;
    const definition = (await catalog(location.genome, {hubUrl:p.hubUrl},providerDemand('background'))).find(item => item.id === p.id);
    if(!definition)throw Object.assign(new Error('Track is not in the selected assembly/source catalog.'),{status:400});
    p = { ...definition, ...await trackData(
      location.genome,
      location.chrom,
      location.start,
      Math.min(location.end, location.start + 1000000),
      p.id,
      p.kind || "custom",
      {hubUrl:p.hubUrl},
      providerDemand('background'),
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
        return savedError(req,res,409,e.message,{conflictId:conflict.id});
      }
    } else if (type === "annotation") {
      if (p.anchor?.domain !== 'reference' && later.some(event => ["edit", "batch", "load", "restore"].includes(event.type))) return savedError(req,res,409,"Sequence changed while placing this annotation. The preview must be reviewed at the current revision.");
    } else if (
      ["load", "restore", "removeAnnotation", "updateAnnotation", "restoreAnnotation", "analysis", "track"].includes(
        type,
      )
    )
      return savedError(req,res,409,"Workspace changed. Review the latest revision and retry.");
  }
  if (type === "load") {
    const bundledDemo=p.demonstration===true;
    if(bundledDemo){
      const trusted=await demonstration();
      if(w.revision!==revision)return savedError(req,res,409,'Workspace changed while loading the demonstration. Retry.');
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
        const chromosome = (await chromosomes(p.genome,providerDemand('foreground'))).find(c => c.name === p.chrom);
        if (!chromosome || p.start >= chromosome.size) throw new Error("Unknown chromosome or invalid overview position.");
        trusted = { genome: p.genome, chrom: chromosome.name, start: p.start, end: p.start, sequence: "", source: "UCSC", tracks: [], warnings: [] };
      } else trusted = await region({
        genome: p.genome,
        chrom: p.chrom,
        start: p.start,
        end: p.start + p.sequence.length,
        tracks: false,
      },providerDemand('foreground'));
      if (w.revision !== revision)
        return savedError(req,res,409,"Workspace changed while loading. Retry.");
      p = { ...trusted, ...(p.view ? { view: p.view } : {}) };
    } else if(!bundledDemo) {
      if (p.genome !== "custom") throw new Error("Imported or simulated DNA must use a custom sequence identity.");
      const simulationTracks = p.source === "SIMULATED" && Array.isArray(p.tracks) ? p.tracks.slice(0, 12).map(track => {
        if (!Array.isArray(track.features) || track.features.length > 20000 || !track.features.every(f => {
          if(!f||!Number.isSafeInteger(f.start)||!Number.isSafeInteger(f.end)||f.start<p.start||f.end<f.start||f.end>p.start+p.sequence.length)return false;
          if(f.end>f.start)return true;
          const anchor=f.anchor;
          // A declared native boundary has zero coverage; never widen it into DNA.
          // SIMULATED remains the original load namespace, not provider authority.
          return anchor?.kind==='boundary'&&anchor.coordinateDomain==='reference'&&anchor.assembly===p.genome&&anchor.contig===p.chrom&&anchor.start0===f.start&&anchor.end0===f.end&&f.provenance?.coordinateConvention==='0-based-half-open';
        })) throw new Error("Simulated evidence is outside the supplied sequence window.");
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
  const ack=captureEventAck(w,event,compactEventAck(req),data),packet={type:'event',event:structuredClone(event),revision:event.revision};
  await save({ workspaceIds: [w.id] });
  broadcast(w.id,packet);
  sendEventAck(req,res,ack);
});
app.post("/api/workspaces/:id/undo", authorize, async (req, res) => {
  if(['retained-undo-v1','legacy-undo-v1'].includes(req.headers?.['x-biolens-owned-action']))res.json=function(value){return sendActionAckJSON(this,value);};
  const w = workspace(req);
  try {
    const retained=req.body.payload!==undefined||req.body.id!==undefined;
    if(retained){
      validateUndoIntent(req.body);
      const existing=w.events.find(event=>event.id===req.body.id);
      if(existing){
        if(!sameUndoRequest(existing,req.body,req.auth.userId))return savedError(req,res,409,'An undo intent ID cannot be reused for different actor or content.');
        // Join the original save, but never claim a newer live head was durable.
        const prefix=Array.from(w.events.slice(0,existing.revision));
        if(!Number.isSafeInteger(existing.revision)||existing.revision<1||prefix.length!==existing.revision||prefix.some((event,index)=>!event||typeof event.id!=='string'||!event.id||event.revision!==index+1))throw Error('Original inverse receipt prefix is incomplete.');
        const ownHead={...w,events:prefix,revision:existing.revision,state:replay(w.initial,prefix,existing.revision),updatedAt:existing.time};
        const ack=captureEventAck(ownHead,existing,false,data);
        await persistUndo(w,existing);
        return res.json(ack);
      }
    }
    const operation = retained?prepareRetainedUndo(w,req.body,req.auth.userId):prepareUndo(w.events, req.auth.userId, { redo: req.body.redo === true, initialState:w.initial });
    const event = { ...operation, id: retained?req.body.id:crypto.randomUUID(), userId: req.auth.userId, userName: req.auth.user.name,
      color: req.auth.user.color, time: Date.now(), revision: w.revision + 1 };
    if(retained)event.retainedUndo={schema:'biolens-undo-intent/1',request:structuredClone({revision:req.body.revision,redo:req.body.redo,payload:req.body.payload})};
    event.inverse = inverseAction(w.state, event);
    w.state = applyAction(w.state, event); w.events.push(event); w.revision++; w.updatedAt = event.time;
    const ack=captureEventAck(w,event,false,data),packet={type:'event',event:structuredClone(event),revision:event.revision};
    if(retained)await persistUndo(w,event);else await save({ workspaceIds: [w.id] }); broadcast(w.id,packet);
    res.json(ack);
  } catch (error) { return savedError(req,res,409,error.message); }
});
}

export function installWorkspaceConflictRoutes(app,{authorize,workspace,save,data,broadcast,durableReads}){
app.post("/api/workspaces/:id/conflicts/:conflictId/resolve", authorize, async (req, res) => {
  if(req.headers?.['x-biolens-owned-source']==='conflict-resolution-v1')res.json=function(value){return sendActionAckJSON(this,value);};
  const w = workspace(req), conflict = w.conflicts?.find(c => c.id === req.params.conflictId);
  if (!conflict) throw new Error("Conflict is unavailable or already resolved.");
  if (!["keep-current", "apply-reviewed"].includes(req.body.resolution)) throw new Error("Choose an explicit conflict resolution.");
  const reviewed=req.body.resolution==='apply-reviewed'?req.body.payload:null;
  if(reviewed&&(!Number.isInteger(reviewed.start)||!Number.isInteger(reviewed.end)))throw new Error('Specify the reviewed current interval.');
  if(req.body.resolution==='apply-reviewed'&&!reviewed)throw new Error('Specify the reviewed current interval.');
  const reviewedSequence=reviewed?dna(reviewed.sequence,true):null;
  if(conflict.status!=='open'){
    const receipt=conflict.resolutionReceipt,resolution=w.events.find(event=>event.id===receipt?.resolutionEventId),edit=receipt?.editEventId?w.events.find(event=>event.id===receipt.editEventId):null;
    const matches=conflict.status==='resolved'&&receipt?.schema===1&&Number.isSafeInteger(receipt.requestRevision)&&receipt.actor===req.auth.userId&&receipt.resolution===req.body.resolution&&receipt.requestRevision===req.body.revision&&conflict.resolvedBy===receipt.actor&&conflict.resolution===receipt.resolution&&resolution?.type==='conflictResolution'&&resolution.userId===receipt.actor&&resolution.payload?.id===conflict.id&&resolution.payload?.resolution===receipt.resolution&&resolution.payload?.parentRevision===conflict.parentRevision&&resolution.revision===receipt.requestRevision+(reviewed?2:1)&&
      (reviewed?edit?.type==='edit'&&edit.userId===receipt.actor&&edit.revision===receipt.requestRevision+1&&edit.payload?.conflictId===conflict.id&&edit.payload?.start===reviewed.start&&edit.payload?.end===reviewed.end&&edit.payload?.sequence===reviewedSequence:receipt.editEventId===null);
    if(!matches)throw new Error('Conflict is unavailable or already resolved with a different request.');
    const ack={workspace:captureWorkspaceAck(w,data)},packets=(edit?[edit,resolution]:[resolution]).map(event=>({type:'event',event:structuredClone(event),revision:event.revision}));
    await save({workspaceIds:[w.id]});
    for(const packet of packets)broadcast(w.id,packet);
    return res.json(ack);
  }
  if (req.body.revision !== w.revision) return durableReads?durableReads.error(req,res,409,"Project changed. Review the conflict again."):res.status(409).json({ error: "Project changed. Review the conflict again." });
  let nextState=structuredClone(w.state);const events=[];
  if (req.body.resolution === "apply-reviewed") {
    const p = reviewed;
    const event = { id: crypto.randomUUID(), type: "edit", payload: { start: p.start, end: p.end, sequence: reviewedSequence, conflictId: conflict.id },
      userId: req.auth.userId, userName: req.auth.user.name, time: Date.now(), revision: w.revision + 1 };
    event.inverse = inverseAction(nextState, event);nextState=applyAction(nextState,event);events.push(event);
  }
  const resolution = { id: crypto.randomUUID(), type: "conflictResolution", payload: { id: conflict.id, resolution: req.body.resolution, parentRevision: conflict.parentRevision }, userId: req.auth.userId, userName: req.auth.user.name, time: Date.now(), revision: w.revision + events.length + 1 };
  nextState=applyAction(nextState,resolution);events.push(resolution);
  const resolved={...conflict,status:'resolved',resolution:req.body.resolution,resolvedBy:req.auth.userId,resolvedAt:resolution.time,resolutionReceipt:{schema:1,actor:req.auth.userId,requestRevision:req.body.revision,resolution:req.body.resolution,editEventId:events.length===2?events[0].id:null,resolutionEventId:resolution.id}};
  w.state=nextState;w.events=[...w.events,...events];w.conflicts=w.conflicts.map(item=>item===conflict?resolved:item);w.revision=resolution.revision;w.updatedAt=resolution.time;
  const ack={workspace:captureWorkspaceAck(w,data)},packets=events.map(event=>({type:'event',event:structuredClone(event),revision:event.revision}));
  await save({ workspaceIds: [w.id] });
  for(const packet of packets)broadcast(w.id,packet);
  res.json(ack);
});
}
