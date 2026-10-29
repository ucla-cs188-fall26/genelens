import {useInsertionEffect,useRef} from 'react';

/** Keyboard adapter only: original producers retain validation and publication. */
export function useOwnedNumericKeys(current,local){
 const committed=useRef(null);
 useInsertionEffect(()=>{const entry={local};committed.current=entry;return()=>{if(committed.current===entry)committed.current=null;};},[local]);
 return (event,{enabled=true,hasDraft,onCommit,onRestore})=>{
  if(!enabled||!hasDraft||event.defaultPrevented||event.target!==event.currentTarget||event.isComposing||event.nativeEvent?.isComposing||event.keyCode===229||event.nativeEvent?.keyCode===229||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||!['Enter','Escape'].includes(event.key)||committed.current?.local!==local||!current())return;
  event.preventDefault();event.stopPropagation();
  if(event.key==='Enter')onCommit();else onRestore();
 };
}
