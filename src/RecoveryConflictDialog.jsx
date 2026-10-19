import React from 'react';
import Modal from './WorkspaceModal.jsx';
import {RecoveryInventory} from './ActionStatus.js';

export default function RecoveryConflictDialog({store,identity,readLocalEntries,conflicts,range,readOnly,onExportAll,onExportEntry,onArchive,onResolve,onClose}) {
  return <Modal title="Preserved edit proposals" onClose={onClose}>
    <RecoveryInventory store={store} identity={identity}>{recoveryCount=><>
      {recoveryCount>0&&<button onClick={onExportAll}>Export local pending operations</button>}
      {recoveryCount>0&&readLocalEntries().filter(entry=>entry.status==='rejected'||entry.status==='conflict'&&!conflicts.some(conflict=>conflict.operationId===entry.request.id)).map(entry=><article key={entry.key}>
        <h3>Unapplied local {entry.request.type} proposal</h3><p>{entry.error}</p><pre>{JSON.stringify(entry.request.payload,null,2)}</pre>
        {entry.status==='rejected'&&<p>The server rejected this request. Automatic retries are stopped, including after reload. Correct the cause and create a new operation if needed; this exact proposal remains available for export or local archival.</p>}
        <p>This operation was not applied. Export it before archiving if you want a portable copy. Archiving keeps a local copy and unblocks later queued operations.</p>
        <button onClick={()=>onExportEntry(entry)}>Export proposal</button>
        <button onClick={()=>onArchive(entry)}>Archive unapplied proposal locally</button>
      </article>)}
    </>}</RecoveryInventory>
    {conflicts.filter(conflict=>conflict.status==='open').length===0&&<p>No unresolved server proposals.</p>}
    {conflicts.filter(conflict=>conflict.status==='open').map(conflict=><article key={conflict.id}>
      <h3>{conflict.actorName} · revision {conflict.parentRevision}</h3><p>{conflict.reason}</p><pre>{JSON.stringify(conflict.payload,null,2)}</pre><p>Current selected project interval: [{range.start}, {range.end}). Applying uses this reviewed interval.</p>
      {['keep-current','apply-reviewed'].map(resolution=><button key={resolution} disabled={readOnly} onClick={()=>onResolve(conflict,resolution)}>{resolution==='keep-current'?'Keep current DNA':'Apply proposal to selected interval'}</button>)}
    </article>)}
  </Modal>;
}
