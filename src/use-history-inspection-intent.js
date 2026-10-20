import {useLayoutEffect,useRef} from 'react';

// Transient presentation authority only; persisted tool fields and immutable
// computation records remain owned by their existing stores.
export function useHistoryInspectionIntent(contextDependencies,notifyInputIntent,ownerDependencies=contextDependencies){
  const committed=useRef(null),serial=useRef(0),owner=useRef(null);
  useLayoutEffect(()=>{const lifetime={};owner.current=lifetime;return()=>{if(owner.current===lifetime)owner.current=null;};},ownerDependencies);
  useLayoutEffect(()=>{
    const context={};committed.current=context;serial.current++;
    return()=>{if(committed.current===context)committed.current=null;serial.current++;};
  },contextDependencies);
  function invalidate(){serial.current++;return notifyInputIntent?.();}
  function capture(){
    const context=committed.current,intent=serial.current;
    return()=>context!==null&&committed.current===context&&serial.current===intent;
  }
  function captureOwner(){const lifetime=owner.current;return()=>lifetime!==null&&owner.current===lifetime;}
  function begin(){
    // Notify once for this deliberate click, never mint a new intent after GET.
    notifyInputIntent?.();
    serial.current++;return capture();
  }
  return {invalidate,begin,capture,captureOwner};
}

// Status-only acknowledgement of the exact job already displayed. Never move
// another selected run, copy scientific payload, or promote an unknown outcome.
export function settleOriginalTerminalStatus(current,observed){
  if(!current?.id||current.id!==observed?.id||!['queued','running','unknown'].includes(current.status)||!['completed','failed','cancelled'].includes(observed.status))return current;
  return {...current,status:observed.status,finishedAt:observed.finishedAt};
}
