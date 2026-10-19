import React from "react";
import { ActionStatusText } from './ActionStatus.js';

export default function WorkspaceStatusbar({ actionStatus, statusIdentity, draftPending, busy, viewDirty, online, syncPaused, syncError, canToggleSync, onToggleSync, retryState, retryAttempt, retryNextDelay, onRetry, onReviewRejected, source, unknownSequence, genome, chrom, sequenceLength }) {
  return (
          <footer className="app-footer studio-statusbar">
            <span className="save-state">
              <span className={"status-dot " + (!online ? "offline" : "")} />
              <ActionStatusText store={actionStatus} identity={statusIdentity} draftPending={draftPending} busy={busy} viewDirtyRef={viewDirty} online={online} footer syncPaused={syncPaused}/>
              <button onClick={onToggleSync} disabled={!canToggleSync} title="Pause queued document writes and draft retries; navigation remains available. Already sent requests may finish.">{syncPaused?'Resume syncing':'Pause syncing'}</button>
              {syncError&&<span role="alert">{syncError}</span>}
              {retryState==='exhausted'&&<button onClick={onRetry}>Retry pending saves</button>}
              {retryState==='permanent'&&<button onClick={onReviewRejected}>Review rejected saves</button>}
              {['waiting','retrying','exhausted','permanent'].includes(retryState)&&<span role="status">{retryState==='waiting'?`Automatic save retry ${retryAttempt+1}/3 in ${retryNextDelay/1000}s`:retryState==='retrying'?`Automatic save retry ${retryAttempt}/3`:retryState==='exhausted'?'Automatic save retries exhausted; draft retained. Use Retry pending saves to try again.':'Automatic save retry stopped; review the retained operation.'}</span>}
            </span>
            <span>
              {source === "SIMULATED" ? (unknownSequence ? "SIMULATED · unknown sequence shown as N" : "SIMULATED · synthetic sequence") : genome === "custom" ? "Project sequence · custom coordinates" : "UCSC reference data · source evidence mapped to working copies"} · Schematic
            </span>
            <span>
              {genome} · {chrom} ·{" "}
              {sequenceLength.toLocaleString()} bp
            </span>
          </footer>
  );
}
