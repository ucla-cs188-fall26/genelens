import {useCallback,useLayoutEffect,useRef,useState} from 'react';
import {createClearableDirectStateQueue} from './clearable-direct-state-queue.js';

// Only direct-value callers may use this transport. A functional source writer
// needs its own admitted construction and lineage protocol, not this setter.
// Downstream raw consumers still need their independent physical holds.
export function useClearableDirectState(initialValue){
 const queueRef=useRef(null),lifetime=useRef(0);
 if(queueRef.current===null){const queue=createClearableDirectStateQueue();queueRef.current={queue,initialCell:queue.enqueue(initialValue)};}
 const {queue,initialCell}=queueRef.current;
 // StrictMode may call a lazy initializer twice. Enqueue exactly once for this
 // hook's stable ref; the React state initializer itself has no queue effects.
 const [cell,setCell]=useState(initialCell);
 const dispatchPrepared=useCallback(next=>{if(!queue.owns(next))throw TypeError('Exact prepared queue cell required.');setCell(queue.action(next));return next;},[queue]);
 const setDirect=useCallback((value,release)=>{
  if(typeof value==='function')throw TypeError('Direct state value required.');
  const next=queue.enqueue(value,release);value=null;release=null;
  setCell(queue.action(next));
  return next;
 },[queue]);
 useLayoutEffect(()=>{queue.commit(cell);},[queue,cell]);
 useLayoutEffect(()=>{
  const generation=++lifetime.current;
  return()=>queueMicrotask(()=>{if(lifetime.current===generation)queue.close();});
 },[queue]);
 // React memoizedState/baseState and queued/eager actions contain cells only.
 return [queue.read(cell),setDirect,cell,queue,dispatchPrepared];
}
