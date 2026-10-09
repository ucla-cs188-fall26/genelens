import React, { useEffect, useState } from 'react';
import { api } from './api.js';
import { inputHash, canonicalInput } from '../shared/analysis-run.js';

export default function ComputationPolicyControls({ workspaceId, action, provider, input, readOnly, consentGranted, onAuthorization, onError }) {
  const [policies,setPolicies]=useState([]),[hash,setHash]=useState(null),[selected,setSelected]=useState(''),[name,setName]=useState(''),[maxRuns,setMaxRuns]=useState(1),[hours,setHours]=useState(1),[busy,setBusy]=useState(false);
  const key=canonicalInput(input);
  async function refresh(){ const data=await api(`/workspaces/${workspaceId}/computation-policies`);setPolicies(data.policies); }
  useEffect(()=>{let alive=true;setHash(null);inputHash(input).then(value=>{if(alive)setHash(value);});return()=>{alive=false;};},[key]);
  useEffect(()=>{refresh().catch(error=>onError(error.message));},[workspaceId]);
  const matches=policies.filter(p=>p.action===action&&p.provider===provider&&p.inputHash===hash&&p.enabled&&p.expiresAt>Date.now());
  useEffect(()=>{if(selected&&!matches.some(p=>p.id===selected)){setSelected('');onAuthorization({trigger:'user'});}},[selected,hash,policies]);
  return <details className="computation-policy"><summary>Standing computation policy (off by default)</summary>
    <p>Optional authorization for this exact input and provider only. A policy reserves a run-count budget and one concurrent job. It never applies DNA proposals. No policy starts a job merely by opening this panel.</p>
    <label>Submission authorization <select aria-label={`${action} authorization`} value={selected} onChange={event=>{setSelected(event.target.value);onAuthorization(event.target.value?{trigger:'policy',policyId:event.target.value}:{trigger:'user'});}}>
      <option value="">Explicit Run / Submit each time</option>{matches.map(p=><option key={p.id} value={p.id}>{p.name} · budget {p.maxRuns} · expires {new Date(p.expiresAt).toLocaleString()}</option>)}
    </select></label>
    <label>Policy name <input value={name} onChange={event=>setName(event.target.value)} /></label>
    <label>Maximum jobs <input type="number" min="1" max="100" value={maxRuns} onChange={event=>setMaxRuns(Number(event.target.value))} /></label>
    <label>Expires in hours <input type="number" min="1" max="720" value={hours} onChange={event=>setHours(Number(event.target.value))} /></label>
    <button disabled={readOnly||busy||!hash||!name.trim()||!consentGranted} onClick={async()=>{setBusy(true);try{const policy=await api(`/workspaces/${workspaceId}/computation-policies`,{name,action,provider,inputHash:hash,maxRuns,maxConcurrent:1,expiresAt:Date.now()+hours*3600000});await refresh();setSelected(policy.id);onAuthorization({trigger:'policy',policyId:policy.id});}catch(error){onError(error.message);}finally{setBusy(false);}}}>Authorize this bounded input</button>
    {!consentGranted&&<small>Confirm sequence transmission / compute consent above before creating a policy.</small>}
    {policies.filter(p=>p.action===action).map(p=><p key={p.id}>{p.name}: {p.enabled?(p.expiresAt>Date.now()?'enabled':'expired'):'revoked'}{p.enabled&&<button disabled={readOnly||busy} onClick={async()=>{try{await api(`/workspaces/${workspaceId}/computation-policies/${p.id}/revoke`,{});await refresh();}catch(error){onError(error.message);}}}>Revoke {p.name}</button>}</p>)}
  </details>;
}
