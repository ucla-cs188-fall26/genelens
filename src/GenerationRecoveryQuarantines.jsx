import React,{useMemo,useRef,useLayoutEffect,useState} from 'react';
import {api,download} from './api.js';
import {inspectGenerationQuarantine} from '../shared/generation-submission.js';

// Actor-owned durable raw inspection only. Opening this disclosure never resets
// local recovery, restores an input, or submits scientific computation.
export default function GenerationRecoveryQuarantines({workspaceId,userId,readOnly=false}){
 const owner=useMemo(()=>({}),[workspaceId,userId,readOnly]),committed=useRef(null),intent=useRef(0),[state,setState]=useState(null);
 useLayoutEffect(()=>{committed.current=owner;return()=>{intent.current++;if(committed.current===owner)committed.current=null;};},[owner]);
 if(readOnly||!userId)return null;
 const visible=state?.owner===owner?state:null;
 async function load(id=null){
  if(committed.current!==owner)return;
  const generation=++intent.current,current=()=>committed.current===owner&&intent.current===generation;
  if(!id)setState(previous=>({...((previous?.owner===owner)?previous:null),owner,status:'pending',error:null}));
  try{
   if(id){const item=await inspectGenerationQuarantine({userId,workspaceId},id,{request:api});if(current())setState(previous=>({...((previous?.owner===owner)?previous:null),owner,item,error:null}));}
   else{
    const response=await api(`/workspaces/${workspaceId}/generation-recovery-state`),items=response?.quarantines;
    if(response?.schema!==1||response.actorId!==userId||response.workspaceId!==workspaceId||!Array.isArray(items)||items.length>8||!items.every(item=>typeof item?.id==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(item.id)&&typeof item.rawSha256==='string'&&/^[a-f0-9]{64}$/.test(item.rawSha256)&&typeof item.archivedAt==='string'&&item.archivedAt.length<=80&&item.missingProvenance===true))throw Error('Durable quarantine inventory could not be verified for this account and workspace.');
    if(current())setState({owner,items,status:'ready',error:null});
   }
  }catch(error){if(current())setState(previous=>({...((previous?.owner===owner)?previous:null),owner,...(!id?{status:'failed'}:{}),error:error.message}));}
 }
 return <details><summary>Generation recovery inventory</summary>
  <p>{!visible?.status?'Inventory not checked for this account and workspace.':visible.status==='pending'?'Checking durable generation recovery inventory…':visible.status==='failed'?'Inventory unavailable. The current inventory has not been verified.':visible.items.length?`${visible.items.length} preserved unreadable generation recovery record${visible.items.length===1?'':'s'} recorded for this account and workspace.`:'No durable generation quarantines recorded for this account and workspace.'}</p>
  <p>Any preserved opaque originals have unavailable client provenance; preserving or downloading them is not proof of scientific validity or permission to resubmit unknown work.</p>
  <button onClick={()=>load()}>Refresh durable quarantine inventory</button>
  {visible?.error&&<p role="status">{visible.error}</p>}
  {visible?.status!=='ready'&&visible?.items?.length>0&&<p>Previously verified records below are retained for inspection; they do not establish the current inventory.</p>}
  {(visible?.items||[]).map(item=><p key={item.id}>{item.id} · {item.archivedAt}<button onClick={()=>load(item.id)}>Inspect preserved unreadable recovery</button></p>)}
  {visible?.item&&<section aria-label="Preserved unreadable generation content">
   <p>Original opaque content. Missing client provenance has not been reconstructed.</p>
   <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:240,overflow:'auto'}}>{visible.item.raw}</pre>
   <button onClick={()=>download(`generation-quarantine-${visible.item.receipt.id}.json`,JSON.stringify(visible.item,null,2))}>Export preserved unreadable recovery and receipt</button>
  </section>}
 </details>;
}
