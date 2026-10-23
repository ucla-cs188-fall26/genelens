const string=value=>typeof value==='string'&&value.length>0;
const deny=reason=>({allowed:false,reason});
const cancellationClear=record=>record.cancellation==null||['not-dispatched','not-cancelled'].includes(record.cancellation.status);

// A pure current-UI capability, never authentication or a dispatch operation.
// Actual actor/session/workspace authority and the server remain mandatory.
export function activityCancellationCapability(input={}){
  try{return capability(input);}catch{return deny('Original cancellation authority is incomplete or inaccessible.');}
}
function capability({selection,snapshot,workspace,actorId,actorAvailable,readOnly,mutationsAllowed,af3Config}){
  if(actorAvailable!==true||!string(actorId)||readOnly!==false||mutationsAllowed!==true||!string(workspace?.id)||!string(workspace?.owner))return deny('Current verified mutation permission is unavailable.');
  if(!['models','jobs'].includes(selection?.kind)||!string(selection?.id))return deny('This job kind has no supported Activity cancellation endpoint.');
  const matches=(Array.isArray(snapshot?.[selection.kind])?snapshot[selection.kind]:[]).filter(record=>record?.id===selection.id);
  if(matches.length!==1)return deny('Original job is missing or ambiguous.');
  const record=matches[0],owner=workspace.owner===actorId;
  if(record.workspaceId!==undefined&&record.workspaceId!==workspace.id)return deny('Original job belongs to another workspace.');
  if(!cancellationClear(record))return deny('Original cancellation is pending, uncertain or already confirmed.');
  const prefix=`/workspaces/${encodeURIComponent(workspace.id)}`;
  if(selection.kind==='models'){
    if(!['loading','training'].includes(record.status))return deny('This original model is not currently cancellable.');
    const runs=(Array.isArray(snapshot?.computations)?snapshot.computations:[]).filter(run=>run?.action==='training'&&run.jobId===record.id);
    if(runs.length>1)return deny('Original training submitter proof is ambiguous.');
    const run=runs[0],submitter=run?.workspaceId===workspace.id&&run?.userId===actorId&&run?.provider==='local-training';
    if(!owner&&!submitter)return deny('Only the original training submitter or workspace owner can request cancellation.');
    return {allowed:true,endpoint:`${prefix}/models/${encodeURIComponent(record.id)}/cancel`,kind:selection.kind,id:record.id};
  }
  if(!['submitting','queued','running'].includes(record.status))return deny('This original AF3 job is not currently cancellable.');
  if(!owner&&record.userId!==actorId)return deny('Only the original AF3 submitter or workspace owner can request cancellation.');
  if(af3Config?.configured!==true||typeof af3Config.providerIdentity!=='string'||!/^[a-f0-9]{64}$/.test(af3Config.providerIdentity)||record.backendKey!==af3Config.providerIdentity)return deny('The original AF3 backend is not the current configured backend.');
  if(typeof record.remoteId!=='string'||!/^[A-Za-z0-9_-]{1,200}$/.test(record.remoteId))return deny('The original AF3 provider job identity is unavailable.');
  const supported=record.providerContract
    ? record.providerContract.manifest?.cancellation?.supported===true&&af3Config.cancellationSupported===true
    : af3Config.legacyCancellationSupported===true;
  if(!supported)return deny('Cancellation is not explicitly supported by the original and current adapter contracts.');
  return {allowed:true,endpoint:`${prefix}/alphafold/jobs/${encodeURIComponent(record.id)}/cancel`,kind:selection.kind,id:record.id};
}
