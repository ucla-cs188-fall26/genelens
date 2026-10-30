import {useInsertionEffect,useMemo,useRef,useState} from 'react';

// Cleanup failures retain the opaque funded consumer for retry, including after
// unmount. This set grants no source identity and retains no panel callbacks.
const failedCleanup=new Set();
function release(consumer){
 try{consumer.release();failedCleanup.delete(consumer);return true;}
 catch{failedCleanup.add(consumer);return false;}
}
function retryCleanup(){for(const consumer of failedCleanup)release(consumer);}

// The producer must admit the actual source before returning a link consumer.
// A click requests the browser download; replacement/unmount clears the actual
// anchor and URL. Elapsed time is never used as a native completion signal.
export function usePreparedDownload({owner,policy,isCurrent,onError}){
 const group=useMemo(()=>({pending:null,consumer:null}),[owner,policy]),committed=useRef(null),[waiting,setWaiting]=useState(null);
 useInsertionEffect(()=>{
  committed.current=group;
  return()=>{
   if(committed.current===group)committed.current=null;
   group.pending?.abort();group.pending=null;
   if(group.consumer){release(group.consumer);group.consumer=null;}
  };
 },[group]);
 const current=()=>{try{return committed.current===group&&isCurrent()===true;}catch{return false;}};
 return {waiting:waiting===group,async run(prepare){
  if(!current()||group.pending)return false;
  retryCleanup();
  if(group.consumer){if(!release(group.consumer)){onError?.('The previous download could not be released. Try exporting again.');return false;}group.consumer=null;}
  const controller=new AbortController();group.pending=controller;setWaiting(group);
  const allowed=()=>group.pending===controller&&!controller.signal.aborted&&current();
  let consumer=null;
  try{
   const preparing=prepare({signal:controller.signal,isCurrent:()=>!controller.signal.aborted&&current()});prepare=null;
   consumer=await preparing;
   if(!allowed()){release(consumer);consumer=null;return false;}
   group.consumer=consumer;consumer=null;
   const anchor=document.createElement('a');anchor.hidden=true;
   if(!group.consumer.mount(anchor))throw new DOMException('Download source retired.','AbortError');
   document.body.appendChild(anchor);
   if(!allowed()||!group.consumer.request())throw new DOMException('Download source retired.','AbortError');
   return true;
  }catch(error){
   if(consumer)release(consumer);
   if(group.consumer){release(group.consumer);group.consumer=null;}
   if(current()&&error?.name!=='AbortError')onError?.(error?.message||'Download preparation failed.');
   return false;
  }finally{
   prepare=null;
   if(group.pending===controller)group.pending=null;
   if(current())setWaiting(null);
  }
 }};
}
