import React from 'react';
import { api, download } from './api.js';
import { useWorkspaceJobs, workspaceJobs } from './use-workspace-jobs.js';

// Saved snapshots are available even if the original tab closed before receiving
// its HTTP result. Inspect/export only reads the ledger; neither replays compute.
export default function RecoveredComputationRuns({workspaceId,action,onRestore,onError,readOnly=false}) {
  const monitored=useWorkspaceJobs(workspaceId);
  const runs=monitored.computations.filter(run=>run.action===action);
  async function retrieve(run,exportOnly=false){try{
    const snapshot=await api(`/workspaces/${workspaceId}/computation-runs/${run.id}`);
    if(exportOnly)download(`biolens-run-${run.id}.json`,JSON.stringify(snapshot,null,2));
    else await onRestore(snapshot);
  }catch(error){onError(error.message);}}
  return <details><summary>Durable computation history ({runs.length})</summary>
    <p>Original inputs, outputs and job identities survive lost responses. Unknown outcomes must be reconciled, not automatically resubmitted.</p>
    <button disabled={readOnly} onClick={()=>workspaceJobs.refresh(workspaceId)}>Refresh recorded status</button>
    {runs.slice().reverse().map(run=><p key={run.id}>{new Date(run.createdAt).toLocaleString()} · {run.status} · {run.id}
      <button onClick={()=>retrieve(run,true)}>Export immutable run</button>
      {run.status==='completed'&&<button onClick={()=>retrieve(run)}>Inspect recorded output</button>}
      {run.error&&<span>{run.error}</span>}
    </p>)}
  </details>;
}
