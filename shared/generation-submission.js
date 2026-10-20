import {canonicalInput,createAnalysisRun,finishRemoteAnalysisRun,analysisExecutionStatus} from './analysis-run.js';

const key=({userId,workspaceId})=>`biolens:generation-submission:v1:${JSON.stringify([userId,workspaceId])}`;
function validate(record,identity){
 if(record?.schema!==1||typeof record.userId!=='string'||!record.userId||typeof record.workspaceId!=='string'||!record.workspaceId||record.userId!==identity.userId||record.workspaceId!==identity.workspaceId||record.manifest?.workspaceId!==identity.workspaceId||record.manifest?.module!=='function-to-DNA'||typeof record.manifest?.id!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(record.manifest.id)||record.authorization?.requestId!==record.manifest.id||!record.input||typeof record.input!=='object'||Array.isArray(record.input)||typeof record.input.modelId!=='string'||typeof record.input.function!=='string'||canonicalInput(record.input)!==canonicalInput(record.manifest?.inputs)||!['prepared','dispatched','acknowledged'].includes(record.status))throw Error('Unrecognized generation recovery record retained. Export it before changing this recovery state.');
 return record;
}
const localLocks=new Map();
async function journalLock(identity,operation){
 const name=key(identity);
 if(globalThis.navigator?.locks?.request)return navigator.locks.request(name,operation);
 if(typeof window!=='undefined')throw Error('Cross-tab generation recovery locking is unavailable. No new generation was dispatched.');
 // Controlled Node callers have one process; browsers require Web Locks rather
 // than falsely describing a read/write/readback sequence as cross-tab CAS.
 const previous=localLocks.get(name)||Promise.resolve(),next=previous.catch(()=>{}).then(operation);localLocks.set(name,next);
 try{return await next;}finally{if(localLocks.get(name)===next)localLocks.delete(name);}
}
function journal(identity,storage){
 const raw=storage.getItem(key(identity));
 if(raw===null)return {schema:2,userId:identity.userId,workspaceId:identity.workspaceId,records:[]};
 const value=JSON.parse(raw);
 if(value.schema===1)return {schema:2,userId:identity.userId,workspaceId:identity.workspaceId,records:[validate(value,identity)],legacyRaw:raw};
 if(value.schema!==2||value.userId!==identity.userId||value.workspaceId!==identity.workspaceId||!Array.isArray(value.records)||value.records.length>32)throw Error('Unrecognized generation recovery inventory retained. Export the original recovery before review.');
 const ids=new Set();for(const record of value.records){validate(record,identity);if(ids.has(record.manifest.id))throw Error('Duplicate generation identities require recovery review.');ids.add(record.manifest.id);}
 return value;
}
export function readGenerationSubmissions(identity,storage=globalThis.localStorage){return !identity.userId||!identity.workspaceId?[]:journal(identity,storage).records;}
export function readGenerationSubmission(identity,storage=globalThis.localStorage,input=null){
 const records=readGenerationSubmissions(identity,storage);
 return input===null?records.at(-1)||null:records.findLast(record=>record.status!=='acknowledged'&&canonicalInput(record.input)===input)||null;
}
export function generationSubmissionRaw(identity,storage=globalThis.localStorage){return storage.getItem(key(identity));}
function writeJournal(value,storage){const text=JSON.stringify(value);if(value.records.length>32||text.length>1_048_576)throw Error('Generation recovery inventory reached its 32-request / 1 MB limit. Original identities retained; no new generation dispatched.');storage.setItem(key(value),text);if(storage.getItem(key(value))!==text)throw Error('Generation recovery could not be verified locally. No new generation was dispatched.');}
export async function saveGenerationSubmission(record,storage=globalThis.localStorage){
 validate(record,record);
 return journalLock(record,()=>{
  const value=journal(record,storage),index=value.records.findIndex(item=>item.manifest.id===record.manifest.id),previous=value.records[index];
  if(previous){
   if(canonicalInput({...previous,status:null})!==canonicalInput({...record,status:null})||previous.status==='acknowledged'&&record.status!=='acknowledged'||previous.status==='dispatched'&&record.status==='prepared')throw Error('Original generation recovery changed; stale update was not applied.');
   value.records[index]=record;
  }else{
   if(record.status!=='prepared'||value.records.some(item=>item.status!=='acknowledged'&&canonicalInput(item.input)===canonicalInput(record.input)))throw Error('This input already has an unresolved original identity; recover that request instead.');
   value.records.push(record);
  }
  writeJournal(value,storage);return record;
 });
}
export async function reauthorizePreparedGeneration(record,authorization,{request,storage=globalThis.localStorage,isCurrent=()=>true}={}){
 validate(record,record);if(record.status!=='prepared')throw Error('Dispatched or unresolved generations cannot be reauthorized or discarded.');
 try{await request(`/workspaces/${record.workspaceId}/computation-runs/${record.manifest.id}`);throw Error('Original generation already has a server identity. Reconcile it instead.');}catch(error){if(error.status!==404)throw error;}
 return journalLock(record,()=>{
  if(!isCurrent())throw Error('Generation reauthorization context changed. Original preparation retained.');
  const value=journal(record,storage),index=value.records.findIndex(item=>item.manifest.id===record.manifest.id);
  if(index<0||canonicalInput(value.records[index])!==canonicalInput(record))throw Error('Original generation preparation changed during review.');
  const next={...record,authorization:{...structuredClone(authorization),requestId:record.manifest.id}};value.records[index]=next;writeJournal(value,storage);return next;
 });
}
export async function prepareGenerationSubmission({userId,workspaceId,input,state,authorization}){
 if(!userId||!workspaceId)throw Error('Verified account and workspace are required for generation.');
 const manifest=await createAnalysisRun({module:'function-to-DNA',input,state,workspaceId,modelVersion:input.modelId,outputType:'proposed-sequence'});
 return {schema:1,userId,workspaceId,input:structuredClone(manifest.inputs),manifest,authorization:{...structuredClone(authorization),requestId:manifest.id},status:'prepared'};
}
function verifiedLedger(record,remote){
 if(remote?.id!==record.manifest.id||remote.workspaceId!==record.workspaceId||remote.userId!==record.userId||remote.action!=='generation'||remote.provider!=='local-generation'||canonicalInput(remote.input)!==canonicalInput(record.input))throw Error('Original generation ledger identity does not match. No new generation was dispatched.');
 return remote;
}
function completed(record,output,remote=null){
 const outputStatus=analysisExecutionStatus(output);
 if(remote?.status==='completed'&&outputStatus!=='completed')throw Error('Original generation output contradicts its recorded completion status. Identity retained for review.');
 const status=remote?.status??outputStatus;
 if(!['completed','failed','cancelled'].includes(status))throw Error('Original generation outcome is not terminal. Its request identity is retained for reconciliation.');
 let manifest=finishRemoteAnalysisRun(record.manifest,status,output);
 if(remote){const timestamp=remote.finishedAt??remote.updatedAt;manifest={...manifest,finishedAt:timestamp==null?null:new Date(timestamp).toISOString(),reconciliation:'original-durable-ledger'};}
 return {record:{...record,status:'acknowledged'},result:{...output,manifest}};
}
/** Reconcile first. Only an explicit user retry may POST the SAME original ID
 * after authenticated404: server reservation precedes execute and duplicate IDs
 * return the original result. Opening/reloading the panel never POSTs. */
