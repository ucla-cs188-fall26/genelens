import {recordDiagnosticTrigger} from '../shared/commit-diagnostic.js';
import {useCallback,useLayoutEffect,useRef,useState} from 'react';
import {prepareReferenceStreamRootReceiver,referenceStreamPublicationReceiver} from './reference-stream-presentation-receiver.js';
// Opaque Main state only. Layout replacement retires the old App field cell;
// independent Canvas/preview/Worker purposes continue to own their own backing.
// Existing derived scalar copies remain separately qualified.
export function useReferenceStreamPublication({actorId}={}){
 const [published,setPublished]=useState(null),active=useRef(null),pending=useRef(null),all=useRef(null),lifetime=useRef(0),mounted=useRef(false),committed=useRef(null),pendingCommit=useRef(null),releaseObservers=useRef(null);
 // Pending state presence only; an aborted render is not a committed/current source.
 if(published&&published!==committed.current)recordDiagnosticTrigger(globalThis.window,'reference-main-receipt-render');
 if(!all.current)all.current=new Set();
 if(!releaseObservers.current)releaseObservers.current=new WeakMap();
 const prepare=useCallback(async(root,options)=>{
  const generation=lifetime.current,current=()=>mounted.current&&lifetime.current===generation&&!options.signal?.aborted;
  const earlier=pending.current;if(earlier)try{await earlier;}catch{}
  if(!current())throw new DOMException('Reference publication retired.','AbortError');
  let receiver=active.current;
  if(!receiver?.acceptsRoot(root)){
   const job=prepareReferenceStreamRootReceiver(root,options);pending.current=job;
   try{receiver=await job;if(!current()){receiver.close();receiver.acknowledgeAppUnmount();throw new DOMException('Reference publication retired.','AbortError');}const old=active.current;active.current=receiver;all.current.add(receiver);const captured=receiver,done=()=>{all.current.delete(captured);releaseObservers.current.delete(captured);if(active.current===captured)active.current=null;};releaseObservers.current.set(receiver,done);receiver.onReleased(done);if(old&&old!==receiver)old.close();}finally{if(pending.current===job)pending.current=null;}
  }
  try{const cell=await receiver.prepareMetadataRoot(root,options);try{if(receiver.wantsMolecularControl()&&typeof actorId==='string'&&actorId)await receiver.prepareMolecularControl(cell,{...options,actorId});if(!current())throw new DOMException('Reference publication retired.','AbortError');return cell;}catch(error){receiver.queue.discard(cell);throw error;}}finally{root=null;options=null;}
 },[actorId]);
 const publish=useCallback((cell,{pendingCoverage,onCommitted}={})=>{const previous=committed.current;if(!cell&&pendingCoverage&&previous?.receiver.retainCurrentForPending(previous.cell,pendingCoverage))return;const receiver=cell?referenceStreamPublicationReceiver(cell):null;if(cell&&!receiver)throw Error('Original reference receipt required.');if(!cell)active.current?.discardCurrent();pendingCommit.current=cell&&onCommitted?{cell,callback:onCommitted}:null;setPublished(cell?Object.freeze({cell,receiver}):null);},[]);
 useLayoutEffect(()=>{const generation=++lifetime.current;mounted.current=true;return()=>{mounted.current=false;pendingCommit.current=null;queueMicrotask(()=>{if(lifetime.current!==generation)return;for(const receiver of all.current){receiver.close();receiver.acknowledgeAppUnmount();}all.current.clear();active.current=null;});};},[]);
 useLayoutEffect(()=>{
  const previous=committed.current;committed.current=published;
  if(published&&published.receiver.commit(published.cell)){const pending=pendingCommit.current;if(pending?.cell===published.cell){pendingCommit.current=null;pending.callback();}}
  if(previous&&previous!==published)previous.receiver.acknowledgeAppReplacement(previous.cell);
 },[published]);
 return {prepare,publish,source:published,stream:published?.receiver.readMetadata(published.cell)??null};
}
