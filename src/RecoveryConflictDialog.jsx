import React,{useInsertionEffect,useLayoutEffect,useRef,useState} from 'react';
import Modal from './WorkspaceModal.jsx';
import {RecoveryInventory} from './ActionStatus.js';
import OriginalOperationRecovery from './OriginalOperationRecovery.jsx';
import PreservedConflictApplication from './PreservedConflictApplication.jsx';
import ConflictResolutionReferences from './ConflictResolutionReferences.jsx';
import RecoveryGroupNavigation from './RecoveryGroupNavigation.jsx';
import {useRecoveryOverview} from './recovery-overview-context.js';
import {download} from './api.js';

export default function RecoveryConflictDialog({store,identity,readLocalEntries,conflicts,range,readOnly,events=[],syncPaused=false,recoveryRetryStatus,onResumeExisting,onRetryExisting,onExportAll,onExportEntry,onArchive,onResolve,onPrepareConflict,onConfirmConflict,reviewScope,readConflictAttempt,subscribeConflictAttempts,conflictAttemptsSnapshot,onReadConflictStatus,conflictReferences,onClose,onInspectCopy,onOpenPreparation,readItemAction}) {
  const overview=useRecoveryOverview(),lifetime=useRef(null),controls=useRef(null),[reveal,setReveal]=useState(null),[notice,setNotice]=useState(null);
  useInsertionEffect(()=>{const token={owner:overview?.owner};lifetime.current=token;return()=>{if(lifetime.current===token)lifetime.current=null;};},[overview?.owner]);
  const current=()=>!!lifetime.current&&!!overview&&lifetime.current.owner===overview.owner&&overview.isCurrent()===true;
  const controlsOpen=!overview||reveal?.owner===overview.owner;
  const showControls=item=>{if(current())setReveal({owner:overview.owner,item});};
  useLayoutEffect(()=>{
    if(!overview||!current()||!controlsOpen||!controls.current)return;
    const item=reveal?.item,id=item?.kind==='server-conflict'?item.original.id:item?.kind==='journal'?item.original.request.id:item?.kind==='unknown-preparation'?item.original.operationId:null;
    const row=id?[...controls.current.querySelectorAll('[data-recovery-operation-id]')].find(node=>node.dataset.recoveryOperationId===id):null;
    (row||controls.current).focus({preventScroll:true});row?.scrollIntoView({block:'nearest'});
  },[reveal]);
  async function itemAction(item,source,explicitAction){
    const token=lifetime.current;if(!current()||source!==overview||overview.isItemCurrent(item)!==true)return;
    try{
      if(item.kind==='tool-input'&&explicitAction==='export-memory-tool-input'){const result=overview.exportMemoryToolInput(item.original.token);if(current()&&lifetime.current===token&&result.status==='ready')download('biolens-in-memory-tool-input.txt',result.text,'text/plain');else throw Error('The original in-memory tool input changed or is unavailable.');return;}
      if(item.kind==='tool-input'&&(item.recommendedAction==='export-tool-input'||explicitAction==='export-tool-input')){const result=overview.exportToolInput(item.original.token);if(current()&&lifetime.current===token&&result.status==='ready')download('biolens-original-tool-input-wrapper.json',result.text,'application/json');else throw Error('The original stored tool input changed or is unavailable. Its bytes remain retained.');return;}
      if(item.recommendedAction==='export-archive'){const result=overview.exportArchive(item.original.token);if(current()&&lifetime.current===token&&result.status==='ready')download('biolens-archived-original.json',result.text,'application/json');else throw Error('The original archive changed or is unavailable. Inspect it again.');}
      else if(item.recommendedAction==='export-original'&&['preparation','unrecognized-preparation'].includes(item.kind)){const result=overview.exportPreparation(item.original.exportToken);if(current()&&lifetime.current===token&&result.status==='ready')download('biolens-retained-preparation.json',result.text,'application/json');else throw Error('The original preparation cannot be exported from this view. It remains retained.');}
      else if(item.recommendedAction==='export-original'&&item.kind==='journal')onExportEntry?.(item.original);
      else if(item.recommendedAction==='read-saved-status'&&onReadConflictStatus)await onReadConflictStatus();
      else if(item.recommendedAction==='inspect-original-copy'&&onInspectCopy)onInspectCopy(item,overview);
      else if(['open-preparation','open-tool-input'].includes(item.recommendedAction)&&onOpenPreparation)onOpenPreparation(item,overview);
      else showControls(item);
    }catch(error){if(current()&&lifetime.current===token)setNotice({owner:overview.owner,text:error.message});}
  }
  return <Modal title="Recovery & conflicts" onClose={onClose}>
    {overview&&<><RecoveryGroupNavigation overview={overview} onAction={itemAction} readAction={readItemAction}/><button type="button" aria-expanded={controlsOpen} onClick={()=>showControls(null)}>Inspect original recovery controls</button>{notice?.owner===overview.owner&&<p role="status">{notice.text}</p>}</>}
    {controlsOpen&&<section aria-label="Original recovery controls" tabIndex={-1} ref={controls}>
    <ConflictResolutionReferences references={conflictReferences} onReadStatus={onReadConflictStatus}/>
    <RecoveryInventory store={store} identity={identity}>{recoveryCount=>{
      let entries=[],inventoryError='';
      if(overview){if(current()&&overview.journal.status==='known')entries=overview.journal.entries;else inventoryError=overview.journal.reason||'Current original journal inventory is unavailable.';}
      else if(recoveryCount>0)try{entries=readLocalEntries();if(!Array.isArray(entries))throw Error('Invalid local journal inventory');}catch(error){entries=[];inventoryError=error.message;}
      return <>
      <OriginalOperationRecovery resolutionReferences={conflictReferences} serverConflicts={conflicts} identity={identity} readLocalEntries={readLocalEntries} events={events} readOnly={readOnly} syncPaused={syncPaused} recoveryRetryStatus={recoveryRetryStatus} onResumeExisting={onResumeExisting} onRetryExisting={onRetryExisting} onExportEntry={onExportEntry}/>
      {inventoryError&&<p role="status">Local proposal inventory is unavailable: {inventoryError}. Existing originals were not removed; their absence has not been established.</p>}
      {(overview?entries.length>0:recoveryCount>0)&&!inventoryError&&<button onClick={onExportAll}>Export local pending operations</button>}
      {entries.filter(entry=>entry.status==='rejected'||entry.status==='conflict'&&!conflicts.some(conflict=>conflict.operationId===entry.request.id)).map(entry=><article key={entry.key} data-recovery-operation-id={entry.request.id} tabIndex={-1}>
        <h3>Unapplied local {entry.request.type} proposal</h3><p>{entry.error}</p><pre>{JSON.stringify(entry.request.payload,null,2)}</pre>
        {entry.status==='rejected'&&<p>The server rejected this request. Automatic retries are stopped, including after reload. Correct the cause and create a new operation if needed; this exact proposal remains available for export or local archival.</p>}
        <p>This operation was not applied. Export it before archiving if you want a portable copy. Archiving keeps a local copy and unblocks later queued operations.</p>
        <button onClick={()=>onExportEntry(entry)}>Export proposal</button>
        <button onClick={()=>onArchive(entry)}>Archive unapplied proposal locally</button>
      </article>)}
    </>;}}</RecoveryInventory>
    {conflicts.filter(conflict=>conflict.status==='open').length===0&&<p>No unresolved server conflicts. Local original requests and uncertain outcomes are listed above.</p>}
    {conflicts.filter(conflict=>conflict.status==='open').map(conflict=><PreservedConflictApplication key={conflict.id} conflict={conflict} range={range} readOnly={readOnly} onResolve={onResolve} onPrepareConflict={onPrepareConflict} onConfirmConflict={onConfirmConflict} reviewScope={reviewScope} readConflictAttempt={readConflictAttempt} subscribeConflictAttempts={subscribeConflictAttempts} conflictAttemptsSnapshot={conflictAttemptsSnapshot} onReadConflictStatus={onReadConflictStatus}/>)}
    </section>}
  </Modal>;
}
