import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
import {JOURNAL_LIMITS} from './recovery-journal-limits.js';
export const CONFLICT_REFERENCE_SCHEMA='biolens-conflict-resolution-reference/1';
export const CONFLICT_REFERENCE_PANEL='conflict-resolution-preparation';
const limit=262144-256,hash=value=>bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(value))));
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value),keys=(value,names)=>object(value)&&Object.keys(value).length===names.length&&names.every(name=>Object.hasOwn(value,name));
const id=value=>typeof value==='string'&&value.length>0&&value.length<=128,integer=value=>Number.isSafeInteger(value)&&value>=0,digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const encode=value=>{if(value===undefined)return ['undefined'];if(value===null||['string','boolean'].includes(typeof value)||typeof value==='number'&&Number.isFinite(value))return [typeof value,value];throw Error('Original conflict fields cannot be retained exactly.');};
const fields=conflict=>[conflict?.id,conflict?.operationId,conflict?.parentRevision,conflict?.actor,conflict?.payload?.start,conflict?.payload?.end,conflict?.payload?.sequence].map(encode);
const referenceKeys=['conflictId','parentRevision','conflictDigest','requestRevision','resolution','start','end','insertedLength','payloadDigest'];
function valid(reference){return keys(reference,referenceKeys)&&id(reference.conflictId)&&integer(reference.parentRevision)&&digest(reference.conflictDigest)&&integer(reference.requestRevision)&&['apply-reviewed','keep-current'].includes(reference.resolution)&&integer(reference.start)&&integer(reference.end)&&reference.end>=reference.start&&integer(reference.insertedLength)&&digest(reference.payloadDigest);}
export function makeConflictResolutionReference(input){
 const payload=input?.payload,conflict=input?.conflict;
 if(!id(input?.workspaceId)||!id(input?.actor)||!id(conflict?.id)||!integer(conflict.parentRevision)||!integer(input.revision)||!payload||typeof payload.sequence!=='string'||payload.sequence!==conflict.payload?.sequence)throw Error('Original conflict request cannot be retained exactly.');
 const reference={conflictId:conflict.id,parentRevision:conflict.parentRevision,conflictDigest:hash(fields(conflict)),requestRevision:input.revision,resolution:input.resolution,start:payload.start,end:payload.end,insertedLength:payload.sequence.length,payloadDigest:hash([payload.start,payload.end,payload.sequence])};
 if(!valid(reference))throw Error('Original conflict reference is invalid.');return Object.freeze(reference);
}
export function makeConflictResolutionReferences(identity,originals=[]){
 if(!keys(identity,['workspaceId','userId'])||!id(identity.workspaceId)||!id(identity.userId)||!Array.isArray(originals)||originals.length>JOURNAL_LIMITS.entries||originals.some(value=>!valid(value))||new Set(originals.map(value=>value.conflictId)).size!==originals.length)throw Error('Original conflict references are invalid or full.');
 const record=Object.freeze({schema:CONFLICT_REFERENCE_SCHEMA,identity:Object.freeze({...identity}),originals:Object.freeze(originals.map(value=>Object.freeze({...value})))});if(new TextEncoder().encode(JSON.stringify(record)).length>limit)throw Error('Original conflict references exceed existing local field capacity.');return record;
}
export function readConflictResolutionReferences(value,identity){
 if(value===null)return {status:'absent'};
 try{if(!keys(value,['schema','identity','originals'])||value.schema!==CONFLICT_REFERENCE_SCHEMA||value.identity?.workspaceId!==identity.workspaceId||value.identity?.userId!==identity.userId)throw Error('Unknown original references.');return {status:'known',record:makeConflictResolutionReferences(value.identity,value.originals)};}catch{return {status:'unknown',raw:value};}
}
export function conflictReferenceAcknowledged(reference,identity,work){
 try{
  if(!valid(reference)||work?.id!==identity.workspaceId||!integer(work.revision)||!Array.isArray(work.events)||!Array.isArray(work.conflicts))return false;
  const matches=work.conflicts.filter(value=>value?.id===reference.conflictId);if(matches.length!==1)return false;const conflict=matches[0],receipt=conflict.resolutionReceipt,applied=reference.resolution==='apply-reviewed';
  if(conflict.status!=='resolved'||hash(fields(conflict))!==reference.conflictDigest||conflict.resolution!==reference.resolution||conflict.resolvedBy!==identity.userId||receipt?.schema!==1||receipt.actor!==identity.userId||receipt.requestRevision!==reference.requestRevision||receipt.resolution!==reference.resolution)return false;
  if(typeof conflict.payload?.sequence!=='string'||hash([reference.start,reference.end,conflict.payload.sequence])!==reference.payloadDigest||conflict.payload.sequence.length!==reference.insertedLength)return false;
  const event=id=>{const found=work.events.filter(value=>value?.id===id);return found.length===1?found[0]:null;},resolution=event(receipt.resolutionEventId),edit=applied?event(receipt.editEventId):null;
  if(!resolution||resolution.type!=='conflictResolution'||resolution.userId!==identity.userId||resolution.revision!==reference.requestRevision+(applied?2:1)||work.events[resolution.revision-1]!==resolution||work.revision<resolution.revision||resolution.payload?.id!==reference.conflictId||resolution.payload?.resolution!==reference.resolution||resolution.payload?.parentRevision!==reference.parentRevision)return false;
  return applied?!!edit&&edit.type==='edit'&&edit.userId===identity.userId&&edit.revision===reference.requestRevision+1&&work.events[edit.revision-1]===edit&&edit.payload?.conflictId===reference.conflictId&&hash([edit.payload.start,edit.payload.end,edit.payload.sequence])===reference.payloadDigest&&edit.payload.sequence.length===reference.insertedLength:receipt.editEventId===null;
 }catch{return false;}
}
