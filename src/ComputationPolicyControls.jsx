import React, { useEffect, useInsertionEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, useId } from 'react';
import { api } from './api.js';
import { inputHash, canonicalInput } from '../shared/analysis-run.js';
import {useToolMutationPermission} from './use-tool-mutation-permission.js';
import {workspaceFieldStore} from './workspace-field-owner.js';
import {useOwnedNumericDraft} from './use-owned-numeric-draft.js';

export default function ComputationPolicyControls(props) {
  const actorEpoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
  // Private transient form fields and inventory must not survive actor/workspace
  // replacement. Input changes preserve manual fields but retire authorization.
  const scope=JSON.stringify([actorEpoch,props.workspaceId,props.action,props.provider]);
  return <PolicyControls key={scope} {...props} actorEpoch={actorEpoch}/>;
}

function PolicyControls({ workspaceId, action, provider, input, readOnly, mutationsAllowed=true, consentGranted, onAuthorization, onError,sourceContext=null,isInputCurrent=null,actorEpoch }) {
  const actorAvailable=()=>workspaceFieldStore.actorVersion()===actorEpoch&&workspaceFieldStore.actorAvailable();
  const mutationBlocked=readOnly||!mutationsAllowed||!actorAvailable();
  const capturePermission=useToolMutationPermission(workspaceId,!mutationBlocked);
  const [inventory,setInventory]=useState(null),[digest,setDigest]=useState(null),[selection,setSelection]=useState(null),[name,setName]=useState(''),[maxRuns,setMaxRuns]=useState(1),[hours,setHours]=useState(1),[busyOwner,setBusyOwner]=useState(null),[arming,setArming]=useState(null);
  const key=canonicalInput(input),sourceKey=canonicalInput(sourceContext);
  const owner=useMemo(()=>({}),[actorEpoch,workspaceId,action,provider,key,sourceKey,readOnly,mutationsAllowed,consentGranted,isInputCurrent]);
  // A prepared checkbox is not authorization. Granting consent preserves the
  // choice, but never revives the old consent-dependent dispatch capability.
  const choiceOwner=useMemo(()=>({}),[actorEpoch,workspaceId,action,provider,key,sourceKey,readOnly,mutationsAllowed]);
  const priorConsent=useRef(consentGranted);
  useLayoutEffect(()=>{const previous=priorConsent.current;priorConsent.current=consentGranted;if(previous&&!consentGranted)setArming(null);},[consentGranted]);
  const inventoryOwner=useMemo(()=>({}),[]);
  const committed=useRef(null),committedInventory=useRef(null),pending=useRef(null);
  useInsertionEffect(()=>{
    committed.current=owner;
    return()=>{if(committed.current===owner)committed.current=null;};
  },[owner]);
  useInsertionEffect(()=>{
    committedInventory.current=inventoryOwner;
    return()=>{if(committedInventory.current===inventoryOwner)committedInventory.current=null;};
  },[inventoryOwner]);
  const ownsInventory=()=>committedInventory.current===inventoryOwner&&actorAvailable();
  const owns=()=>{
    try{return committed.current===owner&&actorAvailable()&&canonicalInput(input)===key&&canonicalInput(sourceContext)===sourceKey&&(isInputCurrent===null||typeof isInputCurrent==='function'&&isInputCurrent()===true);}
    catch{return false;}
  };
  const policies=inventory?.owner===inventoryOwner&&actorAvailable()?inventory.policies:[];
  const hash=digest?.owner===owner?digest.value:null;
  const selected=selection?.owner===owner?selection.value:'';
  const automatic=arming?.owner===choiceOwner&&arming.value===true;
  const busy=busyOwner===owner;
  const modeIntent=useRef({}),renderedModeIntent=modeIntent.current;
  const numericOwner=useMemo(()=>({}),[]),numericId=useId(),automaticRef=useRef(automatic);
  useInsertionEffect(()=>{automaticRef.current=automatic;},[automatic]);
  const maxRunsDraft=useOwnedNumericDraft({value:maxRuns,owner:numericOwner,min:1,max:100,integer:true,label:'Maximum jobs',onCommit:value=>{if(owns()&&!automaticRef.current)setMaxRuns(value);}});
  const hoursDraft=useOwnedNumericDraft({value:hours,owner:numericOwner,min:1,max:720,label:'Expires in hours',onCommit:value=>{if(owns())setHours(value);}});
  const setSelected=value=>setSelection({owner,value});
  const setAutomatic=value=>{modeIntent.current={};setArming({owner:choiceOwner,value});};
  const automaticSupported=['alphafold3','protein-similarity','training','optimization','research','generation'].includes(action);
  async function refresh(){
    if(!ownsInventory())return;
    const data=await api(`/workspaces/${workspaceId}/computation-policies`);
    if(ownsInventory())setInventory({owner:inventoryOwner,policies:data.policies});
  }
  useEffect(()=>{
    let alive=true;
    if(owns())inputHash(input).then(value=>{if(alive&&owns())setDigest({owner,value});},error=>{if(alive&&owns())onError(error.message);});
    return()=>{alive=false;};
  },[owner]);
  useEffect(()=>{
    if(committed.current!==owner)return;
    onAuthorization({trigger:'user'});
  },[owner]);
  // Inventory is authorized workspace metadata, independent of a prepared input.
  // Input/hash/consent changes retire mutation adoption without another GET.
  useEffect(()=>{refresh().catch(error=>{if(ownsInventory())onError(error.message);});},[inventoryOwner]);
  const matches=policies.filter(p=>p.mode!=='automatic-exact-once'&&p.action===action&&p.provider===provider&&p.inputHash===hash&&p.enabled&&p.expiresAt>Date.now());
  useEffect(()=>{if(owns()&&selected&&!matches.some(p=>p.id===selected)){setSelected('');onAuthorization({trigger:'user'});}},[selected,hash,inventory,owner]);
  const canMutate=()=>owns()&&!mutationBlocked&&capturePermission()();
  function beginMutation(){
    if(!canMutate()||pending.current?.owner===owner)return null;
    const request={owner};pending.current=request;setBusyOwner(owner);return request;
  }
  function finishMutation(request){
    if(pending.current!==request)return;
    pending.current=null;if(owns())setBusyOwner(null);
  }
  async function createPolicy(){
    if(!owns()||modeIntent.current!==renderedModeIntent||automaticRef.current!==automatic||!hash||!name.trim()||!consentGranted)return;
    const preparedMax=automatic?{value:1}:maxRunsDraft.readPrepared(),preparedHours=hoursDraft.readPrepared();
    if(!preparedMax||!preparedHours)return;
    const request=beginMutation();if(!request)return;
    if(!automatic)setMaxRuns(preparedMax.value);setHours(preparedHours.value);
    try{
      const policy=await api(`/workspaces/${workspaceId}/computation-policies`,{name,action,provider,inputHash:hash,maxRuns:preparedMax.value,maxConcurrent:1,expiresAt:Date.now()+preparedHours.value*3600000,...(automatic?{mode:'automatic-exact-once',confirmAutomatic:true,consent:true,input,context:{workspaceId,source:sourceContext,ownership:sourceContext?'declared prepared source':'explicit tool input'}}:{})});
      if(!owns())return;
      await refresh();
      if(!canMutate())return;
      if(policy.mode!=='automatic-exact-once'){setSelected(policy.id);onAuthorization({trigger:'policy',policyId:policy.id});}
      else{setAutomatic(false);setSelected('');onAuthorization({trigger:'user'});}
    }catch(error){if(owns())onError(error.message);}
    finally{finishMutation(request);}
  }
  return <details className="computation-policy"><summary>Standing computation policy (off by default)</summary>
    <p>Manual policies authorize the existing Run / Submit action only. Optional automatic arming below authorizes one immutable prepared input and may dispatch immediately after durable server acceptance, even if this panel closes. Neither policy applies DNA proposals.</p>
    <p>Prepared input SHA-256: {hash||'calculating'} · provider {provider}. {sourceContext?`Source: ${sourceContext.genome||'unspecified'}/${sourceContext.chrom||'unspecified'} · revision ${sourceContext.sequenceRevision??'unspecified'}`:'Source ownership: explicit prepared tool input; no inferred linkage to current DNA.'}</p>
    <label>Submission authorization <select aria-label={`${action} authorization`} value={selected} disabled={mutationBlocked} onChange={event=>{if(!canMutate()||event.target.value&&!matches.some(policy=>policy.id===event.target.value))return;setSelected(event.target.value);onAuthorization(event.target.value?{trigger:'policy',policyId:event.target.value}:{trigger:'user'});}}>
      <option value="">Explicit Run / Submit each time</option>{matches.map(p=><option key={p.id} value={p.id}>{p.name} · budget {p.maxRuns} · expires {new Date(p.expiresAt).toLocaleString()}</option>)}
    </select></label>
    <label>Policy name <input value={name} onChange={event=>{if(owns())setName(event.target.value);}} /></label>
    <label>Maximum jobs <input type="text" inputMode="numeric" value={automatic?1:maxRunsDraft.dirty?maxRunsDraft.raw:maxRuns} disabled={automatic} aria-invalid={!automatic&&!maxRunsDraft.valid||undefined} aria-describedby={numericId+'-jobs'} onChange={event=>{if(owns()&&!automaticRef.current)maxRunsDraft.onChange(event);}} onKeyDown={event=>{if(owns()&&!automaticRef.current)maxRunsDraft.onKeyDown(event);}} /></label>
    <small id={numericId+'-jobs'} role={!automatic&&maxRunsDraft.error?'alert':'status'}>{automatic?'Exact-once budget is fixed at 1. Your separate manual budget draft is retained.':maxRunsDraft.error||'1 to 100 whole jobs. Enter commits; Escape restores. Authorize uses the valid visible value.'}</small>
    <label>Expires in hours <input type="text" inputMode="decimal" value={hoursDraft.dirty?hoursDraft.raw:hours} aria-invalid={!hoursDraft.valid||undefined} aria-describedby={numericId+'-hours'} onChange={event=>{if(owns())hoursDraft.onChange(event);}} onKeyDown={event=>{if(owns())hoursDraft.onKeyDown(event);}} /></label>
    <small id={numericId+'-hours'} role={hoursDraft.error?'alert':'status'}>{hoursDraft.error||'1 to 720 hours. Enter commits; Escape restores. Authorize uses the valid visible value.'}</small>
    {automaticSupported&&<label><input type="checkbox" checked={automatic} disabled={mutationBlocked} onChange={event=>{if(canMutate()){const prepared=maxRunsDraft.readPrepared();if(prepared)setMaxRuns(prepared.value);automaticRef.current=event.target.checked;setAutomatic(event.target.checked);}}}/> Automatically execute this exact prepared input ONCE; may submit immediately and continues when this panel closes. Changed input or provider is not authorized.</label>}
    <button disabled={mutationBlocked||busy||!hash||!name.trim()||!consentGranted||!hoursDraft.valid||!automatic&&!maxRunsDraft.valid} onClick={createPolicy}>{automatic?'Arm one immediate automatic run':'Authorize this bounded input'}</button>
    {!consentGranted&&<small>Confirm sequence transmission / compute consent above before creating a policy.</small>}
    {!actorAvailable()&&<small role="status">Verify the current account before reading or changing computation policies.</small>}
    <button disabled={busy||!actorAvailable()} onClick={()=>refresh().catch(error=>{if(ownsInventory())onError(error.message);})}>Refresh policy status</button>
    {policies.filter(p=>p.action===action).map(p=><p key={p.id}>{p.name}: {p.enabled?(p.expiresAt>Date.now()?'enabled':'expired'):'revoked'}{p.activation&&<> · automatic activation {p.activation.status} · request {p.activation.requestId}{p.activation.jobId?` · job ${p.activation.jobId}`:''}{p.activation.error?` · ${p.activation.error}`:''}. Revocation blocks work not yet dispatched; cancel a running job separately.</>}{p.enabled&&<button disabled={mutationBlocked||busy} onClick={async()=>{const request=beginMutation();if(!request)return;try{await api(`/workspaces/${workspaceId}/computation-policies/${p.id}/revoke`,{});if(owns())await refresh();}catch(error){if(owns())onError(error.message);}finally{finishMutation(request);}}}>Revoke {p.name}</button>}</p>)}
  </details>;
}
