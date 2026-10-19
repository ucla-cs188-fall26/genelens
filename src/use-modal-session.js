import {useCallback,useLayoutEffect,useRef,useState} from 'react';
import {createModalSession,modalOwnerKey} from '../shared/modal-session.js';

export function useModalSession(userId,workspaceId){
 const [modal,writeModal]=useState(null),session=useRef(null);
 if(!session.current)session.current=createModalSession(modalOwnerKey(userId,workspaceId));
 session.current.observeOwner(modalOwnerKey(userId,workspaceId));
 useLayoutEffect(()=>()=>session.current.intent(),[]);
 const setModal=useCallback(value=>{
  // Invalidate synchronously at intent, before React processes the state update.
  session.current.intent();writeModal(value);
 },[]);
 const capture=useCallback(()=>session.current.capture(),[]);
 const isCurrent=useCallback(token=>session.current.isCurrent(token),[]);
 const invalidateOwner=useCallback((nextUserId,nextWorkspaceId)=>session.current.observeOwner(modalOwnerKey(nextUserId,nextWorkspaceId)),[]);
 return [modal,setModal,capture,isCurrent,invalidateOwner];
}
