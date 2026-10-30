import {useLayoutEffect,useMemo,useRef,useSyncExternalStore} from 'react';
import {createRecordedAppDisplayReceiver} from './recorded-app-display-receiver.js';

// owner is an actual committed actor/session/workspace identity. Current mode,
// raw tool input and unrelated panel Return do not replace this owner.
export function useRecordedAppDisplayReceiver(owner,isCurrent){
 const receiver=useMemo(()=>createRecordedAppDisplayReceiver({isCurrent}),[owner]);
 const lifetime=useRef(null);
 useLayoutEffect(()=>{
  const active=lifetime.current?.receiver===receiver?lifetime.current:{receiver,generation:0};
  lifetime.current=active;const generation=++active.generation;
  return ()=>queueMicrotask(()=>{if(active.generation===generation){receiver.retire();if(lifetime.current===active)lifetime.current=null;}});
 },[receiver]);
 return receiver;
}

// The App and scene use separate invocations at their real cleanup boundaries.
// A microtask preserves React's cleanup/setup replay without refunding live
// aliases. It is not a downstream worker or GPU deletion acknowledgement.
export function useRecordedDisplayConsumer(receiver,receipt,kind){
 const activeRef=useRef(null);
 const read=()=>{const active=activeRef.current;if(active?.receiver===receiver&&active.receipt===receipt&&active.kind===kind)return active.lease?.isCurrent()?active.lease.state:null;return receipt?receiver.read(receipt):null;};
 const state=useSyncExternalStore(listener=>receipt?receiver.subscribe(receipt,listener):()=>{},read,()=>null);
 useLayoutEffect(()=>{
  if(!receipt)return;
  let active=activeRef.current;
  if(!active||active.receiver!==receiver||active.receipt!==receipt||active.kind!==kind){
   active={receiver,receipt,kind,lease:receiver.capture(receipt,kind),generation:0};activeRef.current=active;
  }
  const generation=++active.generation;
  return ()=>queueMicrotask(()=>{if(active.generation!==generation)return;active.lease?.release();active.lease=null;receiver.abandon(receipt);if(activeRef.current===active)activeRef.current=null;});
 },[receiver,receipt,kind]);
 return state;
}
