import {useLayoutEffect,useMemo,useRef,useSyncExternalStore} from 'react';
import {createRecordedAppDisplayReceiver} from './recorded-app-display-receiver.js';

// owner is an actual committed actor/session/workspace identity. Current mode,
// raw tool input and unrelated panel Return do not replace this owner.
export function useRecordedAppDisplayReceiver(owner,isCurrent,{queueRetention=false}={}){
 const receiver=useMemo(()=>createRecordedAppDisplayReceiver({isCurrent,queueRetention}),[owner,queueRetention]);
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
 const read=()=>{const active=activeRef.current;if(active&&active.receiver===receiver&&active.receipt===receipt&&active.kind===kind)return active.lease?.isCurrent()?active.lease.state:null;return receipt?receiver.read(receipt):null;};
 const state=useSyncExternalStore(listener=>receipt?receiver.subscribe(receipt,listener):()=>{},read,()=>null);
 useLayoutEffect(()=>{
  if(!receipt)return;
  let active=activeRef.current;
  if(!active||active.receiver!==receiver||active.receipt!==receipt||active.kind!==kind){
   active={receiver,receipt,kind,lease:receiver.capture(receipt,kind),generation:0};activeRef.current=active;
  }
  const generation=++active.generation;
  return ()=>queueMicrotask(()=>{if(active.generation!==generation)return;active.lease?.release();active.lease=null;receiver.abandon(receipt,kind);if(activeRef.current===active)activeRef.current=null;});
 },[receiver,receipt,kind]);
 // A published source can retire before this consumer's first layout capture.
 // Only this actual empty commit acknowledges its own unused/preheld slot;
 // another root's scene commit is a separate acknowledgement.
 useLayoutEffect(()=>{
  if(!receipt||state!==null)return;
  const active=activeRef.current;
  if(active&&active.receiver===receiver&&active.receipt===receipt&&active.kind===kind){active.lease?.release();active.lease=null;}
  receiver.abandon(receipt,kind);
 },[receiver,receipt,kind,state]);
 return state;
}

// Canonical selected browse intent survives strict body/head replacement. Only
// actual localBrowse replacement or this consumer unmount acknowledges it.
export function useRecordedLocationConsumer(receiver,receipt){
 const activeRef=useRef(null);
 useLayoutEffect(()=>{
  if(!receipt)return;let active=activeRef.current;
  if(!active||active.receiver!==receiver||active.receipt!==receipt){active={receiver,receipt,lease:receiver.captureLocation(receipt),generation:0};activeRef.current=active;}
  const generation=++active.generation;
  return()=>queueMicrotask(()=>{if(active.generation!==generation)return;active.lease?.release();active.lease=null;receiver.abandonLocation(receipt);if(activeRef.current===active)activeRef.current=null;});
 },[receiver,receipt]);
}

// Resume view/range/selection aliases have their own family even when no
// biological browse state changed. App and Canvas each invoke this hook.
export function useRecordedResumeConsumer(receiver,receipt,kind){
 const activeRef=useRef(null);
 const current=useSyncExternalStore(listener=>receipt?receiver.subscribe(receipt,listener):()=>{},()=>!!receipt&&receiver.isFamilyCurrent(receipt),()=>false);
 useLayoutEffect(()=>{
  if(!receipt)return;let active=activeRef.current;
  if(!active||active.receiver!==receiver||active.receipt!==receipt||active.kind!==kind){active={receiver,receipt,kind,lease:receiver.captureFamily(receipt,kind),generation:0};activeRef.current=active;}
  const generation=++active.generation;
  return()=>queueMicrotask(()=>{if(active.generation!==generation)return;active.lease?.release();active.lease=null;receiver.abandon(receipt,kind);if(activeRef.current===active)activeRef.current=null;});
 },[receiver,receipt,kind]);
 useLayoutEffect(()=>{if(!receipt||current)return;const active=activeRef.current;if(active&&active.receiver===receiver&&active.receipt===receipt&&active.kind===kind){active.lease?.release();active.lease=null;}receiver.abandon(receipt,kind);},[receiver,receipt,kind,current]);
}
