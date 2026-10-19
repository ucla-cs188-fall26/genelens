import {motifPreparation,readMotifPreparation,sameMotifBatch,motifBatchAcknowledged} from '../shared/motif-annotation-preparation.js';
import {sketchPayloadDigest} from '../shared/sketch-preparation-draft.js';
import {createOperationIssueTicket,isNeverIssuedFailure} from '../shared/never-issued-operation.js';

/** Metadata preparation only: this runner never replays a submitted request. */
export function createMotifAnnotationBatch({identity,read,update,storageStatus,isCurrent,submit,readEvidence,onStatus=()=>{}}){
 const parsed=()=>readMotifPreparation(read(),identity),say=message=>{if(isCurrent())onStatus(message);};
 const change=fn=>{let changed=false;update(raw=>{const p=readMotifPreparation(raw,identity);if(p.status==='unknown')return raw;const previous=p.record||motifPreparation(identity);const next=fn(previous);if(next===previous)return raw;motifPreparation(identity,next.batches);changed=true;return next;});return changed;};
 const itemChange=(batchId,id,fn)=>change(record=>{let changed=false;const batches=record.batches.map(batch=>batch.id!==batchId?batch:{...batch,items:batch.items.map(item=>{if(item.operationId!==id)return item;const next=fn(item);changed||=next!==item;return next;})});return changed?{...record,batches}:record;});
 function prepare(plan,{newBatch=false}={}){
  if(!isCurrent())return null;let chosen=null;
  change(record=>{chosen=newBatch?null:record.batches.findLast(batch=>sameMotifBatch(batch,plan));if(chosen)return record;chosen=plan;return motifPreparation(identity,[...record.batches,plan]);});
  if(!chosen)throw Error('Unrecognized motif preparation retained. Copy it before deliberate local discard.');
  return chosen;
 }
 function evidenceFor(batch){
  const evidence=readEvidence();if(evidence?.workspaceId!==identity.workspaceId||!Array.isArray(evidence.events)||!Array.isArray(evidence.journalEntries))throw Error('Original request evidence is unavailable; no replacement was sent.');
  const ids=new Set(batch.items.map(item=>item.operationId)),events=new Map(),journal=new Map();
  for(const event of evidence.events)if(ids.has(event?.id)){const list=events.get(event.id)||[];list.push(event);events.set(event.id,list);}
  for(const entry of evidence.journalEntries)if(ids.has(entry?.request?.id)){const list=journal.get(entry.request.id)||[];list.push(entry);journal.set(entry.request.id,list);}
  return {events,journal};
 }
 function reconcile(batchId){const batch=parsed().record?.batches.find(item=>item.id===batchId);if(!batch)return;const evidence=evidenceFor(batch);for(const item of batch.items){if(!['submitted','unconfirmed'].includes(item.phase))continue;const matches=(evidence.events.get(item.operationId)||[]).filter(event=>motifBatchAcknowledged(item,identity,event));if(matches.length===1)itemChange(batchId,item.operationId,current=>({...current,phase:'acknowledged'}));}}
 async function run(batchId,payloads){
  let batch=parsed().record?.batches.find(item=>item.id===batchId);if(!batch||sketchPayloadDigest(payloads)!==batch.resultDigest)throw Error('Original motif recipe changed; no annotation was sent.');
  try{reconcile(batchId);}catch(error){say(error.message);return {status:'unconfirmed'};}
  for(let index=0;index<batch.items.length;index++){
   if(!isCurrent())return {status:'retired'};
   batch=parsed().record?.batches.find(item=>item.id===batchId);const item=batch?.items[index];if(!item)return {status:'retired'};
   if(item.phase==='acknowledged')continue;
   if(item.phase!=='prepared'){say('An original motif annotation is unconfirmed. Review original requests; do not create a replacement.');return {status:'unconfirmed'};}
   if(sketchPayloadDigest(payloads[index])!==item.payloadDigest)throw Error('Original motif item changed.');
   let claimed=false;itemChange(batchId,item.operationId,current=>{if(!isCurrent()||current.phase!=='prepared')return current;claimed=true;return {...current,phase:'submitted'};});
   if(!claimed)return {status:'unconfirmed'};
   const unclaim=current=>current.phase==='submitted'&&current.key===item.key&&current.payloadDigest===item.payloadDigest?{...current,phase:'prepared'}:current;
   let status;try{status=storageStatus();}catch{status=null;}if(!status||!['saved','memory-pressure'].includes(status.state)){itemChange(batchId,item.operationId,unclaim);say('Motif preparation is memory-only; no request sent. Preserve or copy it before closing.');return {status:'not-issued'};}
   const exact=parsed().record?.batches.find(value=>value.id===batchId)?.items.find(value=>value.operationId===item.operationId);
   if(!isCurrent()||!exact||exact.phase!=='submitted'||exact.key!==item.key||exact.payloadDigest!==item.payloadDigest){itemChange(batchId,item.operationId,unclaim);return {status:'retired'};}
   const issueIdentity={operationId:item.operationId,...identity,type:'annotation'},issueTicket=createOperationIssueTicket(issueIdentity);
   say(`Saving original motif annotation ${index+1} of ${batch.items.length}.`);
   try{
    const event=await submit(payloads[index],{operationId:item.operationId,issueTicket});
    if(!motifBatchAcknowledged(item,identity,event))throw Error('Original motif acknowledgment is not verified.');
    itemChange(batchId,item.operationId,current=>({...current,phase:'acknowledged'}));
   }catch(error){const unissued=isNeverIssuedFailure(error,issueIdentity);itemChange(batchId,item.operationId,current=>({...current,phase:unissued?'prepared':'unconfirmed'}));say(unissued?'Motif annotation was not issued; preparation retained.':'Motif annotation outcome is unconfirmed. Review original requests; already issued requests may complete.');return {status:unissued?'not-issued':'unconfirmed'};}
  }
  say(`Completed ${batch.items.length} original motif annotations.`);return {status:'completed'};
 }
 function discardUnknown(expected){if(!isCurrent())return false;let removed=false;update(raw=>{if(readMotifPreparation(raw,identity).status!=='unknown'||JSON.stringify(raw)!==JSON.stringify(expected))return raw;removed=true;return null;});return removed;}
 function removeCompleted(batchId){if(!isCurrent())return false;const batch=parsed().record?.batches.find(value=>value.id===batchId);if(!batch||!batch.items.every(item=>item.phase==='acknowledged'))return false;const evidence=evidenceFor(batch);if(!batch.items.every(item=>(evidence.events.get(item.operationId)||[]).filter(event=>motifBatchAcknowledged(item,identity,event)).length===1)){say('Completed preparation cannot be removed without unique canonical acknowledgment evidence.');return false;}return change(record=>{if(!isCurrent())return record;const current=record.batches.find(value=>value.id===batchId);return current===batch?{...record,batches:record.batches.filter(value=>value.id!==batchId)}:record;});}
 return {read:parsed,prepare,run,reconcile,discardUnknown,removeCompleted};
}
