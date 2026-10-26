import React from 'react';
import Modal from './WorkspaceModal.jsx';
import {RecoveryInventory} from './ActionStatus.js';
import OriginalOperationRecovery from './OriginalOperationRecovery.jsx';
import PreservedConflictApplication from './PreservedConflictApplication.jsx';
import ConflictResolutionReferences from './ConflictResolutionReferences.jsx';

export default function RecoveryConflictDialog({store,identity,readLocalEntries,conflicts,range,readOnly,events=[],syncPaused=false,recoveryRetryStatus,onResumeExisting,onRetryExisting,onExportAll,onExportEntry,onArchive,onResolve,onPrepareConflict,onConfirmConflict,reviewScope,readConflictAttempt,subscribeConflictAttempts,conflictAttemptsSnapshot,onReadConflictStatus,conflictReferences,onClose}) {
  return <Modal title="Recovery & conflicts" onClose={onClose}>
    <ConflictResolutionReferences references={conflictReferences} onReadStatus={onReadConflictStatus}/>
    <RecoveryInventory store={store} identity={identity}>{recoveryCount=>{
      let entries=[],inventoryError='';
      if(recoveryCount>0)try{entries=readLocalEntries();if(!Array.isArray(entries))throw Error('Invalid local journal inventory');}catch(error){entries=[];inventoryError=error.message;}
      return <>
      <OriginalOperationRecovery resolutionReferences={conflictReferences} serverConflicts={conflicts} identity={identity} readLocalEntries={readLocalEntries} events={events} readOnly={readOnly} syncPaused={syncPaused} recoveryRetryStatus={recoveryRetryStatus} onResumeExisting={onResumeExisting} onRetryExisting={onRetryExisting} onExportEntry={onExportEntry}/>
      {inventoryError&&<p role="status">Local proposal inventory is unavailable: {inventoryError}. Existing originals were not removed; their absence has not been established.</p>}
      {recoveryCount>0&&!inventoryError&&<button onClick={onExportAll}>Export local pending operations</button>}
      {entries.filter(entry=>entry.status==='rejected'||entry.status==='conflict'&&!conflicts.some(conflict=>conflict.operationId===entry.request.id)).map(entry=><article key={entry.key}>
        <h3>Unapplied local {entry.request.type} proposal</h3><p>{entry.error}</p><pre>{JSON.stringify(entry.request.payload,null,2)}</pre>
        {entry.status==='rejected'&&<p>The server rejected this request. Automatic retries are stopped, including after reload. Correct the cause and create a new operation if needed; this exact proposal remains available for export or local archival.</p>}
        <p>This operation was not applied. Export it before archiving if you want a portable copy. Archiving keeps a local copy and unblocks later queued operations.</p>
        <button onClick={()=>onExportEntry(entry)}>Export proposal</button>
        <button onClick={()=>onArchive(entry)}>Archive unapplied proposal locally</button>
      </article>)}
    </>;}}</RecoveryInventory>
    {conflicts.filter(conflict=>conflict.status==='open').length===0&&<p>No unresolved server conflicts. Local original requests and uncertain outcomes are listed above.</p>}
    {conflicts.filter(conflict=>conflict.status==='open').map(conflict=><PreservedConflictApplication key={conflict.id} conflict={conflict} range={range} readOnly={readOnly} onResolve={onResolve} onPrepareConflict={onPrepareConflict} onConfirmConflict={onConfirmConflict} reviewScope={reviewScope} readConflictAttempt={readConflictAttempt} subscribeConflictAttempts={subscribeConflictAttempts} conflictAttemptsSnapshot={conflictAttemptsSnapshot} onReadConflictStatus={onReadConflictStatus}/>)}
  </Modal>;
}
