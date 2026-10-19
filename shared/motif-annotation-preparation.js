import {JOURNAL_LIMITS} from './recovery-journal.js';
import {sketchPayloadDigest} from './sketch-preparation-draft.js';
import {declaredSourceVersion} from './local-layer-state.js';

export const MOTIF_BATCH_PANEL='optimization:motif-annotation';
const schema='biolens-motif-annotation/1',text=(v,n=128)=>typeof v==='string'&&v.length>0&&v.length<=n&&!/[\u0000-\u001f\u007f]/.test(v),digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),keys=(v,names)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(key=>names.includes(key));
export function readMotifPreparation(raw,identity){
 if(raw===null||raw===undefined)return {status:'absent',record:null};
 const unknown=()=>({status:'unknown',raw,record:null});
 if(!keys(raw,['schema','workspaceId','userId','batches'])||raw.schema!==schema||raw.workspaceId!==identity.workspaceId||raw.userId!==identity.userId||!text(raw.workspaceId)||!text(raw.userId)||!Array.isArray(raw.batches)||raw.batches.length>JOURNAL_LIMITS.entries)return unknown();
 let count=0;const ids=new Set(),batchIds=new Set();
 for(const batch of raw.batches){
  if(!keys(batch,['id','runId','inputHash','resultDigest','sourceKey','items'])||!text(batch.id)||batchIds.has(batch.id)||!text(batch.runId)||!digest(batch.inputHash)||!digest(batch.resultDigest)||!digest(batch.sourceKey)||!Array.isArray(batch.items)||!batch.items.length||batch.items.length>100)return unknown();batchIds.add(batch.id);const itemKeys=new Set();
  for(const item of batch.items){if(!keys(item,['key','operationId','payloadDigest','phase'])||!digest(item.key)||itemKeys.has(item.key)||!text(item.operationId,80)||ids.has(item.operationId)||!digest(item.payloadDigest)||!['prepared','submitted','unconfirmed','acknowledged'].includes(item.phase))return unknown();itemKeys.add(item.key);ids.add(item.operationId);if(++count>JOURNAL_LIMITS.entries)return unknown();}
 }
 try{if(new TextEncoder().encode(JSON.stringify(raw)).length>262144-256)return unknown();}catch{return unknown();}
 return {status:'known',record:raw};
}
export function motifPreparation(identity,batches=[]){const record={schema,...identity,batches};if(readMotifPreparation(record,identity).status!=='known')throw Error('Invalid or full motif annotation preparation. Original references were retained.');return record;}
export function motifBatchPlan(run,sourceKey,payloads,{uuid=()=>crypto.randomUUID()}={}){
 if(!run||!text(run.id)||!digest(run.inputHash)||!digest(sourceKey)||!Array.isArray(payloads)||!payloads.length||payloads.length>100)throw Error('A recorded current motif run and 1–100 original matches are required.');
 return {id:uuid(),runId:run.id,inputHash:run.inputHash,resultDigest:sketchPayloadDigest(payloads),sourceKey,items:payloads.map((payload,index)=>({key:sketchPayloadDigest({index,payload}),operationId:uuid(),payloadDigest:sketchPayloadDigest(payload),phase:'prepared'}))};
}
export const sameMotifBatch=(a,b)=>a.runId===b.runId&&a.inputHash===b.inputHash&&a.resultDigest===b.resultDigest&&a.sourceKey===b.sourceKey;
export const motifAnnotationSourceKey=state=>sketchPayloadDigest({genome:state.genome,chrom:state.chrom,start:state.start,revision:state.sequenceRevision?.id??null,length:state.sequence.length,sourceVersion:declaredSourceVersion(state),fallback:state.sequenceRevision?.id?null:sketchPayloadDigest(state.sequence)});
export function motifBatchReferences(record){return record.batches.flatMap(batch=>batch.items.filter(item=>['submitted','unconfirmed'].includes(item.phase)).map(item=>({...item,batchId:batch.id,runId:batch.runId,workspaceId:record.workspaceId,userId:record.userId,type:'annotation'})));}
export function motifBatchAcknowledged(item,identity,event){return event?.id===item.operationId&&event.userId===identity.userId&&event.type==='annotation'&&event.payload?.kind==='highlight';}
export function motifBatchJournalMatches(item,identity,entry){const r=entry?.request;if(r?.id!==item.operationId||r.workspaceId!==identity.workspaceId||r.userId!==identity.userId||r.type!=='annotation'||r.payload?.kind!=='highlight'||!['queued','conflict','rejected'].includes(entry.status))return false;try{return sketchPayloadDigest(r.payload)===item.payloadDigest;}catch{return false;}}
