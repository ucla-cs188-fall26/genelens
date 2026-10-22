import {useCallback,useLayoutEffect,useMemo,useRef} from 'react';
import {dispatchWorkspaceCommand,resolveWorkspaceCommand} from '../shared/workspace-command-registry.js';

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
 const resolve=id=>{
  const command=resolveWorkspaceCommand(id,displayContext,handlers);
  return verified===true&&actorId&&workspaceId&&isCurrent?.()===true?command:command?{...command,enabled:false,disabledReason:'Wait for a verified account and current workspace.'}:null;
 };
 const readCommand=useCallback(id=>{
  const current=readContext(),command=resolveWorkspaceCommand(id,current,readHandlers());
  return current.ownerToken===ownerToken?command:command?{...command,enabled:false,disabledReason:'The command belongs to a retired workspace or account.'}:null;
 },[ownerToken,readContext,readHandlers]);
 return {context:displayContext,handlers,readContext,readHandlers,invoke,resolve,readCommand};
}
