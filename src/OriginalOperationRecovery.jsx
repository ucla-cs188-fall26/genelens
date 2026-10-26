import React,{useSyncExternalStore} from 'react';
const noResolutionSubscription=()=>()=>{},zeroResolutionSnapshot=()=>0;
import {workspaceFieldStore} from './workspace-field-owner.js';
import {recoveryInventorySummary} from './recovery-inventory-summary.js';
import {useWorkspaceField,useToolDraftStatus} from './use-workspace-field.js';
import {readSketchPreparation} from '../shared/sketch-preparation-draft.js';
import {MOTIF_BATCH_PANEL,readMotifPreparation} from '../shared/motif-annotation-preparation.js';
import {useRecoveryOverview} from './recovery-overview-context.js';

import {originalOperationInventory} from '../shared/original-operation-inventory.js';
export {originalOperationInventory};

export function OriginalOperationRecoveryView({queued,unknown,storageStatus,journalError,unrecognizedPreparation=false,unrecognizedRaw,unrecognizedPreparations=[],serverConflicts,resolutionSummary,privateReady=true,readOnly=false,syncPaused=false,recoveryRetryStatus,onResumeExisting,onRetryExisting,onExportEntry}){
 const active=['waiting','retrying'].includes(recoveryRetryStatus?.status);
 const hasUnrecognized=unrecognizedPreparation||unrecognizedPreparations.length>0;
 const summary=recoveryInventorySummary({queued,unknown,serverConflicts,privateReady,hasUnrecognized,journalError,storageStatus,additionalOriginalsComplete:!resolutionSummary||resolutionSummary.known});
 return <section aria-label="Original save operations">
  <h3>Original save operations</h3>
  <section aria-label="Recovery summary"><h4>Recovery summary</h4>
   <p>Inventory: {summary.state}.{summary.state!=='ready'?' Existing originals remain retained; absence has not been established.':''}</p>
   <p>Queued originals: {summary.queuedCount??'unavailable'}.</p>
   <p>Outcome-unknown preparation references: {summary.unknownCount??(privateReady?'not fully inventoried':'unavailable')}.</p>
   {resolutionSummary&&<p>Retained conflict resolution references: {privateReady&&resolutionSummary.known?resolutionSummary.count:privateReady?'not fully inventoried':'unavailable'}.</p>}
   <p>Open server conflicts: {summary.serverCount??'unavailable'}.</p>
   <small>Counts describe separate categories. A retained original request may also have a server conflict.</small>
  </section>
  {queued.length>0&&<><p>These original requests are retained locally. Delivery or acknowledgment is pending; they may already have reached the server. Recovery keeps their exact IDs rather than creating replacements.</p>
   <button disabled={readOnly||!syncPaused||active||!onResumeExisting} onClick={onResumeExisting}>Resume syncing original operations</button>
   <button disabled={readOnly||syncPaused||active||!onRetryExisting} onClick={onRetryExisting}>Retry original operations</button>
   {active&&<small role="status">Original recovery is already {recoveryRetryStatus.status}; no additional retry was started.</small>}
   {queued.map(entry=><article key={entry.key} data-recovery-operation-id={entry.request.id} tabIndex={-1}><h4>Original {entry.request.type} · {entry.request.id}</h4><p>Status: {entry.status}{entry.error?' · '+entry.error:''}</p><p>Do not recreate this preparation while its original request is unresolved. Earlier rejected or conflicting operations may need review before delivery can continue.</p><button disabled={!onExportEntry} onClick={()=>onExportEntry(entry)}>Export original operation</button></article>)}
  </>}
  {unknown.map(item=><article key={item.kind+':'+item.operationId}><h4>Outcome unknown · {item.operationId}</h4><p>Original type: {item.type} · preparation: {item.kind}.</p><p>No unique matching canonical acknowledgment or recoverable journal request is currently available. Missing or ambiguous evidence is not proof that this request was never issued. It may still complete; do not create a replacement or discard its original reference to bypass this uncertainty.</p><textarea aria-label={'Original operation reference '+item.operationId} readOnly rows={8} value={JSON.stringify({workspaceId:item.workspaceId,userId:item.userId,operationId:item.operationId,type:item.type,payloadDigest:item.payloadDigest,...(item.kind==='motif-match-batch'?{batchId:item.batchId,runId:item.runId,itemKey:item.key}:{})},null,2)}/><p>Retain this reference for reconciliation with the saved workspace or server. There is no request body here to retry, and viewing this record sends nothing.</p></article>)}
  {journalError&&<p role="status">Local original request inventory is unavailable: {journalError}. Existing references were not removed and absence has not been established.</p>}
  {hasUnrecognized&&<p role="status">Original requests cannot be fully inventoried because unrecognized local preparation is retained. Its contents are not evidence of an empty inventory.</p>}
  {unrecognizedPreparation&&<section aria-label="Unrecognized motif preparation recovery"><p>Unrecognized local motif preparation retained. Its contents do not establish which requests were issued. Copy for review in Optimization studio; existing journal operations were not removed.</p><textarea aria-label="Unrecognized motif annotation preparation" readOnly value={JSON.stringify(unrecognizedRaw)}/></section>}
  {unrecognizedPreparations.map(item=><section key={item.kind} aria-label={`Unrecognized ${item.label} preparation recovery`}><p>Unrecognized local {item.label} preparation retained. Its contents do not establish which requests were issued. Copy for review; existing journal operations were not removed. Issued requests may still complete.</p><textarea aria-label={`Unrecognized ${item.label} preparation`} readOnly value={JSON.stringify(item.raw)}/></section>)}
  {summary.originalsComplete&&!queued.length&&!unknown.length&&(!resolutionSummary||resolutionSummary.count===0)&&<p>No queued original requests or outcome-unknown preparation references for this account and workspace.</p>}
  <small role="status">{storageStatus.message}</small>
 </section>;
}

