import {canonicalInput,createAnalysisRun,finishRemoteAnalysisRun,analysisExecutionStatus,inputHash} from './analysis-run.js';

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
 if(raw===null)return {schema:2,userId:identity.userId,workspaceId:identity.workspaceId,epoch:'legacy',records:[]};
 const value=JSON.parse(raw);
 if(value.schema===1)return {schema:2,userId:identity.userId,workspaceId:identity.workspaceId,epoch:'legacy',records:[{...validate(value,identity),recoveryEpoch:'legacy'}],legacyRaw:raw};
 if(value.schema!==2||value.userId!==identity.userId||value.workspaceId!==identity.workspaceId||!Array.isArray(value.records)||value.records.length>32)throw Error('Unrecognized generation recovery inventory retained. Export the original recovery before review.');
 const epoch=value.epoch??'legacy';
 if(typeof epoch!=='string'||!(/^[A-Za-z0-9_-]{1,100}$/).test(epoch))throw Error('Unrecognized generation recovery epoch retained.');
 const ids=new Set();for(const record of value.records){validate(record,identity);if((record.recoveryEpoch??'legacy')!==epoch)throw Error('Generation recovery epoch mismatch requires review.');if(ids.has(record.manifest.id))throw Error('Duplicate generation identities require recovery review.');ids.add(record.manifest.id);}
 return {...value,epoch,records:value.records.map(record=>record.recoveryEpoch?record:{...record,recoveryEpoch:epoch})};
}
export function readGenerationSubmissions(identity,storage=globalThis.localStorage){return !identity.userId||!identity.workspaceId?[]:journal(identity,storage).records;}
export function readGenerationSubmission(identity,storage=globalThis.localStorage,input=null){
 const records=readGenerationSubmissions(identity,storage);
 return input===null?records.at(-1)||null:records.findLast(record=>record.status!=='acknowledged'&&canonicalInput(record.input)===input)||null;
}
export function generationSubmissionRaw(identity,storage=globalThis.localStorage){return storage.getItem(key(identity));}
const terminal=status=>['completed','failed','cancelled'].includes(status);
const requireCurrent=isCurrent=>{if(!isCurrent())throw Error('Generation recovery context changed. The original local recovery was retained.');};
function rotateJournal(value){const epoch=globalThis.crypto.randomUUID();return {...value,epoch,records:value.records.map(record=>({...record,recoveryEpoch:epoch}))};}
function adoptionReceipt(receipt,record,digest){
 if(receipt?.schema!==1||receipt.kind!=='generation-terminal-adoption'||receipt.actorId!==record.userId||receipt.workspaceId!==record.workspaceId||receipt.runId!==record.manifest.id||receipt.preparationSha256!==digest||receipt.inputHash!==record.manifest.inputHash||!terminal(receipt.status)||receipt.provenance!=='client-preparation-recorded-not-reference-certified')throw Error('Original generation archive receipt does not match. Local recovery was retained.');
 return receipt;
}
/** Archive only the exact acknowledged preparation, never infer it from today's
 * DNA or delete an unresolved identity. The server ledger remains authoritative. */
