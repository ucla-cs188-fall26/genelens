import crypto from 'node:crypto';
import {canonicalInput} from '../shared/analysis-run.js';
import {assertArchiveBounds} from '../shared/archive-format.js';
import {generationRecoveryHash as hash,generationRawHash,generationRecoveryLedger as ledger,generationTerminal} from './generation-recovery-contract.js';
const reject=(message,status=409)=>{throw Object.assign(Error(message),{status});};
const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const only=(value,names)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(key=>names.includes(key));
function preparationFor(run,body,userId,workspaceId){
 const p=body.preparation;
 if(!only(body,['preparation','preparationSha256'])||!hex(body.preparationSha256)||!only(p,['schema','userId','workspaceId','input','manifest','authorization','status','recoveryEpoch']))reject('Unsupported generation preparation envelope.',400);
 assertArchiveBounds(p);
 if(Buffer.byteLength(JSON.stringify(p))>1_500_000)reject('Generation preparation archive exceeds its byte limit.',413);
 if(p.schema!==1||p.status!=='acknowledged'||p.userId!==userId||p.workspaceId!==workspaceId||p.manifest?.workspaceId!==workspaceId||p.manifest?.id!==run.id||p.manifest?.module!=='function-to-DNA'||p.authorization?.requestId!==run.id)reject('Preparation does not belong to the original acknowledged actor/workspace/run.');
 if(!only(p.authorization,['trigger','policyId','activationId','requestId'])||!['user','policy'].includes(p.authorization.trigger)||Object.values(p.authorization).some(value=>typeof value!=='string'||value.length>100))reject('Unsupported nonsecret generation authorization metadata.',400);
 if(p.recoveryEpoch!==undefined&&(typeof p.recoveryEpoch!=='string'||p.recoveryEpoch.length>100))reject('Unsupported generation recovery epoch.',400);
 const manifestFields=['schemaVersion','id','module','workspaceId','fieldOwnership','trigger','status','createdAt','scope','inputs','inputHash','source','invocation','modelVersion','application','samples','randomSeed','objective','units','constraints','outputType','valueKind','limitations'];
 if(!only(p.manifest,manifestFields)||!only(p.input,['modelId','function','maxTokens','temperature'])||!only(p.manifest.source,['assembly','contig','start0','end0','revision','coordinateDomain','sequence','release','sequenceHash','coordinateMap']))reject('Unsupported generation scientific preparation metadata.',400);
 const source=p.manifest.source;
 if(typeof source.sequence!=='string'||!Number.isSafeInteger(source.start0)||source.start0<0||!Number.isSafeInteger(source.end0)||source.end0!==source.start0+source.sequence.length||source.sequenceHash!==hash(source.sequence))reject('Original client source snapshot has inconsistent sequence identity.',400);
 if(!only(p.manifest.application,['name','version','revision','sourceDirty','sourceTreeSha256','sourceFiles','identityScope','status'])||p.manifest.invocation!==null||!only(p.manifest.fieldOwnership,[])||!only(p.manifest.constraints,[])||!Array.isArray(p.manifest.samples)||p.manifest.samples.length)reject('Unsupported extra generation provenance metadata.',400);
 if(canonicalInput(p.input)!==canonicalInput(run.input)||canonicalInput(p.manifest.inputs)!==canonicalInput(run.input)||p.manifest.inputHash!==run.inputHash||hash(run.input)!==run.inputHash)reject('Preparation input does not match the original durable generation.');
 if(hash(p)!==body.preparationSha256)reject('Preparation digest does not match its exact content.',400);
 return structuredClone(p);
}
export function installGenerationRecoveryRoutes(app,{authorize,limited,workspace,transactRecoveryMetadata}){
 const stage=(req,build)=>{
  const current=workspace(req),id=current.id,actor=req.auth.userId;
  return transactRecoveryMetadata(id,snapshot=>{const live=workspace(req);if(live!==current||live.id!==snapshot.id)reject('Workspace authority changed before recovery commit.');return build(snapshot,actor,id);}).then(value=>{if(workspace(req)!==current)reject('Workspace authority changed before recovery response.');return value;});
 };
 app.get('/api/workspaces/:id/generation-recovery-state',authorize,(req,res)=>{
  const w=workspace(req),actorId=req.auth.userId,items=ledger(w,actorId);
  res.json({schema:1,actorId,workspaceId:w.id,ledger:items,ledgerSha256:hash(items),unknownRunIds:items.filter(item=>!generationTerminal(item.status)).map(item=>item.id),quarantines:(w.generationRecoveryQuarantines||[]).filter(item=>item.receipt.actorId===actorId).map(item=>({id:item.receipt.id,rawSha256:item.receipt.rawSha256,archivedAt:item.receipt.archivedAt,missingProvenance:true}))});
 });
 app.post('/api/workspaces/:id/computation-runs/:runId/generation-recovery-archive',authorize,limited,async(req,res)=>{
  const body=structuredClone(req.body);
  const result=await stage(req,(w,actorId,workspaceId)=>{
   const run=w.computationRuns?.find(item=>item.id===req.params.runId&&item.userId===actorId&&item.action==='generation'&&item.provider==='local-generation');
   if(!run)reject('Original actor-owned generation run not found.',404);if(!generationTerminal(run.status))reject('Only reconciled terminal generation preparations can be archived.');
   const preparation=preparationFor(run,body,actorId,workspaceId),old=run.recoveryArchive;
   if(old&&(old.receipt.preparationSha256!==body.preparationSha256||canonicalInput(old.preparation)!==canonicalInput(preparation)))reject('Original generation preparation is already archived with different content.');
   const archive=old||{preparation,receipt:{schema:1,kind:'generation-terminal-adoption',id:crypto.randomUUID(),actorId,workspaceId,runId:run.id,preparationSha256:body.preparationSha256,inputHash:run.inputHash,status:run.status,archivedAt:new Date().toISOString(),provenance:'client-preparation-recorded-not-reference-certified'}};
   return {patch:{archives:[{runId:run.id,userId:actorId,archive}]},value:archive};
  });res.json(result);
 });
 app.post('/api/workspaces/:id/generation-recovery-quarantines',authorize,limited,async(req,res)=>{
  const body=structuredClone(req.body);
  const result=await stage(req,(w,actorId,workspaceId)=>{
   if(!only(body,['requestId','raw','rawSha256','ledgerSha256'])||typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(body.requestId)||typeof body.raw!=='string'||!hex(body.rawSha256)||!hex(body.ledgerSha256))reject('Invalid opaque quarantine request.',400);
   if(Buffer.byteLength(body.raw,'utf8')>1_000_000)reject('Opaque generation recovery exceeds the 1,000,000 UTF8-byte quarantine limit; original local raw must be retained.',413);
   if(generationRawHash(body.raw)!==body.rawSha256)reject('Opaque recovery digest mismatch.',400);
   const records=w.generationRecoveryQuarantines||[],previous=records.find(item=>item.receipt.id===body.requestId&&item.receipt.actorId===actorId);
   if(previous){if(previous.raw!==body.raw||previous.receipt.rawSha256!==body.rawSha256||previous.receipt.ledgerSha256!==body.ledgerSha256)reject('Quarantine identity was already used for different raw or ledger content.');return {patch:{},value:previous};}
   const items=ledger(w,actorId),ledgerSha256=hash(items),unknownRunIds=items.filter(item=>!generationTerminal(item.status)).map(item=>item.id);
   if(ledgerSha256!==body.ledgerSha256)reject('Generation ledger changed. Reconcile its current state before quarantine.');
   if(unknownRunIds.length)reject('Unresolved generation identities remain; quarantine/reset cannot authorize replacement requests.');
   if(records.length>=8||records.reduce((sum,item)=>sum+Buffer.byteLength(item.raw,'utf8'),0)+Buffer.byteLength(body.raw,'utf8')>8_000_000)reject('Durable quarantine capacity reached; existing originals are retained.',413);
   const item={raw:body.raw,ledger:items,receipt:{schema:1,kind:'generation-journal-quarantine',id:body.requestId,actorId,workspaceId,rawSha256:body.rawSha256,ledgerSha256,archivedAt:new Date().toISOString(),missingProvenance:true,unknownRunIds}};
   return {patch:{quarantine:item,ledgerGuard:{userId:actorId,sha256:ledgerSha256}},value:item};
  });res.json(result);
 });
 app.get('/api/workspaces/:id/generation-recovery-quarantines/:quarantineId',authorize,(req,res)=>{
  const w=workspace(req),record=w.generationRecoveryQuarantines?.find(item=>item.receipt.id===req.params.quarantineId&&item.receipt.actorId===req.auth.userId);
  if(!record)reject('Actor-owned quarantine not found.',404);res.json(record);
 });
}