export default function OriginalOperationRecovery(props){
 const overview=useRecoveryOverview();
 const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion),{workspaceId,userId}=props.identity||{};
 const ready=typeof workspaceId==='string'&&!!workspaceId&&typeof userId==='string'&&!!userId&&workspaceFieldStore.actorAvailable(userId);
 const references=props.resolutionReferences;useSyncExternalStore(references?.subscribe??noResolutionSubscription,references?.getSnapshot??zeroResolutionSnapshot,references?.getSnapshot??zeroResolutionSnapshot);
 let resolutionSummary;if(references){resolutionSummary={known:false,count:null};if(ready)try{const parsed=references.readAll();if(parsed.status==='absent')resolutionSummary={known:true,count:0};else if(parsed.status==='known'&&Array.isArray(parsed.record?.originals))resolutionSummary={known:true,count:parsed.record.originals.length};}catch{}}
 props={...props,resolutionSummary};
 if(overview){
  const current=overview.isCurrent()===true,records=overview.preparations,unknown=records.filter(record=>record.parsed.status==='unknown'),labels={'numeric-points':'numeric sketch','viewport-note':'viewport','inline-highlight':'highlight','motif-match-batch':'motif'};
  return <OriginalOperationRecoveryView {...props} queued={current?overview.inventory.queued:[]} unknown={current?overview.inventory.unknown:[]} privateReady={current} journalError={overview.journal.status==='known'?'':overview.journal.reason||'Current original journal inventory is unavailable.'} unrecognizedPreparations={current?unknown.map(record=>({kind:record.kind,label:labels[record.kind]||record.kind,raw:record.originalText??record.raw})):[]} storageStatus={{state:current?(overview.snapshot.status==='ready'?'ready':'partial'):'unavailable',message:current?'Original recovery sources are shared with the current recovery center.':'Verify the current account before reading its retained original requests.'}}/>;
 }
 if(!ready||workspaceFieldStore.actorVersion()!==epoch||!workspaceFieldStore.actorAvailable(userId))return <OriginalOperationRecoveryView {...props} queued={[]} unknown={[]} privateReady={false} storageStatus={{state:'unavailable',message:'Verify the current account before reading its retained original requests.'}}/>;
 return <OwnedOriginalOperationRecovery key={JSON.stringify([userId,workspaceId,epoch])} {...props} actorEpoch={epoch}/>;
}

function OwnedOriginalOperationRecovery({identity={},actorEpoch,readLocalEntries=()=>[],events=[],...props}){
 const {workspaceId,userId}=identity,owner=JSON.stringify([userId,workspaceId]);
 const [numeric]=useWorkspaceField(owner,'sketch-preparation:numeric-points','input',null);
 const [viewport]=useWorkspaceField(owner,'sketch-preparation:viewport-note','input',null);
 const [inline]=useWorkspaceField(owner,'sketch-preparation:inline-highlight','input',null);
 const [motif]=useWorkspaceField(owner,MOTIF_BATCH_PANEL,'input',null);
 const storageStatus=useToolDraftStatus(owner);
 const current=()=>workspaceFieldStore.actorVersion()===actorEpoch&&workspaceFieldStore.actorAvailable(userId);
 const unavailable=()=> <OriginalOperationRecoveryView {...props} queued={[]} unknown={[]} privateReady={false} storageStatus={{state:'unavailable',message:'Verify the current account before reading its retained original requests.'}}/>;
 if(!current())return unavailable();
 // Read inside this subscribed child, including when recoveryCount is zero.
 // Field metadata is only a reference; neither it nor this view sends requests.
 let entries=[],journalError='';try{entries=readLocalEntries();if(!Array.isArray(entries))throw Error('Invalid local journal inventory');}catch(error){entries=[];journalError=error.message;}
 if(!current())return unavailable();
 const inventory=originalOperationInventory({workspaceId,userId},[['numeric-points',numeric],['viewport-note',viewport],['inline-highlight',inline],['motif-match-batch',motif]],entries,events),motifParsed=readMotifPreparation(motif,{workspaceId,userId});
 const unrecognizedPreparations=[['numeric-points','numeric sketch',numeric],['viewport-note','viewport',viewport],['inline-highlight','highlight',inline]].flatMap(([kind,label,value])=>readSketchPreparation(value,{workspaceId,userId},kind).status==='unknown'?[{kind,label,raw:value}]:[]);
 if(!current())return unavailable();
 return <OriginalOperationRecoveryView {...props} {...inventory} storageStatus={storageStatus} journalError={journalError} unrecognizedPreparation={motifParsed.status==='unknown'} unrecognizedRaw={motifParsed.raw} unrecognizedPreparations={unrecognizedPreparations}/>;
}


