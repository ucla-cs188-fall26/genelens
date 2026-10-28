import {secondaryPointerActivation,isAppleKeyboardPlatform} from '../shared/platform-shortcuts.js';
import {useInsertionEffect,useLayoutEffect,useRef,useState} from 'react';

/** App-owned popup admission and field handoff; scientific callbacks stay owned
 * by their original command implementations. No DOM search or delayed focus. */
export function useWorkspaceContextMenu({position,setPosition,owner,rootRef,readContext,isCurrent,captureIntent,isIntentCurrent,readAction,onFrame,onSelect,onEdit,onAnnotate,onHighlightClicks,onProperties}){
 const committed=useRef(null),active=useRef(null),returnTicket=useRef(null),pending=useRef(null),epoch=useRef(0),searchRef=useRef(null),annotationRef=useRef(null),[annotationRequest,setAnnotationRequest]=useState(null);
 useInsertionEffect(()=>{const entry={position,setPosition,owner,rootRef,readContext,isCurrent,captureIntent,isIntentCurrent,readAction,onFrame,onSelect,onEdit,onAnnotate,onHighlightClicks,onProperties};committed.current=entry;return()=>{if(committed.current===entry)committed.current=null;};});
 const baseCurrent=ticket=>{try{const entry=committed.current,root=entry?.rootRef.current;const owns=()=>entry&&committed.current===entry&&entry.owner===ticket?.owner&&root===ticket.root&&root?.isConnected!==false;const allowed=!!owns()&&entry.isCurrent()===true&&entry.readContext()===ticket.context&&entry.isIntentCurrent(ticket.intent)===true;return allowed&&!!owns()&&entry.isCurrent()===true&&entry.readContext()===ticket.context&&!!owns();}catch{return false;}};
 const popupCurrent=ticket=>!!ticket&&active.current===ticket&&committed.current?.position===ticket.position&&baseCurrent(ticket);
 const cancelPreparation=()=>{epoch.current++;pending.current=null;setAnnotationRequest(null);};
 useLayoutEffect(()=>{
  const root=rootRef.current;if(!root)return;const doc=root.ownerDocument;
  const interaction=event=>{if(!event.isTrusted||!pending.current&&!returnTicket.current)return;if(event.type==='focusin'&&pending.current&&event.target===annotationRef.current&&root.contains(event.target))return;returnTicket.current=null;if(pending.current)cancelPreparation();};
  for(const type of ['pointerdown','keydown','compositionstart','beforeinput','focusin'])doc.addEventListener(type,interaction,true);
  return()=>{for(const type of ['pointerdown','keydown','compositionstart','beforeinput','focusin'])doc.removeEventListener(type,interaction,true);};
 });
 useLayoutEffect(()=>{const ticket=active.current;if(position&&(!ticket||!popupCurrent(ticket))){if(ticket?.position===position)active.current=null;setPosition(current=>current===position?null:current);}if(pending.current&&!pending.current.isCurrent())cancelPreparation();});
 useInsertionEffect(()=>()=>{active.current=null;returnTicket.current=null;pending.current=null;epoch.current++;},[]);
 function capture(){try{const entry=committed.current,root=entry?.rootRef.current;if(!entry||entry.owner!==owner||!root||root.isConnected===false||entry.isCurrent()!==true)return null;const context=entry.readContext();if(!context)return null;const ticket={owner,root,context,intent:entry.captureIntent()};return baseCurrent(ticket)?ticket:null;}catch{return null;}}
 function open({x,y,invoker,event,ticket=capture()}){
  if(event?.defaultPrevented||event?.isComposing||event?.nativeEvent?.isComposing||event?.keyCode===229||event?.ctrlKey&&!(isAppleKeyboardPlatform(globalThis.navigator?.platform)&&secondaryPointerActivation(event))||event?.metaKey||event?.altKey||!Number.isFinite(x)||!Number.isFinite(y)||!ticket||!baseCurrent(ticket)||!ticket.root.contains(invoker)||invoker?.isConnected===false)return false;
  cancelPreparation();returnTicket.current=null;const next={...ticket,position:{x,y},invoker};active.current=next;committed.current.setPosition(next.position);return true;
 }
 function close(metadata){const expected=metadata?.expectedPosition;if(!expected)return false;const ticket=active.current;if(ticket?.position===expected){returnTicket.current=['escape','close'].includes(metadata.reason)?ticket:null;active.current=null;}committed.current?.setPosition(current=>current===expected?null:current);return true;}
 function prepareTab(){
  const ticket=active.current,target=ticket?.invoker;if(ticket?.position!==position||!popupCurrent(ticket)||!target||target.isConnected===false||!ticket.root.contains(target)||target.disabled||target.closest?.('[hidden],[inert]')||!target.getClientRects?.().length||typeof target.focus!=='function')return false;
  const style=target.ownerDocument?.defaultView?.getComputedStyle?.(target);if(style?.visibility==='hidden'||style?.visibility==='collapse'||style?.display==='none')return false;
  if(!popupCurrent(ticket))return false;target.focus({preventScroll:true});return popupCurrent(ticket);
 }
 function invoke(key){const ticket=active.current,entry=committed.current;if(ticket?.position!==position||ticket?.owner!==owner||!popupCurrent(ticket))return false;let allowed=false;try{allowed=entry.readAction(key)?.enabled===true;}catch{}if(!allowed||!popupCurrent(ticket)||committed.current!==entry)return false;
  if(key==='search'){const target=searchRef.current;if(!target||target.isConnected===false||target.disabled||!ticket.root.contains(target)||target.closest?.('[hidden],[inert]')||!target.getClientRects?.().length)return false;target.focus({preventScroll:true});return true;}
  if(key==='annotate'){
   const stamp=epoch.current,request={token:{},isCurrent:()=>pending.current===request&&epoch.current===stamp&&baseCurrent(ticket)};pending.current=request;setAnnotationRequest(request);try{entry.onAnnotate();}catch(error){cancelPreparation();throw error;}return true;
  }
  const callback={frame:entry.onFrame,select:entry.onSelect,edit:entry.onEdit,properties:entry.onProperties,highlightClicks:entry.onHighlightClicks}[key];if(typeof callback!=='function')return false;callback();return true;
 }
 const currentTicket=active.current??returnTicket.current;
 return {capture,open,close,prepareTab,retire:()=>{active.current=null;returnTicket.current=null;cancelPreparation();},searchRef,annotationRef,annotationFocusRequest:annotationRequest,
  // Closing retires dispatch immediately. A separate current return ticket may
  // outlive DOM removal until the existing focus controller's one owned frame.
  scope:{owner,invoker:currentTicket?.invoker,isCurrent:()=>!!currentTicket&&baseCurrent(currentTicket)&&(active.current===currentTicket||!active.current&&returnTicket.current===currentTicket)},
  readAction:key=>{try{return committed.current?.readAction(key)||null;}catch{return null;}},
  frame:()=>invoke('frame'),select:()=>invoke('select'),edit:()=>invoke('edit'),annotate:()=>invoke('annotate'),highlightClicks:()=>invoke('highlightClicks'),properties:()=>invoke('properties'),search:()=>invoke('search')};
}
