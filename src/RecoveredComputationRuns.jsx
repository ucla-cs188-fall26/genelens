import React,{useMemo,useRef,useLayoutEffect,useState} from 'react';
import { api, download } from './api.js';
import { useWorkspaceJobs, workspaceJobs } from './use-workspace-jobs.js';
import JobMonitoringControls from './JobMonitoringControls.jsx';
import {usePreparedDownload} from './use-prepared-download.js';
import {prepareOwnedRecoveredRunDownload} from './owned-recovered-run-download.js';

// Saved snapshots are available even if the original tab closed before receiving
// its HTTP result. Inspect/export only reads the ledger; neither replays compute.
export default function RecoveredComputationRuns({workspaceId,action,onRestore,onOpenRecorded,onInspectStart,onError,readOnly=false,actorId=null,inspectionWaiting=false,recordedInspection}) {
  const monitored=useWorkspaceJobs(workspaceId);
  const owner=useMemo(()=>({}),[workspaceId,action,actorId,readOnly]),committed=useRef(null),[inspection,setInspection]=useState(null);
  const visualIntent=useRef(0);
  useLayoutEffect(()=>{committed.current=owner;return()=>{visualIntent.current++;if(committed.current===owner)committed.current=null;};},[owner]);
  const preparedExports=usePreparedDownload({owner,policy:recordedInspection,isCurrent:()=>!readOnly&&committed.current===owner&&(recordedInspection===undefined||recordedInspection?.isCurrent()===true),onError});
  const runs=readOnly?[]:monitored.computations.filter(run=>run.action===action);
  async function retrieve(run,exportOnly=false){
   if(readOnly||committed.current!==owner||exportOnly!==true&&inspectionWaiting)return;
   if(exportOnly===true&&recordedInspection!==undefined){if(!recordedInspection)return;return preparedExports.run(({signal,isCurrent})=>prepareOwnedRecoveredRunDownload({workspaceId,runId:run.id,action,scope:recordedInspection.scope,signal,isCurrent}));}
   const visual=exportOnly!==true,serial=visual?++visualIntent.current:null;
   let consumerCurrent;
   const current=()=>committed.current===owner&&(!visual||visualIntent.current===serial)&&(!onInspectStart||!visual||typeof consumerCurrent==='function'&&consumerCurrent());
   try{
    if(visual&&onInspectStart)consumerCurrent=onInspectStart({runId:run.id,kind:exportOnly==='preparation'?'preparation':'result'});
    if(!current())return;
    if(visual&&onOpenRecorded){await onOpenRecorded({runId:run.id,inspectionCurrent:current});return;}
    const snapshot=await api(`/workspaces/${workspaceId}/computation-runs/${run.id}`);
    if(!current())return;
    if(action==='generation'&&(!actorId||snapshot?.id!==run.id||snapshot.userId!==actorId||snapshot.workspaceId!==workspaceId||snapshot.action!=='generation'||snapshot.provider!=='local-generation'))throw Error('Recorded generation does not belong to the selected account, workspace and run.');
    if(exportOnly==='preparation'){
      if(!snapshot.recoveryArchive?.preparation)throw Error('No archived original client preparation is recorded for this legacy run.');
      setInspection({owner,id:run.id,archive:snapshot.recoveryArchive});
    }else if(exportOnly)download(`biolens-run-${run.id}.json`,JSON.stringify(snapshot,null,2));
    else await onRestore(snapshot,{runId:run.id,inspectionCurrent:current});
  }catch(error){if(current())onError(error.message);}}
  if(readOnly)return <p role="status">Historical snapshot: current computation ledger is excluded. Inspect saved results recorded at this revision.</p>;
  return <details><summary>Durable computation history ({runs.length})</summary>
    <JobMonitoringControls workspaceId={workspaceId} readOnly={readOnly}/>
    <p>Original inputs, outputs and job identities survive lost responses. Unknown outcomes must be reconciled, not automatically resubmitted.</p>
    <button disabled={readOnly||monitored.monitoringPaused} onClick={()=>workspaceJobs.refresh(workspaceId)}>Refresh recorded status</button>
    {monitored.monitoringPaused&&<p role="status">Resume monitoring to refresh recorded status. Inspection and export of recorded runs remain available.</p>}
    {(preparedExports.waiting||recordedInspection===null)&&<p role="status">Preparing recorded export.</p>}
    {runs.slice().reverse().map(run=><div key={run.id}>{new Date(run.createdAt).toLocaleString()} · {run.status} · {run.id}
      <button disabled={preparedExports.waiting||recordedInspection===null} onClick={()=>retrieve(run,true)}>Export immutable run</button>
      {action==='generation'&&<button onClick={()=>retrieve(run,'preparation')}>Check archived original preparation</button>}
      {run.status==='completed'&&<button disabled={inspectionWaiting} onClick={()=>retrieve(run)}>Inspect recorded output</button>}
      {['failed','cancelled'].includes(run.status)&&<button disabled={inspectionWaiting} onClick={()=>retrieve(run)}>Inspect recorded status</button>}
      {run.error&&<span>{run.error}</span>}
      <details><summary>Observed status history ({run.statusHistory?.length||0})</summary>
        <p>Recorded observations, not reconstructed provider event times. Latest snapshot: {run.snapshotObservedAt?new Date(run.snapshotObservedAt).toLocaleString():'unknown (legacy record)'}.</p>
        {run.statusHistoryOmitted>0&&<p>{run.statusHistoryOmitted} intermediate observations omitted by the history limit.</p>}
        <ol>{(run.statusHistory||[]).map((entry,index)=><li key={index}>{new Date(entry.observedAt).toLocaleString()} · {entry.status}{entry.providerStatus?` / provider: ${entry.providerStatus}`:''} · {entry.source}{entry.error?` · ${entry.error}`:''}</li>)}</ol>
      </details>
    </div>)}
    {inspection?.owner===owner&&<section aria-label="Archived original generation preparation">
      <p>Original request {inspection.id}. Client-declared preparation and source retained verbatim; archival integrity is not reference certification or biological validation.</p>
      <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(inspection.archive.preparation,null,2)}</pre>
      <button onClick={()=>download(`biolens-generation-preparation-${inspection.id}.json`,JSON.stringify(inspection.archive,null,2))}>Export archived original preparation and receipt</button>
    </section>}
  </details>;
}
