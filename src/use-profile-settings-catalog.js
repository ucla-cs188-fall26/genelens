import {useInsertionEffect,useMemo,useRef,useState} from 'react';

/** Read-only presentation claim. The scientific controller/library stays owned
 * by AutomaticAnalysis. Retired releases cannot clear a newer publisher. */
export function useProfileSettingsCatalog({owner,isCurrent}){
 const incarnation=useMemo(()=>({owner}),[owner]);
 const authority=useRef(null),lifetime=useRef(null),active=useRef(null),[snapshot,setSnapshot]=useState(null);
 useInsertionEffect(()=>{authority.current={incarnation,isCurrent};});
 useInsertionEffect(()=>{lifetime.current=incarnation;return()=>{if(lifetime.current===incarnation)lifetime.current=null;};},[incarnation]);
 const channel=useMemo(()=>({
  claim({status,library,rowTargetsReady=false}){
   const allowed=()=>{try{return !!owner&&typeof owner==='object'&&lifetime.current===incarnation&&authority.current?.incarnation===incarnation&&authority.current.isCurrent()===true;}catch{return false;}};
   if(!allowed())return()=>{};
   const record={owner,incarnation,status,library:status==='ready'?library:null,rowTargetsReady:rowTargetsReady===true};
   record.isCurrent=()=>active.current===record&&allowed();active.current=record;
   setSnapshot(record);
   return()=>{if(active.current!==record)return;active.current=null;if(allowed())setSnapshot(value=>value===record?null:value);};
  },
 }),[incarnation]);
 return {channel,catalog:snapshot?.incarnation===incarnation?snapshot:null};
}
