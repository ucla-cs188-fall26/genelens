import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {contextMenuPosition} from '../shared/context-menu-position.js';
import {createOrdinarySurfaceFocus} from './ordinary-surface-focus.js';
const opaque=value=>value!==null&&['object','function'].includes(typeof value);

/** Current popup presentation only. Parent retains real callbacks/close updater. */
export function useContextMenuPresentation({position,scope,rootRef,onClose,labels,callbacks,actionKeys,readAction,onTab}){
 const legacyOwner=useMemo(()=>({}),[]),[rootEpoch,setRootEpoch]=useState(null),owner=scope===undefined?legacyOwner:scope?.owner,token=useMemo(()=>({}),[owner,position,rootEpoch]),intent=useMemo(()=>({used:false,closed:false}),[token]);
 const menuRef=useRef(null),items=useMemo(()=>labels.map(()=>({current:null})),[labels.length]),committed=useRef(null),controller=useRef(null),opened=useRef(null),[active,setActive]=useState(null),[placement,setPlacement]=useState(null),typed=useMemo(()=>({text:'',time:0}),[token]);
 useInsertionEffect(()=>{const entry={owner,token,intent,scope,position,rootRef,onClose,callbacks,actionKeys,readAction,onTab};committed.current=entry;return()=>{if(committed.current===entry)committed.current=null;};});
 function readRoot(){const entry=committed.current;return entry?.rootRef!==undefined?entry.rootRef.current:menuRef.current?.closest?.('.studio-app')??controller.current?.root;}
 function current(expected=token){try{const entry=committed.current,root=readRoot(),binding=controller.current;const own=()=>entry&&committed.current===entry&&entry.token===expected&&entry.position&&!entry.intent.closed&&opaque(entry.owner)&&binding===controller.current&&binding?.epoch===rootEpoch&&binding.root===root&&root?.isConnected!==false&&root?.contains?.(menuRef.current);if(!own())return false;const allowed=entry.scope===undefined||entry.scope?.isCurrent?.()===true;return allowed&&own()&&readRoot()===root;}catch{return false;}}
 function lifetime(expectedOwner,expectedRoot){try{const entry=committed.current;return !!entry&&entry.owner===expectedOwner&&opaque(expectedOwner)&&readRoot()===expectedRoot&&expectedRoot?.isConnected!==false&&(entry.scope===undefined||entry.scope?.isCurrent?.()===true)&&committed.current===entry&&readRoot()===expectedRoot&&expectedRoot.isConnected!==false;}catch{return false;}}
 const index=active?.token===token?active.index:1;
 function focusItem(next){if(!current())return;const node=items[next]?.current;if(!node||node.disabled)return;setActive({token,index:next});node.focus({preventScroll:true});node.scrollIntoView?.({block:'nearest',inline:'nearest'});}
 useLayoutEffect(()=>{
  const root=readRoot(),prior=controller.current;
  if(prior&&(prior.owner!==owner||prior.root!==root)){prior.value.dispose();controller.current=null;}
  let created=false;
  if(!controller.current&&root&&position&&opaque(owner)){const value=createOrdinarySurfaceFocus({document:root.ownerDocument??menuRef.current?.ownerDocument,isCurrent:()=>lifetime(owner,root),readRoot:()=>readRoot(),readSurface:()=>menuRef.current}),epoch={};controller.current={owner,root,value,epoch};setRootEpoch(epoch);created=true;}
  if(current()&&(created||opened.current!==token)){
   const value=controller.current?.value;if(scope===undefined)value?.capture('context-menu');else value?.capture('context-menu',scope.invoker);
   if(opened.current!==token&&items[1]?.current){opened.current=token;focusItem(1);}
  }
 });
 useLayoutEffect(()=>()=>{controller.current?.value.dispose();controller.current=null;},[]);
 useLayoutEffect(()=>{
  const node=menuRef.current;if(!node||!current())return;
  const view=node.ownerDocument?.defaultView??globalThis.window;let live=true;
  const measure=()=>{if(!live||menuRef.current!==node||!current())return;const rect=node.getBoundingClientRect(),next=contextMenuPosition(position,rect,{width:view.innerWidth,height:view.innerHeight});setPlacement(previous=>previous?.token===token&&Object.keys(next).every(key=>Object.is(previous.value[key],next[key]))?previous:{token,value:next});};
  measure();const observer=typeof ResizeObserver==='function'?new ResizeObserver(measure):null;observer?.observe(node);view.addEventListener('resize',measure);return()=>{live=false;observer?.disconnect();view.removeEventListener('resize',measure);};
 });
 function close(reason,issued=false){const entry=committed.current;if(entry?.token!==token||entry.intent.closed||(!issued&&!current()))return false;entry.intent.closed=true;if(reason==='escape'||reason==='close')controller.current?.value.restore('context-menu');if(entry.scope===undefined)entry.onClose?.();else entry.onClose?.({expectedPosition:position,reason});return true;}
 function invoke(next){if(!current()||intent.used)return false;const entry=committed.current;if(next!==0&&entry.readAction!==undefined){let allowed=false;try{allowed=entry.readAction(entry.actionKeys[next])?.enabled===true;}catch{}if(!allowed||!current()||committed.current!==entry)return false;}intent.used=true;if(next===0)return close('close',true);let failed=false,failure;try{entry.callbacks[next]?.();}catch(error){failed=true;failure=error;}finally{try{close('command',true);}catch(error){if(!failed)throw error;}}if(failed)throw failure;return true;}
 function onKeyDown(event){
  if(!current()||event.defaultPrevented||event.isComposing||event.nativeEvent?.isComposing||event.keyCode===229||event.metaKey||event.ctrlKey||event.altKey)return;
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close('escape');return;}
  if(event.key==='Tab'){committed.current?.onTab?.();close('tab');return;}
  const target=items.findIndex(ref=>ref.current===event.target),from=target>=0?target:index;
  const eligible=items.map((ref,i)=>ref.current&&!ref.current.disabled?i:null).filter(value=>value!==null);
  if(!eligible.length)return;
  let next=null;
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){const at=eligible.indexOf(from),delta=event.key==='ArrowDown'?1:-1;next=eligible[(at+delta+eligible.length)%eligible.length];}
  else if(event.key==='Home')next=eligible[0];else if(event.key==='End')next=eligible.at(-1);
  else if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();invoke(from);return;}
  else if(event.key.length===1){const time=Number.isFinite(event.timeStamp)?event.timeStamp:0,key=event.key.toLowerCase();typed.text=time-typed.time>700||typed.text===key?'':typed.text;typed.time=time;typed.text+=key;const match=eligible.find(i=>i>from&&labels[i].toLowerCase().startsWith(typed.text))??eligible.find(i=>labels[i].toLowerCase().startsWith(typed.text));if(match!==undefined)next=match;}
  if(next!==null){event.preventDefault();event.stopPropagation();focusItem(next);}
 }
 const fallback=contextMenuPosition(position,null,{width:globalThis.window?.innerWidth,height:globalThis.window?.innerHeight}),value=placement?.token===token?placement.value:fallback;
 return {menuRef,items,activeIndex:index,invoke,close,onKeyDown,style:{left:value.left,top:value.top,minWidth:0,maxWidth:value.maxWidth,maxHeight:value.maxHeight,overflowY:'auto',overflowX:'hidden'},isCurrent:current};
}
