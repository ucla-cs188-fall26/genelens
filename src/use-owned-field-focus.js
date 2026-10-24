import {useCallback,useInsertionEffect,useLayoutEffect,useRef} from 'react';

/** Explicit read-only presentation arrival. Parent owns request admission. */
export function useOwnedFieldFocus({request,owner,isCurrent,enabled,inputRef}){
 const node=useRef(null),committed=useRef(null),previous=useRef(null),retired=useRef(new WeakSet());
 const opaque=value=>value!==null&&['object','function'].includes(typeof value);
 useInsertionEffect(()=>{
  const old=previous.current;
  if(old&&(old.request!==request||old.owner!==owner)&&opaque(old.request?.token))retired.current.add(old.request.token);
  const entry={request,owner,isCurrent,enabled};previous.current=entry;committed.current=entry;
  return()=>{if(committed.current===entry)committed.current=null;};
 });
 const ref=useCallback(value=>{
  node.current=value;let cleanup;
  if(typeof inputRef==='function')cleanup=inputRef(value);else if(inputRef)inputRef.current=value;
  if(value)return()=>{if(node.current===value)node.current=null;if(typeof cleanup==='function')cleanup();else if(typeof inputRef==='function')inputRef(null);else if(inputRef?.current===value)inputRef.current=null;};
 },[inputRef]);
 useLayoutEffect(()=>{
  const entry=committed.current,target=node.current;
  if(!entry||!opaque(owner)||!opaque(request)||!opaque(request.token)||entry.request!==request||entry.owner!==owner||retired.current.has(request.token))return;
  const owns=()=>{try{const allowed=committed.current===entry&&node.current===target&&entry.isCurrent()===true&&request.isCurrent()===true;return allowed&&committed.current===entry&&node.current===target&&entry.isCurrent()===true;}catch{return false;}};
  if(!owns()){retired.current.add(request.token);return;}
  if(!enabled||!target||target.isConnected===false||target.disabled||target.closest?.('[hidden],[inert]')||!target.getClientRects?.().length)return;
  const style=target.ownerDocument?.defaultView?.getComputedStyle?.(target);
  if(style?.visibility==='hidden'||style?.visibility==='collapse'||style?.display==='none'||typeof target.focus!=='function')return;
  target.scrollIntoView?.({block:'nearest',inline:'nearest'});
  if(!owns())return;
  // Consume before native focus can reenter React or the owner callbacks.
  retired.current.add(request.token);target.focus({preventScroll:true});
 });
 return ref;
}
