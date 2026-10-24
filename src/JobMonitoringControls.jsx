import React,{useState} from 'react';
import {useWorkspaceJobs,workspaceJobs} from './use-workspace-jobs.js';

export default function JobMonitoringControls({workspaceId,readOnly=false,compact=false}) {
  const monitored=useWorkspaceJobs(workspaceId);
  const [expanded,setExpanded]=useState(false),critical=Boolean(monitored.error||monitored.monitoringPaused);
  const controls=<fieldset><legend>Workspace job monitoring · {monitored.status}</legend>
    <p>Stopping monitoring only pauses status requests in this browser. Running jobs continue; it does not cancel jobs or refund their budgets.</p>
    <button disabled={readOnly||monitored.monitoringPaused} onClick={()=>workspaceJobs.stop(workspaceId)}>Stop monitoring</button>
    <button disabled={readOnly} onClick={()=>workspaceJobs.resumeWorkspace(workspaceId)}>Resume monitoring</button>
    {monitored.monitoringPaused&&<small>Paused by you. This preference survives panel, layout, workspace and replay switches and is saved locally when browser storage is available.</small>}
    {monitored.error&&<p role="status">{monitored.error}</p>}
  </fieldset>;
  return compact?<details className="job-monitoring-compact" open={critical||expanded} onToggle={event=>{if(critical){if(!event.currentTarget.open)event.currentTarget.open=true;}else setExpanded(event.currentTarget.open);}}><summary>Workspace job monitoring · {monitored.status||'unavailable'}{monitored.monitoringPaused?' · Paused by you; jobs continue.':''}{monitored.error?' · '+monitored.error:''}</summary>{controls}</details>:controls;
}
