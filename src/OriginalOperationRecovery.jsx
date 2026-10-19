import React from 'react';
import {useWorkspaceField,useToolDraftStatus} from './use-workspace-field.js';
import {readSketchPreparation,sketchAcknowledgementMatches,sketchJournalMatches} from '../shared/sketch-preparation-draft.js';

export function originalOperationInventory(identity,records,entries,events){
 entries=entries.filter(entry=>entry.request?.workspaceId===identity.workspaceId&&entry.request?.userId===identity.userId);
 const queued=entries.filter(entry=>entry.status==='queued');
 const unknown=[],claims=[];
 for(const [kind,value] of records){
  const parsed=readSketchPreparation(value,identity,kind);if(parsed.status!=='known')continue;
  for(const submission of parsed.record.submissions)claims.push({kind,submission});
 }
 if(!claims.length)return {queued,unknown};
 const ids=new Set(claims.map(item=>item.submission.operationId)),eventIndex=new Map(),journalIndex=new Map();
 for(const event of events){const id=event?.id;if(ids.has(id)){const group=eventIndex.get(id)||[];group.push(event);eventIndex.set(id,group);}}
 for(const entry of entries){const id=entry.request.id;if(ids.has(id)){const group=journalIndex.get(id)||[];group.push(entry);journalIndex.set(id,group);}}
 for(const {kind,submission} of claims){
  const acknowledgments=(eventIndex.get(submission.operationId)||[]).filter(event=>sketchAcknowledgementMatches(submission,kind,{workspaceId:identity.workspaceId,event}));
  const requests=(journalIndex.get(submission.operationId)||[]).filter(entry=>sketchJournalMatches(submission,kind,entry));
  if(acknowledgments.length===1||requests.length===1)continue;
  unknown.push({kind,...submission});
 }
 return {queued,unknown};
}

export function OriginalOperationRecoveryView({queued,unknown,storageStatus,journalError,readOnly=false,syncPaused=false,recoveryRetryStatus,onResumeExisting,onRetryExisting,onExportEntry}){
 const active=['waiting','retrying'].includes(recoveryRetryStatus?.status);
 return <section aria-label="Original save operations">
  <h3>Original save operations</h3>
  {queued.length>0&&<><p>These original requests are retained locally. Delivery or acknowledgment is pending; they may already have reached the server. Recovery keeps their exact IDs rather than creating replacements.</p>
   <button disabled={readOnly||!syncPaused||active||!onResumeExisting} onClick={onResumeExisting}>Resume syncing original operations</button>
   <button disabled={readOnly||syncPaused||active||!onRetryExisting} onClick={onRetryExisting}>Retry original operations</button>
   {active&&<small role="status">Original recovery is already {recoveryRetryStatus.status}; no additional retry was started.</small>}
   {queued.map(entry=><article key={entry.key}><h4>Original {entry.request.type} · {entry.request.id}</h4><p>Status: {entry.status}{entry.error?' · '+entry.error:''}</p><p>Do not recreate this preparation while its original request is unresolved. Earlier rejected or conflicting operations may need review before delivery can continue.</p><button disabled={!onExportEntry} onClick={()=>onExportEntry(entry)}>Export original operation</button></article>)}
  </>}
  {unknown.map(item=><article key={item.kind+':'+item.operationId}><h4>Outcome unknown · {item.operationId}</h4><p>Original type: {item.type} · preparation: {item.kind}.</p><p>No unique matching canonical acknowledgment or recoverable journal request is currently available. Missing or ambiguous evidence is not proof that this request was never issued. It may still complete; do not create a replacement or discard its original reference to bypass this uncertainty.</p><textarea aria-label={'Original operation reference '+item.operationId} readOnly rows={8} value={JSON.stringify({workspaceId:item.workspaceId,userId:item.userId,operationId:item.operationId,type:item.type,payloadDigest:item.payloadDigest},null,2)}/><p>Retain this reference for reconciliation with the saved workspace or server. There is no request body here to retry, and viewing this record sends nothing.</p></article>)}
  {journalError&&<p role="status">Local original request inventory is unavailable: {journalError}. Existing references were not removed and absence has not been established.</p>}
  {!journalError&&!queued.length&&!unknown.length&&<p>No queued original requests or outcome-unknown preparation references for this account and workspace.</p>}
  <small role="status">{storageStatus.message}</small>
 </section>;
}

export default function OriginalOperationRecovery({identity={},readLocalEntries=()=>[],events=[],...props}){
 const {workspaceId,userId}=identity,owner=JSON.stringify([userId,workspaceId]);
 const [numeric]=useWorkspaceField(owner,'sketch-preparation:numeric-points','input',null);
 const [viewport]=useWorkspaceField(owner,'sketch-preparation:viewport-note','input',null);
 const [inline]=useWorkspaceField(owner,'sketch-preparation:inline-highlight','input',null);
 const storageStatus=useToolDraftStatus(owner);
 // Read inside this subscribed child, including when recoveryCount is zero.
 // Field metadata is only a reference; neither it nor this view sends requests.
 let entries=[],journalError='';try{entries=readLocalEntries();if(!Array.isArray(entries))throw Error('Invalid local journal inventory');}catch(error){entries=[];journalError=error.message;}
 const inventory=originalOperationInventory({workspaceId,userId},[['numeric-points',numeric],['viewport-note',viewport],['inline-highlight',inline]],entries,events);
 return <OriginalOperationRecoveryView {...props} {...inventory} storageStatus={storageStatus} journalError={journalError}/>;
}
