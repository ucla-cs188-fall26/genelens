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
 useLayoutEffect(()=>{
  const value={owner,isCurrent,onClose};committed.current=value;
  return()=>{if(committed.current===value)committed.current=null;};
 });
 const controls=useMemo(()=>{
  const owns=()=>{
   const current=committed.current;
   try{return current?.owner===owner&&activityActorCurrent(actorId,actor.epoch)&&current.isCurrent?.()===true;}catch{return false;}
  };
  return {
   open:selection=>{if(owns())setSelected({owner,selection:{kind:selection.kind,id:selection.id}});},
   closeOriginal:()=>{if(owns())setSelected(null);},
   close:()=>{if(owns())committed.current.onClose?.();}
  };
 },[owner,actorId,actor.epoch]);
 const selection=actor.available&&selected?.owner===owner?selected.selection:null;
 return <Modal title="Activity" onClose={controls.close}>
  <ActivityPanel workspaceId={workspaceId} actorId={actorId} readOnly={readOnly} historical={historical} onOpenOriginal={controls.open}/>
  {selection&&<ActivityOriginalInspector workspaceId={workspaceId} actorId={actorId} scopeOwner={owner} selection={selection} onClose={controls.closeOriginal}/>}
 </Modal>;
}
