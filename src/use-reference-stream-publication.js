import {useCallback,useLayoutEffect,useRef,useState} from 'react';
import {prepareReferenceStreamRootReceiver,referenceStreamPublicationReceiver} from './reference-stream-presentation-receiver.js';
// Opaque Main state only. Old exposed App ports are conservatively held until
// actual subtree teardown; layout replacement alone is NOT child alias proof.
export function useReferenceStreamPublication(){
 const [published,setPublished]=useState(null),active=useRef(null),pending=useRef(null),all=useRef(null),lifetime=useRef(0),mounted=useRef(false);
 if(!all.current)all.current=new Set();
 const prepare=useCallback(async(root,options)=>{
  const generation=lifetime.current,current=()=>mounted.current&&lifetime.current===generation&&!options.signal?.aborted;
  const earlier=pending.current;if(earlier)try{await earlier;}catch{}
  if(!current())throw new DOMException('Reference publication retired.','AbortError');
  let receiver=active.current;
  if(!receiver?.acceptsRoot(root)){
   const job=prepareReferenceStreamRootReceiver(root,options);pending.current=job;
   try{receiver=await job;if(!current()){receiver.close();receiver.acknowledgeAppUnmount();throw new DOMException('Reference publication retired.','AbortError');}const old=active.current;active.current=receiver;all.current.add(receiver);if(old&&old!==receiver)old.close();}finally{if(pending.current===job)pending.current=null;}
  }
  return receiver.prepareMetadataRoot(root,options);
 },[]);
 const publish=useCallback(cell=>{const receiver=cell?referenceStreamPublicationReceiver(cell):null;if(cell&&!receiver)throw Error('Original reference receipt required.');if(!cell)active.current?.close();setPublished(cell?Object.freeze({cell,receiver}):null);},[]);
 useLayoutEffect(()=>{const generation=++lifetime.current;mounted.current=true;return()=>{mounted.current=false;queueMicrotask(()=>{if(lifetime.current!==generation)return;for(const receiver of all.current){receiver.close();receiver.acknowledgeAppUnmount();}all.current.clear();active.current=null;});};},[]);
 useLayoutEffect(()=>{if(published)published.receiver.commit(published.cell);},[published]);
 return {prepare,publish,source:published,stream:published?.receiver.readMetadata(published.cell)??null};
}
