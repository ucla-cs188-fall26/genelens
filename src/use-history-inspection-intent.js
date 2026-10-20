import {useLayoutEffect,useRef} from 'react';

// Transient presentation authority only; persisted tool fields and immutable
// computation records remain owned by their existing stores.
export function useHistoryInspectionIntent(contextDependencies,notifyInputIntent){
  const committed=useRef(null),serial=useRef(0);
  useLayoutEffect(()=>{
    const context={};committed.current=context;serial.current++;
    return()=>{if(committed.current===context)committed.current=null;serial.current++;};
  },contextDependencies);
  function invalidate(){serial.current++;return notifyInputIntent?.();}
  function begin(){
    // Notify once for this deliberate click, never mint a new intent after GET.
    notifyInputIntent?.();
    const context=committed.current,intent=++serial.current;
    return()=>context!==null&&committed.current===context&&serial.current===intent;
  }
  return {invalidate,begin};
}
