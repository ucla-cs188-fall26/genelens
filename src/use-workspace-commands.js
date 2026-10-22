import {useCallback,useLayoutEffect,useMemo,useRef} from 'react';
import {dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';

/** Presentation entry points share committed handlers, not render-written refs.
 * sessionToken identifies the auth lifetime, including same-account reentry.
 * isCurrent must check the existing synchronous owner refs at invocation. */
export function useWorkspaceCommands({actorId,workspaceId,historyIndex=null,sessionToken,verified=false,context={},handlers={},isCurrent,onUnavailable}){
 const ownerToken=useMemo(()=>({}),[actorId,workspaceId,historyIndex,sessionToken,verified]);
 const displayContext={...context,ownerToken};
 const committed=useRef(null);
 useLayoutEffect(()=>{
  const value={context:displayContext,handlers,isCurrent,onUnavailable,admitted:verified===true&&!!actorId&&!!workspaceId};
  committed.current=value;
  return()=>{if(committed.current===value)committed.current=null;};
 });
 const readContext=useCallback(()=>{
  const current=committed.current;
  return current?.admitted&&current.isCurrent?.()===true?current.context:{ownerToken:null,canEdit:false};
 },[]);
 const readHandlers=useCallback(()=>committed.current?.handlers||{},[]);
 const invoke=useCallback((id,...args)=>{
  const result=dispatchWorkspaceCommand(id,{readContext,readHandlers,expectedOwner:ownerToken,args});
  if(!result.executed)committed.current?.onUnavailable?.(result.reason);
  return result;
 },[ownerToken,readContext,readHandlers]);
 return {context:displayContext,handlers,readContext,readHandlers,invoke};
}
