import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useSyncExternalStore} from 'react';
// No resource acquisition or retention from render. Insertion lifetime survives
// Suspense layout hiding; only a real layout commit acknowledges the snapshot.
export function useEvidencePublicationSnapshot(store){
 const token=useMemo(()=>Object.freeze({}),[store]),connection=useRef(null);
 const snapshot=useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot);
 useInsertionEffect(()=>{const captured=store.connect(token);connection.current=captured;return()=>{if(connection.current===captured)connection.current=null;captured.disconnect();store.dispose({notifySubscribers:false});};},[store,token]);
 useLayoutEffect(()=>{connection.current?.commit(snapshot);},[store,snapshot]);
 return snapshot;
}
