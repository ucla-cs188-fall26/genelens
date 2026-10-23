import {useMemo,useRef,useLayoutEffect,useState,useSyncExternalStore} from 'react';
import {workspaceFieldStore} from './workspace-field-owner.js';
import {createActivityOriginalInspector} from './activity-original-inspector.js';

export function useActivityOriginalInspector({workspaceId,actorId,scopeOwner,selection,snapshot,request,exportText}){
  const actorEpoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
  const available=workspaceFieldStore.actorAvailable(actorId);
  const owner=useMemo(()=>({}),[workspaceId,actorId,actorEpoch,scopeOwner,request,exportText]);
  const committed=useRef(null),[view,setView]=useState(null);
  const slot=useMemo(()=>({current:null}),[owner]);
  useLayoutEffect(()=>{committed.current={owner,actorId,actorEpoch,workspaceId,snapshot};});
  useLayoutEffect(()=>{
    const controller=createActivityOriginalInspector({
      readContext:()=>{const value=committed.current;return value?.owner===owner&&{...value,available:workspaceFieldStore.actorAvailable(value.actorId)&&workspaceFieldStore.actorVersion()===value.actorEpoch};},
      request,exportText,onState:state=>{if(committed.current?.owner===owner)setView({owner,state});}
    });slot.current=controller;
    return()=>{if(committed.current?.owner===owner)committed.current=null;if(slot.current===controller)slot.current=null;controller.dispose();};
  },[owner,slot,request,exportText]);
  useLayoutEffect(()=>{if(available&&selection)void slot.current?.inspect(selection);else slot.current?.clear();},[slot,available,selection,selection?.kind,selection?.id]);
  const state=available&&view?.owner===owner?view.state:{status:'idle'};
  return {state,exportOriginal:()=>state.status==='ready'&&slot.current?.exportOriginal(state)===true,
    close:callback=>{if(committed.current?.owner===owner&&workspaceFieldStore.actorAvailable(actorId)&&workspaceFieldStore.actorVersion()===actorEpoch)callback?.();}};
}
