import React,{useMemo,useRef,useLayoutEffect,useState} from 'react';
import {useWorkspaceJobs,workspaceJobs} from './use-workspace-jobs.js';
import {useActivityActor,activityActorCurrent} from './use-activity-actor.js';
import {presentWorkspaceActivity} from '../shared/workspace-activity-presentation.js';

// Subscribes only; App's existing lifecycle owns discovery and monitoring.
export default function ActivityPanel({workspaceId,actorId,readOnly=false,historical=false,onOpenOriginal,onRequestCancellation,canCancel,surfaceRef,headingRef}) {
  const actor=useActivityActor(actorId),snapshot=useWorkspaceJobs(workspaceId);
  const owner=useMemo(()=>({}),[workspaceId,actorId,actor.epoch,readOnly,historical,onOpenOriginal,onRequestCancellation,canCancel]);
  const committed=useRef(null),pending=useRef(null),[notice,setNotice]=useState(null),[pendingAction,setPendingAction]=useState(null);
  useLayoutEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
  const owns=()=>committed.current===owner&&!!workspaceId&&activityActorCurrent(actorId,actor.epoch);
  const busy=pendingAction?.owner===owner;
  async function invoke(action,message){
    if(!owns()||pending.current===owner)return;
    pending.current=owner;setPendingAction({owner,message});
    try{await action();if(owns())setNotice({owner,message:'Requested action finished; recorded job status remains authoritative.'});}
    catch(error){if(owns())setNotice({owner,message:error?.message||'Activity action could not be confirmed.'});}
    finally{if(pending.current===owner){pending.current=null;if(owns())setPendingAction(null);}}
  }
  async function inspectOriginal(original,invoker){
    // Read-only inspection has its own original-record owner/loading state.
    // A held mutation or monitor refresh must not hide its safe inspection path.
    if(!owns())return;
    try{await onOpenOriginal(original,{invoker});}
    catch(error){if(owns())setNotice({owner,message:error?.message||'Original record could not be inspected.'});}
  }
  function stopMonitoring(){
    if(historical||!owns())return;
    try{
      const current=typeof workspaceJobs.snapshot==='function'?workspaceJobs.snapshot(workspaceId):snapshot;
      if(current.monitoringPaused===true)return;
      workspaceJobs.stop(workspaceId);
      if(owns())setNotice({owner,message:'Local monitoring stopped; recorded job status remains authoritative.'});
    }catch(error){if(owns())setNotice({owner,message:error?.message||'Local monitoring could not be stopped.'});}
  }
  const view=presentWorkspaceActivity(snapshot);
  const emptyMessage=historical?'No cached live job records are available here; this does not establish jobs at the historical revision.':view.error?'No job records are currently available; failed discovery is not proof of no jobs.':snapshot.monitoringPaused===true?'No cached job records; remote jobs may still exist or continue while monitoring is stopped locally.':view.monitorStatus==='idle'?'Job discovery has not been confirmed. No job records are available in the current monitor cache.':view.monitorStatus==='current'?'No jobs in the last successful current-workspace monitor snapshot. New work can appear later.':'No confirmed current job inventory is available from this monitor snapshot.';
  return <section ref={surfaceRef} aria-label="Live workspace activity">
    <h2 ref={headingRef} tabIndex={-1}>Live workspace activity</h2>
    <p>Current workspace jobs, not a historical revision snapshot. Opening or closing this view does not start or stop work.</p>
    {!actor.available?<p role="status">Verified account unavailable. Activity is not displayed.</p>:<>
      {historical&&<p role="status">Historical DNA view: cached live workspace observations are shown, not jobs at the historical revision. Live refresh and monitoring controls are unavailable here.</p>}
      <p>Monitoring: {historical?'unavailable in historical view':view.monitorStatus}. Stopping monitoring pauses local checks; it does not cancel computation.</p>
      {!historical&&view.monitorStatus==='paused'&&snapshot.monitoringPaused!==true&&<p role="status">Monitoring is paused; the pause reason is unavailable in this snapshot.</p>}
      {view.error&&<p role="status">Activity refresh failed: {view.error}. Previously recorded jobs may be stale.</p>}
      <button disabled={busy||historical} onClick={()=>{if(!historical)return invoke(()=>workspaceJobs.refresh(workspaceId),'Refreshing activity…');}}>Refresh activity</button>
      <button disabled={historical||snapshot.monitoringPaused===true} onClick={stopMonitoring}>Stop monitoring</button>
      <button disabled={busy||historical} onClick={()=>{if(!historical)return invoke(()=>workspaceJobs.resumeWorkspace(workspaceId),'Resuming monitoring…');}}>Resume monitoring</button>
      {snapshot.monitoringPaused===true&&<p role="status">Monitoring stopped locally. Recorded responses may still settle; running jobs are not cancelled.</p>}
      {busy?<p role="status">{snapshot.monitoringPaused===true?'An earlier refresh is still settling. Resume becomes available after it finishes; monitoring will not restart automatically.':pendingAction.message}</p>:notice?.owner===owner&&<p role="status">{notice.message}</p>}
      {!view.rows.length&&<p>{emptyMessage}</p>}
      {view.rows.map(row=>{const original={kind:row.kind,id:row.id};let cancellationAllowed=false;
        try{cancellationAllowed=!readOnly&&!historical&&typeof onRequestCancellation==='function'&&canCancel?.(original)===true;}catch{}
        return <article key={row.key} aria-label={`${row.label}: ${row.status}`}>
          <h3>{row.label}</h3><p>{row.kind} · {row.status} · Original job {row.id}</p>
          <p>Owner: {row.owner??'Unavailable'}; input revision: {row.inputRevision??'Unavailable'}; source: {row.source??'Unavailable'}; started: {typeof row.startedAt==='string'||typeof row.startedAt==='number'?String(row.startedAt):'Unavailable'}.</p>
          <p>Recorded creation time: {typeof row.createdAt==='string'||typeof row.createdAt==='number'?String(row.createdAt):'Unavailable'}.</p>
          {row.cancellation&&<p>Cancellation: {row.cancellation}.{row.cancellation!=='confirmed'&&' A request or unknown outcome is not confirmed cancellation.'}</p>}
          {onOpenOriginal&&<button onClick={event=>inspectOriginal(original,event.currentTarget)}>Open original {row.label}</button>}
          {cancellationAllowed?<button disabled={busy} onClick={()=>invoke(()=>{if(readOnly||historical||canCancel?.(original)!==true)throw Error('Cancellation is no longer available for this original job.');return onRequestCancellation(original);},'Requesting cancellation…')}>Request cancellation of {row.label}</button>:<p>Cancellation is unavailable here; inspect the original tool/provider for supported actions.</p>}
        </article>;})}
    </>}
  </section>;
}
