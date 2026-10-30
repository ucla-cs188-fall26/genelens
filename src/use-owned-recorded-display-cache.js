import {useEffect,useInsertionEffect,useLayoutEffect,useRef,useState} from 'react';
import {prepareOwnedRecordedDisplayCache} from './owned-recorded-display-cache.js';

// Main retains the committed display owner independently of a panel Inspect
// request. A canceled waiter does not revoke the pose used by another consumer.
export function useOwnedRecordedDisplayCache({publisher,owner,readFrame}){
 const committed=useRef(null),[prepared,setPrepared]=useState(null);
 useInsertionEffect(()=>{const value={publisher,owner,readFrame};committed.current=value;return()=>{if(committed.current===value)committed.current=null;};},[publisher,owner,readFrame]);
 useEffect(()=>{
  if(!publisher||!owner)return;
  const controller=new AbortController();let cache=null;
  const current=()=>!controller.signal.aborted&&committed.current?.publisher===publisher&&committed.current?.owner===owner;
  prepareOwnedRecordedDisplayCache({publisher,signal:controller.signal,readFrame:()=>current()?committed.current.readFrame():null}).then(value=>{if(!current()){value.release();return;}cache=value;setPrepared({publisher,owner,cache:value});},()=>{});
  return()=>{controller.abort();cache?.release();cache=null;};
 },[publisher,owner]);
 const cache=prepared&&prepared.publisher===publisher&&prepared.owner===owner?prepared.cache:null;
 // Only the actual committed App frame acknowledges the old canonical pose.
 useLayoutEffect(()=>{const frame=readFrame?.();if(cache&&frame)cache.acknowledge(frame.key);});
 return cache;
}
