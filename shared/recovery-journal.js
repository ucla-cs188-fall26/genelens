import {canonicalInput} from './analysis-run.js';
import {validateUndoIntent} from './retained-undo.js';
import {JOURNAL_LIMITS} from './recovery-journal-limits.js';
export {JOURNAL_LIMITS} from './recovery-journal-limits.js';
const TYPES=new Set(['edit','annotation','updateAnnotation','restoreAnnotation','removeAnnotation','freeformAnnotation','removeFreeformAnnotation','overlay','view','selection','load','rename','analysis','restore','track','removeTrack','research']);
const validId=value=>typeof value==='string'&&value.length>0&&value.length<=128;
export function journalKey({workspaceId,userId,id}){
  if(![workspaceId,userId,id].every(validId))throw new Error('Recovery operation identity is invalid.');
  return [userId,workspaceId,id].map(encodeURIComponent).join(':');
}
function jsonClone(value){
  const text=JSON.stringify(value,(_,item)=>{if(['function','symbol','bigint','undefined'].includes(typeof item)||typeof item==='number'&&!Number.isFinite(item))throw new Error('Recovery payload must contain finite JSON values.');return item;});
  if(text===undefined)throw new Error('Recovery payload is missing.');
  return JSON.parse(text);
}
export function createRecoveryEntry(request,now=Date.now()){
  const {workspaceId,userId,id,revision,type,payload}=request||{};
  const key=journalKey({workspaceId,userId,id});
  const intent=type==='undo'||type==='redo';
  if(!Number.isSafeInteger(revision)||revision<0||(!TYPES.has(type)&&!intent)||!payload||typeof payload!=='object'||Array.isArray(payload))throw new Error('Invalid document operation for recovery.');
  if(intent)validateUndoIntent({id,revision,redo:type==='redo',payload});
  const entry={version:1,key,request:jsonClone({workspaceId,userId,id,revision,type,payload}),status:'queued',createdAt:now,updatedAt:now};
  if(new TextEncoder().encode(JSON.stringify(entry)).length>JOURNAL_LIMITS.bytes)throw new Error('This operation exceeds the local recovery size limit.');
  return entry;
}
export function enqueueRecovery(entries,request,now=Date.now()){
  const entry=createRecoveryEntry(request,Math.max(now,...entries.map(item=>item.createdAt+1))),existing=entries.find(item=>item.key===entry.key);
  if(existing){if(canonicalInput(existing.request)!==canonicalInput(entry.request))throw new Error('An operation ID cannot be reused for different content.');return structuredClone(entries);}
  const next=[...entries,entry];
  if(next.length>JOURNAL_LIMITS.entries||new TextEncoder().encode(JSON.stringify(next)).length>JOURNAL_LIMITS.bytes)throw new Error('Local recovery storage is full. Reconnect or export pending operations before continuing.');
  return structuredClone(next);
}
/** Explicit editor retry may outlive presentation revisions, but must resend the
 * original request, not rebase its ID onto a new parent or changed payload. */
export function originalRecoveryRequest(entries,request){
  const key=journalKey(request),existing=entries.find(entry=>entry.key===key);
  if(!existing)return request; // ordinary enqueue validates/serializes once
  const proposed=createRecoveryEntry(request);
  if(existing.status==='conflict')throw new Error('This operation has a conflict. Review it before retrying.');
  if(existing.status==='rejected')throw new Error('This operation was rejected. Review it before retrying.');
  const originalParent={...proposed.request,revision:existing.request.revision};
  if(canonicalInput(originalParent)!==canonicalInput(existing.request))throw new Error('An operation ID cannot be reused for different content.');
  return structuredClone(existing.request);
}
export function updateRecovery(entry,change,now=Date.now()){
  if(!['queued','conflict','rejected'].includes(change.status))throw new Error('Invalid recovery status.');
  return {...structuredClone(entry),status:change.status,updatedAt:now,
    ...(change.error===undefined?{}:{error:String(change.error).slice(0,2000)}),
    ...(change.conflict===undefined?{}:{conflict:jsonClone(change.conflict)})};
}
export function orderedRecovery(entries,filter={}){
  return entries.filter(entry=>(!filter.workspaceId||entry.request.workspaceId===filter.workspaceId)&&(!filter.userId||entry.request.userId===filter.userId))
    .sort((a,b)=>a.createdAt-b.createdAt||a.key.localeCompare(b.key)).map(entry=>structuredClone(entry));
}
export function readRecoveryEntry(value){
  const entry=typeof value==='string'?JSON.parse(value):value;
  if(entry?.version!==1||!['queued','conflict','rejected'].includes(entry.status)||!Number.isFinite(entry.createdAt)||!Number.isFinite(entry.updatedAt))throw new Error('Unreadable local recovery record.');
  const checked=createRecoveryEntry(entry.request,entry.createdAt);
  if(checked.key!==entry.key)throw new Error('Local recovery identity mismatch.');
  return updateRecovery(checked,{status:entry.status,...(entry.error===undefined?{}:{error:entry.error}),...(entry.conflict===undefined?{}:{conflict:entry.conflict})},entry.updatedAt);
}
