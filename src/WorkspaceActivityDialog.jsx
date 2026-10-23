import React,{useMemo,useRef,useLayoutEffect,useState} from 'react';
import Modal from './WorkspaceModal.jsx';
import ActivityPanel from './ActivityPanel.jsx';
import ActivityOriginalInspector from './ActivityOriginalInspector.jsx';
import {useActivityActor,activityActorCurrent} from './use-activity-actor.js';

// Presentation only: the existing App lifecycle owns the workspace monitor.
export default function WorkspaceActivityDialog({workspaceId,actorId,scopeOwner,sessionToken,readOnly=false,historical=false,isCurrent,onClose}){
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
 return <Modal title="Activity" onClose={controls.close}>
  <ActivityPanel workspaceId={workspaceId} actorId={actorId} readOnly={readOnly} historical={historical} onOpenOriginal={controls.open} surfaceRef={surface} headingRef={listHeading}/>
  {selection&&<ActivityOriginalInspector workspaceId={workspaceId} actorId={actorId} scopeOwner={owner} selection={selection} headingRef={originalHeading} onClose={()=>controls.closeOriginal(selected)}/>}
 </Modal>;
}

function focusable(node){
 try{
  if(!node?.isConnected||node.disabled||typeof node.focus!=='function'||!node.getClientRects?.().length)return false;
  for(let current=node;current;current=current.parentElement)if(current.hidden||current.inert||current.getAttribute?.('aria-hidden')==='true')return false;
  return true;
 }catch{return false;}
}
