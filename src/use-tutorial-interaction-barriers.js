import {useRef,useState,useLayoutEffect,useCallback} from 'react';

const unavailable=Object.freeze({inputActive:true,gestureActive:false,composing:false});
const equal=(a,b)=>a.inputActive===b.inputActive&&a.gestureActive===b.gestureActive&&a.composing===b.composing;
function owned(root,target){try{return !!root?.isConnected&&!!target&&root.contains(target);}catch{return false;}}
function editable(target){
 try{return ['INPUT','TEXTAREA','SELECT'].includes(target?.tagName)||target?.isContentEditable===true||target?.getAttribute?.('role')==='textbox';}catch{return false;}
}
function invitationControl(root,target){
 if(!owned(root,target))return false;
 let button=false;
 for(let node=target;node;node=node.parentElement){
  if(node.tagName==='BUTTON')button=true;
  if(node.getAttribute?.('data-tutorial-invitation')!==null&&node.getAttribute?.('data-tutorial-invitation')!==undefined)return button;
  if(node===root)break;
 }
 return false;
}

// Passive observation only. No prevention, focus writes, polling or authority
// grant. Physical pointer ownership outlives ref replacement/capture loss.
export function useTutorialInteractionBarriers({rootRef}){
 const lifetime=useRef(null),observers=useRef(new Set()),[flags,setFlags]=useState(unavailable);
 const notify=()=>{for(const listener of [...observers.current]){try{Promise.resolve(listener()).catch(()=>{});}catch{}}};
 const readCurrent=useCallback(()=>lifetime.current?.read()??unavailable,[]);
 const subscribe=useCallback(listener=>{if(typeof listener!=='function')throw TypeError('Interaction listener required.');observers.current.add(listener);try{Promise.resolve(listener()).catch(()=>{});}catch{}return()=>observers.current.delete(listener);},[]);
 useLayoutEffect(()=>{
  const host=globalThis.window,document=globalThis.document;
  if(!host?.addEventListener||!document?.addEventListener)return;
  const pointers=new Map();let active=true,focusTarget=document.activeElement,compositionTarget=null;
  let focused=typeof document.hasFocus==='function'?document.hasFocus():true,last=unavailable;
  function read(){
   if(!active)return unavailable;
   const root=rootRef?.current,available=!!root?.isConnected;
   return {inputActive:!available||!focused||document.visibilityState==='hidden'||owned(root,focusTarget)&&editable(focusTarget),gestureActive:pointers.size>0,composing:owned(root,compositionTarget)};
  }
  function publish(){const next=read();if(!equal(last,next)){last=next;setFlags(next);notify();}}
  const slot={read,publish};lifetime.current=slot;
  const focusIn=event=>{focusTarget=event.target;publish();};
  const focusOut=event=>{if(focusTarget===event.target)focusTarget=event.relatedTarget??null;publish();};
  const down=event=>{
   const root=rootRef?.current;
   // During boot there may not yet be a root. Still remember a physically
   // held pointer so attaching the workspace cannot expose an invitation mid-drag.
   if(root&&!owned(root,event.target)||invitationControl(root,event.target))return;
   if(event.buttons===0)return;
   pointers.set(event.pointerId,event.buttons??1);publish();
  };
  const up=event=>{
   if(!pointers.has(event.pointerId))return;
   if(event.buttons===0)pointers.delete(event.pointerId);
   else if(typeof event.buttons==='number')pointers.set(event.pointerId,event.buttons);
   publish();
  };
  const cancel=event=>{pointers.delete(event.pointerId);publish();};
  const captureLost=event=>{if(event.buttons===0)up(event);};
  const compositionStart=event=>{if(owned(rootRef?.current,event.target)&&editable(event.target)){compositionTarget=event.target;publish();}};
  const compositionEnd=event=>{if(compositionTarget===event.target){compositionTarget=null;publish();}};
  const blur=event=>{if(event.target!==host)return;focused=false;pointers.clear();compositionTarget=null;publish();};
  const focus=event=>{if(event.target!==host)return;focused=true;focusTarget=document.activeElement;publish();};
  const visibility=()=>{if(document.visibilityState==='hidden'){pointers.clear();compositionTarget=null;}else{focusTarget=document.activeElement;if(typeof document.hasFocus==='function')focused=document.hasFocus();}publish();};
  const listeners=[['focusin',focusIn],['focusout',focusOut],['pointerdown',down],['pointermove',up],['pointerup',up],['pointercancel',cancel],['lostpointercapture',captureLost],['compositionstart',compositionStart],['compositionend',compositionEnd],['blur',blur],['focus',focus]];
  for(const [type,handler]of listeners)host.addEventListener(type,handler,true);
  document.addEventListener('visibilitychange',visibility,true);publish();
  return()=>{
   active=false;if(lifetime.current===slot)lifetime.current=null;
   for(const [type,handler]of listeners)host.removeEventListener(type,handler,true);
   document.removeEventListener('visibilitychange',visibility,true);pointers.clear();
   notify();
  };
 },[rootRef]);
 // Stable subscribers outlive root-ref reconfiguration. Clear only at actual
 // hook retirement, after the lifetime cleanup has published failclosed state.
 useLayoutEffect(()=>()=>observers.current.clear(),[]);
 // Reconcile late/replaced actual roots without listener/ref attachment churn.
 useLayoutEffect(()=>{lifetime.current?.publish();});
 return {...flags,readCurrent,subscribe};
}
