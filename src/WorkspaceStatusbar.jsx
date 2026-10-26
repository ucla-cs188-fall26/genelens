import React from "react";
import { ActionStatusText } from './ActionStatus.js';
import RecoveryAttentionBadge from './RecoveryAttentionBadge.jsx';
import {SettingsControl,SettingsUnavailableTargets,useSettingsDestination} from './settings-destination-context.js';

export default function WorkspaceStatusbar({ actionStatus, statusIdentity, draftPending, busy, viewDirty, online, syncPaused, syncError, canToggleSync, onToggleSync, retryState, retryAttempt, retryNextDelay, onRetry, onReviewRejected, source, unknownSequence, genome, chrom, sequenceLength,commands }) {
  const destination=useSettingsDestination('settings.status');
  return (
          <footer className="app-footer studio-statusbar">
            <SettingsUnavailableTargets ids={['settings.status.retry']} available={retryState==='exhausted'} reason="Retry pending saves is available after automatic save retries are exhausted. Arrival did not resubmit an operation."/>
            <SettingsUnavailableTargets ids={['settings.status.review']} available={retryState==='permanent'} reason="Review rejected saves is available when a retained operation was permanently rejected."/>
            <span className="save-state" ref={destination.fieldRef} tabIndex={-1} data-settings-destination="settings.status" aria-label="Workspace save status">
              <span className={"status-dot " + (!online ? "offline" : "")} />
              <ActionStatusText store={actionStatus} identity={statusIdentity} draftPending={draftPending} busy={busy} viewDirtyRef={viewDirty} online={online} footer syncPaused={syncPaused}/>
              <RecoveryAttentionBadge commands={commands}/>
              <SettingsControl id="settings.status.sync" unavailableReason="Sync controls are unavailable for the current account/workspace."><button onClick={onToggleSync} disabled={!canToggleSync} title="Pause queued document writes and draft retries; navigation remains available. Already sent requests may finish.">{syncPaused?'Resume syncing':'Pause syncing'}</button></SettingsControl>
              {syncError&&<span role="alert">{syncError}</span>}
              {retryState==='exhausted'&&<SettingsControl id="settings.status.retry"><button onClick={onRetry}>Retry pending saves</button></SettingsControl>}
              {retryState==='permanent'&&<SettingsControl id="settings.status.review"><button onClick={onReviewRejected}>Review rejected saves</button></SettingsControl>}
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
