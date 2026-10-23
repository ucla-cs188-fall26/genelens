import React,{useMemo,useRef,useLayoutEffect,useState} from 'react';
import {useWorkspaceJobs,workspaceJobs} from './use-workspace-jobs.js';
import {useActivityActor,activityActorCurrent} from './use-activity-actor.js';
import {presentWorkspaceActivity} from '../shared/workspace-activity-presentation.js';

// Subscribes only; App's existing lifecycle owns discovery and monitoring.
export default function ActivityPanel({workspaceId,actorId,readOnly=false,onOpenOriginal,onRequestCancellation,canCancel}) {
  const actor=useActivityActor(actorId),snapshot=useWorkspaceJobs(workspaceId);
  const owner=useMemo(()=>({}),[workspaceId,actorId,actor.epoch,readOnly,onOpenOriginal,onRequestCancellation,canCancel]);
  const committed=useRef(null),pending=useRef(null),[notice,setNotice]=useState(null);
  useLayoutEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
  const owns=()=>committed.current===owner&&!!workspaceId&&activityActorCurrent(actorId,actor.epoch);
  async function invoke(action){
    if(!owns()||pending.current===owner)return;
    pending.current=owner;
    try{await action();if(owns())setNotice({owner,message:'Requested action finished; recorded job status remains authoritative.'});}
    catch(error){if(owns())setNotice({owner,message:error?.message||'Activity action could not be confirmed.'});}
    finally{if(pending.current===owner)pending.current=null;}
  }
  const view=presentWorkspaceActivity(snapshot);
  return <section aria-label="Live workspace activity">
    <h2>Live workspace activity</h2>
    <p>Current workspace jobs, not a historical revision snapshot. Opening or closing this view does not start or stop work.</p>
    {!actor.available?<p role="status">Verified account unavailable. Activity is not displayed.</p>:<>
      <p>Monitoring: {view.monitorStatus}. Stopping monitoring pauses local checks; it does not cancel computation.</p>
      {view.error&&<p role="status">Activity refresh failed: {view.error}. Previously recorded jobs may be stale.</p>}
      <button onClick={()=>invoke(()=>workspaceJobs.refresh(workspaceId))}>Refresh activity</button>
      <button onClick={()=>invoke(()=>workspaceJobs.stop(workspaceId))}>Stop monitoring</button>
      <button onClick={()=>invoke(()=>workspaceJobs.resumeWorkspace(workspaceId))}>Resume monitoring</button>
      {notice?.owner===owner&&<p role="status">{notice.message}</p>}
      {!view.rows.length&&<p>{view.error?'No job records are currently available; failed discovery is not proof of no jobs.':'No jobs recorded in the current monitor snapshot.'}</p>}
      {view.rows.map(row=>{const original={kind:row.kind,id:row.id};let cancellationAllowed=false;
        try{cancellationAllowed=!readOnly&&typeof onRequestCancellation==='function'&&canCancel?.(original)===true;}catch{}
        return <article key={row.key} aria-label={`${row.label}: ${row.status}`}>
          <h3>{row.label}</h3><p>{row.kind} · {row.status} · Original job {row.id}</p>
          <p>Owner: {row.owner??'Unavailable'}; input revision: {row.inputRevision??'Unavailable'}; source: {row.source??'Unavailable'}; started: {typeof row.startedAt==='string'||typeof row.startedAt==='number'?String(row.startedAt):'Unavailable'}.</p>
          <p>Recorded creation time: {typeof row.createdAt==='string'||typeof row.createdAt==='number'?String(row.createdAt):'Unavailable'}.</p>
          {row.cancellation&&<p>Cancellation: {row.cancellation}. A request or unknown outcome is not confirmed cancellation.</p>}
          {onOpenOriginal&&<button onClick={()=>invoke(()=>onOpenOriginal(original))}>Open original {row.label}</button>}
          {cancellationAllowed?<button onClick={()=>{if(readOnly||canCancel?.(original)!==true)return;return invoke(()=>onRequestCancellation(original));}}>Request cancellation of {row.label}</button>:<p>Cancellation is unavailable here; inspect the original tool/provider for supported actions.</p>}
        </article>;})}
    </>}
  </section>;
}
