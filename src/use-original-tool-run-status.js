import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {canonicalInput,inputHash} from '../shared/analysis-run.js';
import {settleOriginalTerminalStatus} from './use-history-inspection-intent.js';

const terminal=status=>['completed','failed','cancelled'].includes(status);
const pending=status=>['queued','running','unknown'].includes(status);
const scientificIdentity=manifest=>canonicalInput([manifest.inputs,manifest.source,manifest.invocation]);

export async function verifiedOriginalTerminalStatus(record,{actorId,workspaceId,action,provider,manifest}){
  if(!manifest?.inputs||!record?.input?.input||record.id!==manifest.id||record.userId!==actorId||record.workspaceId!==workspaceId||record.action!==action||record.provider!==provider||record.input.kind!==manifest.module||canonicalInput(record.input.input)!==canonicalInput(manifest.inputs)||record.inputHash!==await inputHash({kind:manifest.module,input:manifest.inputs}))throw Error('Original computation identity could not be verified.');
  if(!terminal(record.status))return null;
  const recordedTime=record.finishedAt??record.updatedAt,parsed=recordedTime==null?NaN:new Date(recordedTime).getTime();
  return {id:record.id,status:record.status,finishedAt:Number.isFinite(parsed)?new Date(parsed).toISOString():null};
}

// A newly committed owner can learn factual completion of its still-selected
// original ID. This never restores scientific payload or executes a provider.
// Existing registry updates/resume/refresh drive retries, not render loops.
export function useOriginalToolRunStatus({actorId,workspaceId,action,provider,manifest,readOnly,busy,monitored,request,captureOwner,setManifest}){
  const flight=useRef(null),paused=useRef(false),[failure,setFailure]=useState(null);
  const key=JSON.stringify([actorId,workspaceId,action,manifest?.id]);
  useLayoutEffect(()=>{paused.current=!!monitored.monitoringPaused;},[monitored.monitoringPaused]);
  const known=monitored.computations?.find(record=>record.id===manifest?.id);
  useEffect(()=>{
    if(readOnly||busy||!actorId||!workspaceId||monitored.monitoringPaused||!pending(manifest?.status)||!terminal(known?.status)||known.userId!==actorId||known.workspaceId!==workspaceId||known.action!==action||known.provider!==provider)return;
    if(flight.current?.key===key&&flight.current.ownerCurrent())return;
    const ownerCurrent=captureOwner();if(!ownerCurrent())return;
    const current={key,ownerCurrent};flight.current=current;
    const currentOwner=()=>ownerCurrent()&&!paused.current;
    const originalIdentity=scientificIdentity(manifest);
    Promise.resolve().then(()=>{if(!currentOwner())return null;return request(`/workspaces/${workspaceId}/computation-runs/${manifest.id}`);}).then(async record=>{
      if(!record||!currentOwner())return;
      const observed=await verifiedOriginalTerminalStatus(record,{actorId,workspaceId,action,provider,manifest});
      if(!currentOwner())return;
      if(observed)setManifest(previous=>currentOwner()&&previous?.id===manifest.id&&scientificIdentity(previous)===originalIdentity?settleOriginalTerminalStatus(previous,observed):previous);
      setFailure(null);
    }).catch(()=>{if(currentOwner())setFailure({key,message:'Original run status could not be verified. Its identity is retained; use recorded-status Refresh or resume monitoring to retry. No computation was resubmitted.'});}).finally(()=>{if(flight.current===current)flight.current=null;});
  },[actorId,workspaceId,action,provider,manifest?.id,manifest?.status,readOnly,busy,monitored.monitoringPaused,monitored.computations,known?.status,key]);
  return failure?.key===key?failure.message:null;
}