export async function archiveGenerationSubmission(record,{request,storage=globalThis.localStorage,isCurrent=()=>true}={}){
 validate(record,record);if(record.status!=='acknowledged')throw Error('Only acknowledged terminal generation requests can be archived. Unresolved identities must remain recoverable.');
 const expected=await journalLock(record,()=>{
  requireCurrent(isCurrent);const value=journal(record,storage),current=value.records.find(item=>item.manifest.id===record.manifest.id);
  if(!current||canonicalInput(current)!==canonicalInput(record))throw Error('Original generation recovery changed before archival.');
  // Operational tab retirement is not immutable scientific preparation. An
  // unrelated archive may rotate it before a lost-response retry.
  const {recoveryEpoch,...preparation}=current;
  return {epoch:value.epoch,local:structuredClone(current),preparation:structuredClone(preparation)};
 });
 const digest=await inputHash(expected.preparation);requireCurrent(isCurrent);
 const adopted=await request(`/workspaces/${record.workspaceId}/computation-runs/${record.manifest.id}/generation-recovery-archive`,{preparation:expected.preparation,preparationSha256:digest});
 if(canonicalInput(adopted?.preparation)!==canonicalInput(expected.preparation))throw Error('Adopted original preparation does not match. Local recovery was retained.');
 const receipt=adoptionReceipt(adopted?.receipt,record,digest);
 requireCurrent(isCurrent);
 const remote=verifiedLedger(record,await request(`/workspaces/${record.workspaceId}/computation-runs/${record.manifest.id}`));
 if(!terminal(remote.status)||remote.status!==receipt.status||canonicalInput(remote.recoveryArchive?.preparation)!==canonicalInput(expected.preparation)||canonicalInput(remote.recoveryArchive?.receipt)!==canonicalInput(receipt)||await inputHash(remote.recoveryArchive.preparation)!==digest)throw Error('Durable original preparation could not be verified. Local recovery was retained.');
 return journalLock(record,()=>{
  requireCurrent(isCurrent);const value=journal(record,storage),index=value.records.findIndex(item=>item.manifest.id===record.manifest.id);
  if(value.epoch!==expected.epoch||index<0||canonicalInput(value.records[index])!==canonicalInput(expected.local))throw Error('Original generation recovery changed during archival. Its durable copy exists; reread local recovery before retrying.');
  const remaining=rotateJournal({...value,records:value.records.filter((_,at)=>at!==index)});writeJournal(remaining,storage);
  return {receipt,records:remaining.records};
 });
}
async function verifiedRecoveryState(identity,state){
 const validRun=run=>run&&typeof run.id==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(run.id)&&typeof run.status==='string'&&run.status.length<=80&&/^[a-f0-9]{64}$/.test(run.inputHash)&&(run.preparationSha256===null||/^[a-f0-9]{64}$/.test(run.preparationSha256));
 if(state?.schema!==1||state.actorId!==identity.userId||state.workspaceId!==identity.workspaceId||!Array.isArray(state.ledger)||state.ledger.length>1000||!state.ledger.every(validRun)||new Set(state.ledger.map(run=>run.id)).size!==state.ledger.length||await inputHash(state.ledger)!==state.ledgerSha256)throw Error('Authenticated generation recovery ledger does not match its recorded digest. Original local recovery was retained.');
 const unresolved=state.ledger.filter(run=>!terminal(run.status));
 if(unresolved.length)throw Error(`Original generation identities remain unresolved: ${unresolved.slice(0,8).map(run=>run.id).join(', ')}${unresolved.length>8?' …':''}. Inspect their recorded status before resetting unreadable recovery.`);
 return state;
}
async function rawDigest(raw){const hash=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));return [...new Uint8Array(hash)].map(byte=>byte.toString(16).padStart(2,'0')).join('');}
/** Deliberate unreadable-inventory recovery: preserve opaque original content on
 * the server, reconcile its actor's ledger, then reset only an unchanged raw key.
 * This neither cancels jobs nor proves a later remote job cannot appear. */
