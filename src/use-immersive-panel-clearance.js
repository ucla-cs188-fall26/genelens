import {useCallback,useLayoutEffect,useRef} from 'react';

/** Presentation geometry only. Preserve the actual ordinary-surface ref and
 * callback cleanup; no data/source/focus authority and no document-wide lookup. */
export function useImmersivePanelClearance(forwardedRef,{enabled}){
 const attached=useRef(null);
 const ref=useCallback(node=>{
  if(!node){attached.current?.detach();return;}
  const entry={node,stop:null};attached.current=entry;
  const priorCleanup=typeof forwardedRef==='function'?forwardedRef(node):null;
  if(forwardedRef&&typeof forwardedRef!=='function')forwardedRef.current=node;
  let closed=false;
  entry.detach=()=>{if(closed)return;closed=true;if(attached.current===entry){entry.stop?.();attached.current=null;}if(typeof priorCleanup==='function')priorCleanup();else if(typeof forwardedRef==='function')forwardedRef(null);else if(forwardedRef?.current===node)forwardedRef.current=null;};
  return entry.detach;
 },[forwardedRef]);
 useLayoutEffect(()=>{
  const entry=attached.current;if(!entry)return;
  if(!enabled){entry.stop?.();entry.stop=null;return;}
  const node=entry.node,root=node.closest?.('.studio-app'),view=node.ownerDocument?.defaultView;
  const readChrome=()=>['.immersive-topbar','.workspace-quiet-status'].map(selector=>root.querySelector(selector)).filter(Boolean),parent=node.offsetParent;
  let chrome=root&&readChrome();
  if(!root||!view||root.getAttribute('data-layout')!=='immersive'){entry.stop?.();entry.stop=null;return;}
  if(entry.root===root&&entry.parent===parent&&entry.chrome?.length===chrome.length&&entry.chrome.every((value,index)=>value===chrome[index])){entry.measure?.();return;}
  entry.stop?.();
  const token={},style=node.style,computed=view.getComputedStyle(node),baseTop=parseFloat(computed.top)||0,original=new Map(['top','max-height'].map(key=>[key,{value:style.getPropertyValue(key),priority:style.getPropertyPriority(key)}])),owned=new Map();
  entry.root=root;entry.parent=parent;entry.chrome=chrome;entry.token=token;
  const current=()=>attached.current===entry&&entry.token===token&&node.isConnected!==false&&node.closest('.studio-app')===root&&root.contains(node)&&root.getAttribute('data-layout')==='immersive';
  const write=(key,value)=>{if(style.getPropertyValue(key)!==value||style.getPropertyPriority(key)!=='')style.setProperty(key,value);owned.set(key,value);};
  const measure=()=>{
   if(!current())return;
   const box=node.getBoundingClientRect(),bounds=root.getBoundingClientRect(),container=parent?.getBoundingClientRect?.()??bounds,origin=container.top+(parent?.clientTop||0)-(parent?.scrollTop||0);
   let top=origin+baseTop;
   for(const region of chrome){if(!region.getClientRects().length)continue;const regionBox=region.getBoundingClientRect();if(regionBox.width>0&&regionBox.height>0&&regionBox.right>box.left&&regionBox.left<box.right)top=Math.max(top,regionBox.bottom+8);}
   // Match WindowResize's existing eight-pixel viewport cap. A stricter competing
   // max-height would make the two ResizeObservers alternate at the size limit.
   // Auto height still retains the sidebar's original CSS bottom inset.
   const bottom=Math.min(view.innerHeight,bounds.bottom,container.bottom)-8;
   if(![top,bottom,origin].every(Number.isFinite))return;
   write('top',`${top-origin}px`);write('max-height',`${Math.max(0,bottom-top)}px`);
  };
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(measure):null;
  const observeSizes=()=>{for(const target of new Set([root,parent,node,...chrome].filter(Boolean)))observer?.observe(target);};observeSizes();
  // QuietStatus can mount from its own external-store subscription without an
  // App/Sidebar commit. Discover only direct child composition in this app root;
  // do not observe the document, descendants, text, attributes or other roots.
  const discovery=typeof MutationObserver==='function'?new MutationObserver(records=>{
   if(!current()||!records.some(record=>record.type==='childList'&&record.target===root))return;
   const next=readChrome();if(next.length===chrome.length&&next.every((value,index)=>value===chrome[index]))return;
   chrome=next;entry.chrome=next;observer?.disconnect();observeSizes();measure();
  }):null;discovery?.observe(root,{childList:true});
  view.addEventListener('resize',measure);entry.measure=measure;
  entry.stop=()=>{if(entry.token!==token)return;entry.token=null;observer?.disconnect();discovery?.disconnect();view.removeEventListener('resize',measure);for(const [key,value]of original){if(owned.has(key)&&style.getPropertyValue(key)===owned.get(key)&&style.getPropertyPriority(key)===''){if(value.value)style.setProperty(key,value.value,value.priority);else style.removeProperty(key);}}entry.root=null;entry.parent=null;entry.chrome=null;entry.measure=null;};
  measure();
 });
 useLayoutEffect(()=>()=>{attached.current?.stop?.();},[]);
 return ref;
}
