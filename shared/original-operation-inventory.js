import {readSketchPreparation,sketchAcknowledgementMatches,sketchJournalMatches} from './sketch-preparation-draft.js';
import {readMotifPreparation,motifBatchReferences,motifBatchAcknowledged,motifBatchJournalMatches} from './motif-annotation-preparation.js';
export function originalOperationInventory(identity,records,entries,events){
 entries=entries.filter(entry=>entry.request?.workspaceId===identity.workspaceId&&entry.request?.userId===identity.userId);
 const queued=entries.filter(entry=>entry.status==='queued');
 const unknown=[],claims=[];
 for(const [kind,value] of records){
  if(kind==='motif-match-batch'){const parsed=readMotifPreparation(value,identity);if(parsed.status==='known')for(const submission of motifBatchReferences(parsed.record))claims.push({kind,submission});continue;}
  const parsed=readSketchPreparation(value,identity,kind);if(parsed.status!=='known')continue;
  for(const submission of parsed.record.submissions)claims.push({kind,submission});
 }
 if(!claims.length)return {queued,unknown};
 const ids=new Set(claims.map(item=>item.submission.operationId)),eventIndex=new Map(),journalIndex=new Map();
 for(const event of events){const id=event?.id;if(ids.has(id)){const group=eventIndex.get(id)||[];group.push(event);eventIndex.set(id,group);}}
 for(const entry of entries){const id=entry.request.id;if(ids.has(id)){const group=journalIndex.get(id)||[];group.push(entry);journalIndex.set(id,group);}}
 for(const {kind,submission} of claims){
  const acknowledgments=(eventIndex.get(submission.operationId)||[]).filter(event=>kind==='motif-match-batch'?motifBatchAcknowledged(submission,identity,event):sketchAcknowledgementMatches(submission,kind,{workspaceId:identity.workspaceId,event}));
  const requests=(journalIndex.get(submission.operationId)||[]).filter(entry=>kind==='motif-match-batch'?motifBatchJournalMatches(submission,identity,entry):sketchJournalMatches(submission,kind,entry));
  if(kind==='motif-match-batch'&&(acknowledgments.length>1||requests.length>1)){unknown.push({kind,...submission});continue;}
  if(acknowledgments.length===1||requests.length===1)continue;
  unknown.push({kind,...submission});
 }
 return {queued,unknown};
}


