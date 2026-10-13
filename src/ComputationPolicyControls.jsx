import React, { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { inputHash, canonicalInput } from '../shared/analysis-run.js';
import {useToolMutationPermission} from './use-tool-mutation-permission.js';

export default function ComputationPolicyControls({ workspaceId, action, provider, input, readOnly, mutationsAllowed=true, consentGranted, onAuthorization, onError,sourceContext=null }) {
  const mutationBlocked=readOnly||!mutationsAllowed;
  const capturePermission=useToolMutationPermission(workspaceId,!mutationBlocked);
  const [policies,setPolicies]=useState([]),[hash,setHash]=useState(null),[selected,setSelected]=useState(''),[name,setName]=useState(''),[maxRuns,setMaxRuns]=useState(1),[hours,setHours]=useState(1),[busy,setBusy]=useState(false);
  const key=canonicalInput(input);
  const [automatic,setAutomatic]=useState(false);
  const identity=`${workspaceId}:${action}:${provider}`,identityRef=useRef(identity);identityRef.current=identity;
  const automaticSupported=['alphafold3','protein-similarity','training','optimization','research','generation'].includes(action);
  async function refresh(){ const data=await api(`/workspaces/${workspaceId}/computation-policies`);if(identityRef.current===identity)setPolicies(data.policies); }
  useEffect(()=>{let alive=true;setHash(null);inputHash(input).then(value=>{if(alive)setHash(value);});return()=>{alive=false;};},[key]);
  useEffect(()=>{setPolicies([]);setSelected('');setAutomatic(false);setBusy(false);onAuthorization({trigger:'user'});refresh().catch(error=>{if(identityRef.current===identity)onError(error.message);});},[identity]);
  const matches=policies.filter(p=>p.mode!=='automatic-exact-once'&&p.action===action&&p.provider===provider&&p.inputHash===hash&&p.enabled&&p.expiresAt>Date.now());
  useEffect(()=>{if(selected&&!matches.some(p=>p.id===selected)){setSelected('');onAuthorization({trigger:'user'});}},[selected,hash,policies]);
  async function createPolicy(){
    if(mutationBlocked||!capturePermission()()||busy)return;
    const origin=identity;setBusy(true);
    try{
      const policy=await api(`/workspaces/${workspaceId}/computation-policies`,{name,action,provider,inputHash:hash,maxRuns:automatic?1:maxRuns,maxConcurrent:1,expiresAt:Date.now()+hours*3600000,...(automatic?{mode:'automatic-exact-once',confirmAutomatic:true,consent:true,input,context:{workspaceId,source:sourceContext,ownership:sourceContext?'declared prepared source':'explicit tool input'}}:{})});
      await refresh();
      if(identityRef.current!==origin)return;
      if(policy.mode!=='automatic-exact-once'){setSelected(policy.id);onAuthorization({trigger:'policy',policyId:policy.id});}
      else{setAutomatic(false);setSelected('');onAuthorization({trigger:'user'});}
    }catch(error){if(identityRef.current===origin)onError(error.message);}
    finally{if(identityRef.current===origin)setBusy(false);}
  }
  return <details className="computation-policy"><summary>Standing computation policy (off by default)</summary>
    <p>Manual policies authorize the existing Run / Submit action only. Optional automatic arming below authorizes one immutable prepared input and may dispatch immediately after durable server acceptance, even if this panel closes. Neither policy applies DNA proposals.</p>
    <p>Prepared input SHA-256: {hash||'calculating'} · provider {provider}. {sourceContext?`Source: ${sourceContext.genome||'unspecified'}/${sourceContext.chrom||'unspecified'} · revision ${sourceContext.revision||'unspecified'}`:'Source ownership: explicit prepared tool input; no inferred linkage to current DNA.'}</p>
    <label>Submission authorization <select aria-label={`${action} authorization`} value={selected} onChange={event=>{setSelected(event.target.value);onAuthorization(event.target.value?{trigger:'policy',policyId:event.target.value}:{trigger:'user'});}}>
      <option value="">Explicit Run / Submit each time</option>{matches.map(p=><option key={p.id} value={p.id}>{p.name} · budget {p.maxRuns} · expires {new Date(p.expiresAt).toLocaleString()}</option>)}
    </select></label>
    <label>Policy name <input value={name} onChange={event=>setName(event.target.value)} /></label>
    <label>Maximum jobs <input type="number" min="1" max="100" value={maxRuns} onChange={event=>setMaxRuns(Number(event.target.value))} /></label>
    <label>Expires in hours <input type="number" min="1" max="720" value={hours} onChange={event=>setHours(Number(event.target.value))} /></label>
    {automaticSupported&&<label><input type="checkbox" checked={automatic} onChange={event=>setAutomatic(event.target.checked)}/> Automatically execute this exact prepared input ONCE; may submit immediately and continues when this panel closes. Changed input or provider is not authorized.</label>}
    <button disabled={mutationBlocked||busy||!hash||!name.trim()||!consentGranted} onClick={createPolicy}>{automatic?'Arm one immediate automatic run':'Authorize this bounded input'}</button>
    {!consentGranted&&<small>Confirm sequence transmission / compute consent above before creating a policy.</small>}
    <button disabled={busy} onClick={()=>refresh().catch(error=>onError(error.message))}>Refresh policy status</button>
    {policies.filter(p=>p.action===action).map(p=><p key={p.id}>{p.name}: {p.enabled?(p.expiresAt>Date.now()?'enabled':'expired'):'revoked'}{p.activation&&<> · automatic activation {p.activation.status} · request {p.activation.requestId}{p.activation.jobId?` · job ${p.activation.jobId}`:''}{p.activation.error?` · ${p.activation.error}`:''}. Revocation blocks work not yet dispatched; cancel a running job separately.</>}{p.enabled&&<button disabled={mutationBlocked||busy} onClick={async()=>{if(mutationBlocked||busy)return;try{await api(`/workspaces/${workspaceId}/computation-policies/${p.id}/revoke`,{});await refresh();}catch(error){onError(error.message);}}}>Revoke {p.name}</button>}</p>)}
  </details>;
}
