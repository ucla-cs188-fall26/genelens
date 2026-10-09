import {useCallback,useLayoutEffect,useRef} from 'react';

// Stable delivery identity, latest committed handler. An abandoned render must
// not expose a future workspace/history callback to an existing scene object.
export function useCommittedEvent(callback) {
  const committed=useRef(null);
  useLayoutEffect(()=>{committed.current=callback;});
  useLayoutEffect(()=>()=>{committed.current=null;},[]);
  return useCallback((...args)=>committed.current?.(...args),[]);
}