export async function quarantineGenerationRecovery(identity,{request,storage=globalThis.localStorage,isCurrent=()=>true}={}){
 if(!identity.userId||!identity.workspaceId)throw Error('Verified account and workspace are required for recovery review.');
 const raw=await journalLock(identity,()=>{
  requireCurrent(isCurrent);const original=storage.getItem(key(identity));if(original===null)throw Error('No unreadable generation recovery exists.');
  let readable=false;try{journal(identity,storage);readable=true;}catch{}
  if(readable)throw Error('Readable generation requests must be individually reconciled or archived, not reset.');
  if(new TextEncoder().encode(original).length>1_000_000)throw Error('Unreadable recovery exceeds the 1 MB quarantine transport limit. Original content remains local; export it for reviewed recovery.');
  return original;
 });
 const rawSha256=await rawDigest(raw),state=await verifiedRecoveryState(identity,await request(`/workspaces/${identity.workspaceId}/generation-recovery-state`));requireCurrent(isCurrent);
 const requestId='generation-quarantine-'+(await inputHash({userId:identity.userId,workspaceId:identity.workspaceId,rawSha256,ledgerSha256:state.ledgerSha256})).slice(0,40);
 const stored=await request(`/workspaces/${identity.workspaceId}/generation-recovery-quarantines`,{requestId,raw,rawSha256,ledgerSha256:state.ledgerSha256}),receipt=stored?.receipt;
 if(receipt?.schema!==1||receipt.kind!=='generation-journal-quarantine'||receipt.id!==requestId||receipt.actorId!==identity.userId||receipt.workspaceId!==identity.workspaceId||receipt.rawSha256!==rawSha256||receipt.ledgerSha256!==state.ledgerSha256||receipt.missingProvenance!==true||!Array.isArray(receipt.unknownRunIds)||receipt.unknownRunIds.length)throw Error('Durable quarantine receipt does not match. Original recovery was retained.');
 requireCurrent(isCurrent);
 const preserved=await request(`/workspaces/${identity.workspaceId}/generation-recovery-quarantines/${requestId}`);
 if(preserved?.raw!==raw||await rawDigest(preserved.raw)!==rawSha256||canonicalInput(preserved.receipt)!==canonicalInput(receipt)||canonicalInput(preserved.ledger)!==canonicalInput(state.ledger))throw Error('Original opaque recovery could not be verified in durable quarantine. Local recovery was retained.');
 const latest=await verifiedRecoveryState(identity,await request(`/workspaces/${identity.workspaceId}/generation-recovery-state`));
 if(latest.ledgerSha256!==state.ledgerSha256)throw Error('Generation ledger changed during quarantine review. Original local recovery was retained; reconcile again.');
 return journalLock(identity,()=>{
  requireCurrent(isCurrent);if(storage.getItem(key(identity))!==raw)throw Error('Generation recovery changed in another tab. Its newer content was not replaced.');
  const next={schema:2,userId:identity.userId,workspaceId:identity.workspaceId,epoch:globalThis.crypto.randomUUID(),records:[],quarantineReceipt:receipt};writeJournal(next,storage);
  return {receipt,records:[]};
 });
}
export async function archivedGenerationResult(remote,identity){
 const record=validate(remote?.recoveryArchive?.preparation,identity),digest=await inputHash(record);
 adoptionReceipt(remote.recoveryArchive.receipt,record,digest);verifiedLedger(record,remote);
 if(remote.status!==remote.recoveryArchive.receipt.status)throw Error('Archived receipt and original ledger terminal status disagree.');
 return completed(record,remote.output??{error:remote.error,status:remote.status},remote).result;
}
function inspectableGenerationLedger(remote,identity,runId){
 if(!identity.userId||!identity.workspaceId||typeof runId!=='string'||remote?.id!==runId||remote.userId!==identity.userId||remote.workspaceId!==identity.workspaceId||remote.action!=='generation'||remote.provider!=='local-generation'||!terminal(remote.status)||!remote.input||typeof remote.input!=='object'||Array.isArray(remote.input)||!(/^[a-f0-9]{64}$/).test(remote.inputHash))throw Error('Recorded generation identity or terminal status does not match this inspection.');
 return remote;
}
/** Read original ledger/preparation only. Missing client provenance is a separate
 * inspection, never a newly fabricated run or an applicable DNA proposal. */