export async function executeGenerationSubmission(record,{request,save=saveGenerationSubmission,allowSubmit=false,isCurrent=()=>true}={}){
 validate(record,record);
 if(record.status!=='prepared'){
  let remote;
  try{remote=verifiedLedger(record,await request(`/workspaces/${record.workspaceId}/computation-runs/${record.manifest.id}`));}
  catch(error){if(error.status!==404||!allowSubmit||record.status==='acknowledged')throw error;}
  if(remote){
   if(remote.status==='completed'&&remote.output||['failed','cancelled'].includes(remote.status)){const outcome=completed(record,remote.output??{error:remote.error,status:remote.status},remote);await save(outcome.record);return outcome;}
   throw Error(`Original generation ${remote.status||'unknown'}; its identity is retained. Inspect its recorded status before starting another run.`);
  }
 }
 if(!allowSubmit)return null;
 if(!isCurrent())throw Error('Generation context changed before dispatch. Original preparation retained.');
 const dispatched={...record,status:'dispatched'};await save(dispatched);
 if(!isCurrent())throw Error('Generation context changed before dispatch. Original identity retained.');
 const output=await request(`/workspaces/${record.workspaceId}/generate`,{...record.input,computation:record.authorization});
 const outcome=completed(dispatched,output);await save(outcome.record);return outcome;
}
