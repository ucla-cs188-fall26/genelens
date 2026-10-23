import {activityCancellationCapability} from '../shared/activity-cancellation-capability.js';

// Read-only capability admission followed by the EXISTING original-job POST.
// No second journal, automatic retry, provider probe or UI-owned request abort.
export function createActivityCancellationController({readCommittedContext,request,refresh,onState}){
  const pending=new Map(),issuedOutcomes=new Map();let disposed=false;
  const read=()=>{try{return readCommittedContext();}catch{return null;}};
  const admitted=value=>value?.actorAvailable===true&&value.readOnly===false&&value.mutationsAllowed===true&&typeof value.actorId==='string'&&!!value.actorId&&value.owner!=null&&value.session!=null&&value.actorEpoch!=null&&typeof value.workspace?.id==='string'&&!!value.workspace.id;
  const capture=value=>({owner:value.owner,session:value.session,actorId:value.actorId,actorEpoch:value.actorEpoch,workspaceId:value.workspace.id});
  const current=owner=>{const value=read();return !disposed&&admitted(value)&&value.owner===owner.owner&&value.session===owner.session&&value.actorId===owner.actorId&&value.actorEpoch===owner.actorEpoch&&value.workspace.id===owner.workspaceId;};
  const observe=(owner,state)=>{if(!current(owner))return;try{Promise.resolve(onState(state)).catch(()=>{});}catch{/* Broken presentation observers cannot leak reservation ownership. */}};
  const recordFor=(value,selection)=>value?.snapshot?.[selection.kind]?.find(record=>record?.id===selection.id);
  const signature=record=>JSON.stringify([record.id,record.workspaceId??null,record.userId??null,record.backendKey??null,record.remoteId??null,record.inputHash??null,record.providerContract?.providerContractHash??null]);
  const jobKey=(workspaceId,selection)=>JSON.stringify([workspaceId,selection.kind,selection.id]);
  function capability(selection){
    const value=read();if(disposed||!admitted(value))return {allowed:false,reason:'Current cancellation authority is unavailable.'};
    const result=activityCancellationCapability({...value,selection});
    if(!result.allowed)return result;
    const key=jobKey(value.workspace.id,selection),outcome=issuedOutcomes.get(key);
    if(outcome)return {allowed:false,reason:outcome.state.message};
    if(pending.has(key))return {allowed:false,reason:'An original cancellation request is still unsettled.'};
    return result;
  }
  function reconciliation(selection){
    const value=read();if(disposed||!admitted(value))return null;
    const entries=selection?[issuedOutcomes.get(jobKey(value.workspace.id,selection))]:[...issuedOutcomes.values()].reverse();
    for(const outcome of entries){
      if(!outcome||outcome.workspaceId!==value.workspace.id)continue;
      const matches=value.snapshot?.[outcome.state.selection.kind]?.filter(record=>record?.id===outcome.state.selection.id);
      if(matches?.length===1)return outcome.state;
    }
    return null;
  }
  function responseMatches(response,original,owner,selection){
    if(!response||typeof response!=='object'||Array.isArray(response)||response.id!==selection.id||typeof response.status!=='string'||!response.status)return false;
    if(response.workspaceId!==undefined&&response.workspaceId!==owner.workspaceId)return false;
    if(original.workspaceId!==undefined&&response.workspaceId!==original.workspaceId)return false;
    if(selection.kind==='jobs'){
      for(const key of ['userId','backendKey','remoteId'])if(original[key]!==undefined&&response[key]!==original[key])return false;
      if(original.contractHash!==undefined&&response.providerContract?.providerContractHash!==original.contractHash)return false;
    }
    return !(response.cancellation?.status==='confirmed'&&response.status!=='cancelled');
  }
  async function cancel(selection){
    const value=read();
    if(disposed||!admitted(value))return {issued:false,adopted:false,reason:'Current cancellation authority is unavailable.'};
    const allowed=capability(selection);
    if(!allowed.allowed)return {issued:false,adopted:false,reason:allowed.reason};
    const owner=capture(value),chosen={kind:allowed.kind,id:allowed.id};
    const key=JSON.stringify([owner.workspaceId,chosen.kind,chosen.id]);
    if(pending.has(key))return {issued:false,adopted:false,reason:'An original cancellation request is still unsettled.'};
    const row=recordFor(value,chosen),original={workspaceId:row.workspaceId,userId:row.userId,backendKey:row.backendKey,remoteId:row.remoteId,contractHash:row.providerContract?.providerContractHash};
    const capturedSignature=signature(row),slot={};pending.set(key,slot);
    let issued=false;
    const state=(phase,extra={})=>({phase,selection:chosen,...extra});
    try{
      observe(owner,state('pending'));
      const before=read(),next=activityCancellationCapability({...before,selection:chosen});
      if(!current(owner)||!next.allowed||next.endpoint!==allowed.endpoint||recordFor(before,chosen)!==row||signature(row)!==capturedSignature){
        observe(owner,state('blocked',{message:'Original job or current permission changed before dispatch.'}));return {issued:false,adopted:false};
      }
      // Existing DTOs have no cancellation-attempt read fence. Keep an App-lived
      // tombstone; new object pointers/history cannot authorize a blind repeat.
      issuedOutcomes.set(key,{workspaceId:owner.workspaceId,state:state('unconfirmed',{message:'Original cancellation was issued; its outcome must be reconciled. Refresh or inspect the original job/provider; do not send another cancellation from stale status.'})});
      issued=true;const response=await request(allowed.endpoint,{});
      if(!current(owner))return {issued:true,adopted:false};
      if(!responseMatches(response,original,owner,chosen)){
        observe(owner,state('unconfirmed',{message:'Cancellation response did not prove the original job identity or termination state.'}));return {issued:true,adopted:false};
      }
      const observation=state('observed',{providerStatus:response.status,cancellationStatus:typeof response.cancellation?.status==='string'?response.cancellation.status:'unrecorded',confirmed:response.cancellation?.status==='confirmed'&&response.status==='cancelled'});
      issuedOutcomes.set(key,{workspaceId:owner.workspaceId,state:{...observation,message:observation.confirmed?'Cancellation is confirmed for this original job. No repeat cancellation is needed.':'Original cancellation was issued. Its recorded state is not authority to repeat the request; refresh or inspect the original job/provider.'}});
      observe(owner,observation);
      if(current(owner)){
        try{await refresh(owner.workspaceId);}
        catch(error){observe(owner,{...observation,refreshError:error?.message||'Activity refresh failed.'});}
      }
      return {issued:true,adopted:current(owner)};
    }catch(error){
      observe(owner,state(issued?'unconfirmed':'blocked',{message:error?.message||'Original cancellation could not be confirmed.'}));
      return {issued,adopted:false};
    }finally{if(pending.get(key)===slot)pending.delete(key);}
  }
  return {cancel,capability,reconciliation,dispose(){disposed=true;}};
}
