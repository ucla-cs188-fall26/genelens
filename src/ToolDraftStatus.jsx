import React from 'react';
import { useToolDraftStatus } from './use-workspace-field.js';
import LegacyToolDraftRecovery from './LegacyToolDraftRecovery.jsx';
export default function ToolDraftStatus({workspaceId,compact=false}){
  const status=useToolDraftStatus(workspaceId);
  const notice=<><p role="status" className="assumption" data-tool-draft-state={status.state}>{status.message}</p>{status.state==='legacy-quarantined'&&<LegacyToolDraftRecovery workspaceId={workspaceId}/>}</>;
  return compact&&['ready','saved'].includes(status.state)?<details className="tool-draft-compact"><summary>Local tool draft · {status.state==='saved'?'saved':'retained on this device'}</summary>{notice}</details>:notice;
}