export async function inspectGenerationRun(snapshot,identity,{runId=snapshot?.id,request,storage=globalThis.localStorage,isCurrent=()=>true}={}){
 const captured=structuredClone(inspectableGenerationLedger(snapshot,identity,runId));
 if(await inputHash(captured.input)!==captured.inputHash)throw Error('Recorded generation input digest does not match its immutable input.');
 requireCurrent(isCurrent);
 if(Object.hasOwn(captured,'recoveryArchive')){const result=await archivedGenerationResult(captured,identity);requireCurrent(isCurrent);return {kind:'result',result,record:null};}
 const ledgerOnly=reason=>({kind:'ledger-only',snapshot:captured,reason,clientSource:'unavailable',applicable:false});
 let record;
 try{
  record=readGenerationSubmissions(identity,storage).find(item=>item.manifest.id===runId);
  if(!record)return ledgerOnly('Original client preparation is unavailable locally and no archived preparation is recorded.');
  validate(record,identity);verifiedLedger(record,captured);
  const source=record.manifest.source;
  if(record.manifest.inputHash!==captured.inputHash||typeof source?.sequence!=='string'||!Number.isSafeInteger(source.start0)||!Number.isSafeInteger(source.end0)||source.start0<0||source.end0!==source.start0+source.sequence.length||await inputHash(source.sequence)!==source.sequenceHash)throw Error('Original client preparation integrity is unavailable.');
 }catch{return ledgerOnly('Original local recovery is unreadable or does not verify the recorded preparation. Its original raw content remains untouched.');}
 requireCurrent(isCurrent);
 const remote=inspectableGenerationLedger(await request(`/workspaces/${identity.workspaceId}/computation-runs/${runId}`),identity,runId);verifiedLedger(record,remote);
 if(remote.inputHash!==captured.inputHash||await inputHash(remote.input)!==captured.inputHash)throw Error('Original generation input changed during inspection.');
 // A newly observed archival attachment must validate too, not be ignored in
 // favor of local data when its provenance is malformed or conflicting.
 if(Object.hasOwn(remote,'recoveryArchive')){const result=await archivedGenerationResult(remote,identity);requireCurrent(isCurrent);return {kind:'result',result,record:null};}
 const outcome=completed(record,remote.output??{error:remote.error,status:remote.status},remote);requireCurrent(isCurrent);
 await saveGenerationSubmission(outcome.record,storage);requireCurrent(isCurrent);
 return {kind:'result',...outcome};
}
export async function inspectGenerationQuarantine(identity,id,{request}={}){
 if(!identity.userId||!identity.workspaceId||typeof id!=='string'||!(/^[A-Za-z0-9_-]{8,100}$/).test(id))throw Error('Verified actor, workspace and quarantine identity are required.');
 const item=await request(`/workspaces/${identity.workspaceId}/generation-recovery-quarantines/${id}`),receipt=item?.receipt;
 if(typeof item?.raw!=='string'||new TextEncoder().encode(item.raw).length>1_000_000||receipt?.schema!==1||receipt.kind!=='generation-journal-quarantine'||receipt.id!==id||receipt.actorId!==identity.userId||receipt.workspaceId!==identity.workspaceId||receipt.missingProvenance!==true||!Array.isArray(item.ledger)||item.ledger.length>1000||await rawDigest(item.raw)!==receipt.rawSha256||await inputHash(item.ledger)!==receipt.ledgerSha256)throw Error('Original quarantine content or ownership could not be verified.');
 return item;
}
function writeJournal(value,storage){const text=JSON.stringify(value);if(value.records.length>32||text.length>1_048_576)throw Error('Generation recovery inventory reached its 32-request / 1 MB limit. Original identities retained; no new generation dispatched.');storage.setItem(key(value),text);if(storage.getItem(key(value))!==text)throw Error('Generation recovery could not be verified locally. No new generation was dispatched.');}
export async function saveGenerationSubmission(record,storage=globalThis.localStorage){
 validate(record,record);
 return journalLock(record,()=>{
  const value=journal(record,storage),index=value.records.findIndex(item=>item.manifest.id===record.manifest.id),previous=value.records[index];
  if((record.recoveryEpoch??'legacy')!==value.epoch)throw Error('Generation recovery changed in another tab. Reread the original inventory before submitting or reconciling.');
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
export async function prepareGenerationSubmission({userId,workspaceId,input,state,authorization,storage=globalThis.localStorage}){
 if(!userId||!workspaceId)throw Error('Verified account and workspace are required for generation.');
 const recoveryEpoch=storage?journal({userId,workspaceId},storage).epoch:'legacy';
 const manifest=await createAnalysisRun({module:'function-to-DNA',input,state,workspaceId,modelVersion:input.modelId,outputType:'proposed-sequence'});
 return {schema:1,userId,workspaceId,recoveryEpoch,input:structuredClone(manifest.inputs),manifest,authorization:{...structuredClone(authorization),requestId:manifest.id},status:'prepared'};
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
