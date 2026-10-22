import React from 'react';
import { useToolDraftStatus } from './use-workspace-field.js';
import LegacyToolDraftRecovery from './LegacyToolDraftRecovery.jsx';
export default function ToolDraftStatus({workspaceId}){
  const status=useToolDraftStatus(workspaceId);
  return <><p role="status" className="assumption" data-tool-draft-state={status.state}>{status.message}</p>{status.state==='legacy-quarantined'&&<LegacyToolDraftRecovery workspaceId={workspaceId}/>}</>;
}
