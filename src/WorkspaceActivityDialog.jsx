import React,{useMemo,useRef,useLayoutEffect,useState} from 'react';
import Modal from './WorkspaceModal.jsx';
import ActivityPanel from './ActivityPanel.jsx';
import ActivityOriginalInspector from './ActivityOriginalInspector.jsx';
import {useActivityActor,activityActorCurrent} from './use-activity-actor.js';

// Presentation only: the existing App lifecycle owns the workspace monitor.
export default function WorkspaceActivityDialog({workspaceId,actorId,scopeOwner,sessionToken,readOnly=false,historical=false,isCurrent,onClose,cancellation}){
 const actor=useActivityActor(actorId);
 const owner=useMemo(()=>({}),[workspaceId,actorId,actor.epoch,scopeOwner,sessionToken,readOnly,historical]);
 const committed=useRef(null),[selected,setSelected]=useState(null);
 const latestSelection=useRef(null),returnIntent=useRef(null),surface=useRef(null),listHeading=useRef(null),originalHeading=useRef(null);
 const owns=()=>{
  const current=committed.current;
  try{return current?.owner===owner&&activityActorCurrent(actorId,actor.epoch)&&current.isCurrent?.()===true;}catch{return false;}
 };
 useLayoutEffect(()=>{
  const value={owner,isCurrent,onClose};committed.current=value;
  // Actual descendant refs attach before this parent commit. A monitor update
  // must never become another explicit inspection or another focus request.
  if(owns()){
   if(selected?.owner===owner&&latestSelection.current===selected&&!selected.focused&&focusable(originalHeading.current)){
    selected.focused=true;originalHeading.current.focus({preventScroll:true});
   }else if(!selected&&returnIntent.current?.owner===owner){
    const intent=returnIntent.current;returnIntent.current=null;
    const invoker=intent.invoker;
    const target=surface.current?.contains(invoker)&&focusable(invoker)?invoker:listHeading.current;
    if(focusable(target))target.focus({preventScroll:true});
   }
  }
  return()=>{if(committed.current===value)committed.current=null;};
 });
 const controls=useMemo(()=>{
  const owns=()=>{
   const current=committed.current;
   try{return current?.owner===owner&&activityActorCurrent(actorId,actor.epoch)&&current.isCurrent?.()===true;}catch{return false;}
  };
  return {
   open:(selection,metadata)=>{if(owns()){
    const next={owner,selection:{kind:selection.kind,id:selection.id},invoker:metadata?.invoker,focused:false};
    returnIntent.current=null;latestSelection.current=next;setSelected(next);
   }},
   closeOriginal:expected=>{if(owns()&&expected?.owner===owner&&latestSelection.current===expected){
    latestSelection.current=null;returnIntent.current={owner,invoker:expected.invoker};setSelected(null);
   }},
   close:()=>{if(owns())committed.current.onClose?.();}
  };
 },[owner,actorId,actor.epoch]);
 const selection=actor.available&&selected?.owner===owner?selected.selection:null;
 let metadataAvailable=false;
 try{metadataAvailable=cancellation?.canReadCapabilities?.()===true;}catch{}
 return <Modal title="Activity" onClose={controls.close}>
  <ActivityPanel workspaceId={workspaceId} actorId={actorId} readOnly={readOnly} historical={historical} onOpenOriginal={controls.open} surfaceRef={surface} headingRef={listHeading} canCancel={!readOnly&&!historical?cancellation?.canCancel:undefined} onRequestCancellation={!readOnly&&!historical?cancellation?.requestCancellation:undefined}/>
  {cancellation?.status&&<p role="status">{cancellationMessage(cancellation.status)}</p>}
  {!readOnly&&!historical&&cancellation?.readCapabilities&&<details><summary>AF3 cancellation capabilities</summary>
   <p>Read the current backend declaration for recorded AF3 jobs. This does not submit or cancel a job. Local model cancellation does not require this declaration.</p>
   <button disabled={!metadataAvailable||cancellation.configStatus?.status==='loading'} onClick={()=>{if(owns()&&cancellation.canReadCapabilities?.()===true)return cancellation.readCapabilities();}}>Read AF3 cancellation capabilities</button>
   {!metadataAvailable&&<p>No eligible recorded AF3 job with current read authority in this current monitor snapshot. Local model cancellation does not require this declaration.</p>}
   <p role="status">{cancellation.configStatus?.status==='loading'?'Reading AF3 cancellation capabilities…':cancellation.configStatus?.status==='ready'?'Backend declaration read; each original job still requires compatible support and current permission.':cancellation.configStatus?.message||'No current AF3 cancellation declaration is available for this opening.'}</p>
  </details>}
  {selection&&<ActivityOriginalInspector workspaceId={workspaceId} actorId={actorId} scopeOwner={owner} selection={selection} headingRef={originalHeading} onClose={()=>controls.closeOriginal(selected)}/>}
 </Modal>;
}

function cancellationMessage(state){
 const original=`Original ${state.selection?.kind||'job'} ${state.selection?.id||'identity unavailable'}`;
 const safe='Do not send another cancellation. Use Refresh activity or Open original to inspect the current job status.';
 if(state.phase==='pending')return `${original}: requesting cancellation; termination is not confirmed.`;
 if(state.phase==='unconfirmed')return `Original cancellation acknowledgement unconfirmed. ${original}: ${state.message||'The original outcome is unavailable.'} ${safe} Refreshing job status does not recover the original request acknowledgement.`;
 if(state.phase==='blocked')return `${original}: cancellation was not dispatched. ${state.message||'Current capability is unavailable.'}`;
 if(state.phase==='observed')return `${original}: provider status ${state.providerStatus}; cancellation ${state.cancellationStatus}. ${state.confirmed?'Cancellation confirmed. No repeat cancellation is needed.':'This observation does not confirm termination. '+safe}${state.message?' '+state.message:''}${state.refreshError?' Activity refresh failed: '+state.refreshError:''}`;
 return `${original}: cancellation state unavailable.`;
}

function focusable(node){
 try{
  if(!node?.isConnected||node.disabled||typeof node.focus!=='function'||!node.getClientRects?.().length)return false;
  for(let current=node;current;current=current.parentElement)if(current.hidden||current.inert||current.getAttribute?.('aria-hidden')==='true')return false;
  return true;
 }catch{return false;}
}
