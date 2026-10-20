// Presentation only: lifecycle status never implies scientific payload recovery
// or applicability, and these instructions initiate no reads or execution.
export function toolRunEmptyState({run,busy=false,result=null,readOnly=false,hasHistory=true}){
  if(busy||result||!['completed','failed','cancelled','unknown'].includes(run?.status))return null;
  const outcome=run.status==='unknown'?'outcome unresolved':run.status;
  if(readOnly)return {title:`Historical run ${outcome}`,description:'No output is open in this historical snapshot. Replay uses only records saved at this revision; it does not fetch or restore live computation output.'};
  if(!hasHistory)return {title:`Original run ${outcome}`,description:'No result is open here, and this panel has no attached workspace computation history. Lifecycle status does not establish output availability or applicability to current inputs.'};
  if(run.status==='unknown')return {title:'Original outcome unresolved',description:'The original request is not proven failed or cancelled. Open Durable computation history, then Resume monitoring if paused or Refresh recorded status to reconcile the same identity. Do not submit a replacement to discover its outcome; no output has been opened here.'};
  const context='A change of input or inspected context can keep an older payload closed. Inspection retains its original inputs; it does not validate current DNA or parameters.';
  if(run.status==='completed')return {title:'Original run completed — no result open',description:`${run.output!=null?'This run includes an output snapshot.':'Recorded output availability is not known here; completed status alone does not establish it.'} Open Durable computation history and choose Inspect recorded output to check the original record. ${context}`};
  return {title:`Original run ${run.status} — no result open`,description:`Open Durable computation history and choose Inspect recorded status for the original ${run.status==='failed'?'failure':'cancellation'} record. No output has been restored here. ${context} A deliberate new run is separate from inspection.`};
}
