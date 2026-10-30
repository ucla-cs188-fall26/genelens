import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';

// Focus belongs to the successful Return command, after its original DOM commit.
// This carries no input, source permission or renderer ownership.
export function useRecordedReturnFocus({owner,policy,source,inspection,isCurrent,readInspection,sourceCurrent=()=>true}){
 const scope=useMemo(()=>({}),[owner,policy,source.genome,source.chrom,source.start,source.sequence,source.sequenceRevision?.id]),committed=useRef(null),invokers=useRef(new WeakMap()),pending=useRef(null),inputRef=useRef(null),[serial,setSerial]=useState(0);
 useInsertionEffect(()=>{committed.current=scope;return()=>{if(committed.current===scope)committed.current=null;};},[scope]);
 const allowed=()=>{try{return committed.current===scope&&isCurrent()&&sourceCurrent();}catch{return false;}};
 useLayoutEffect(()=>{
  const request=pending.current;if(!request)return;pending.current=null;
  if(request.scope!==scope||inspection||!allowed()||readInspection()!==null)return;
  const usable=node=>!!node?.isConnected&&!node.disabled&&!node.closest?.('[hidden],[inert]')&&typeof node.getClientRects==='function'&&node.getClientRects().length>0&&getComputedStyle(node).visibility!=='hidden';
  const target=usable(request.node)?request.node:usable(inputRef.current)?inputRef.current:null;
  if(target){target.focus();target.scrollIntoView?.({block:'nearest',inline:'nearest'});}
 },[serial,inspection,scope]);
 return {inputRef,captureInvoker(node){return allowed()?{scope,node}:null;},bindInvoker(ticket,value){if(ticket?.scope===scope&&allowed()&&value&&readInspection()===value)invokers.current.set(value,ticket);},restore(value){if(!allowed()||readInspection()!==null)return;const original=value&&invokers.current.get(value);pending.current={scope,node:original?.scope===scope?original.node:null};setSerial(serial=>serial+1);}};
}
