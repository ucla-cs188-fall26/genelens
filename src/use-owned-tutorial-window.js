import {useMemo,useRef,useState,useLayoutEffect} from 'react';
import {createOrdinarySurfaceFocus} from './ordinary-surface-focus.js';

// Root supplies an opaque actor/session owner and its synchronous current guard.
// The guide itself continues to own profile/goal/progress/setup semantics.
export function useOwnedTutorialWindow({owner,isCurrent,modalOpen=false,rootRef}){
 const incarnation=useMemo(()=>({}),[owner]),committed=useRef(null),intent=useRef(null);
 const focusRef=useRef(null),surfaceRef=useRef(null),returnFocus=useRef(null),[state,setState]=useState(null);
 const usedHandoff=useRef(null);
 const owns=()=>{try{return owner!=null&&committed.current?.incarnation===incarnation&&committed.current.isCurrent?.()===true;}catch{return false;}};
 useLayoutEffect(()=>{
  const value={incarnation,isCurrent,modalOpen,state};committed.current=value;
  const token=intent.current;
  if(state?.incarnation===incarnation&&state.token===token&&!token.consumed){
   // Another dialog owns focus now. Do not save a surprise delayed focus request.
   if(!owns()||modalOpen)token.consumed=true;
   else if(focusable(focusRef.current)&&surfaceRef.current?.contains(focusRef.current)){
    token.consumed=true;focusRef.current.focus({preventScroll:true});
   }
  }
  return()=>{if(committed.current===value)committed.current=null;};
 });
 useLayoutEffect(()=>{
  if(!rootRef)return;
  const controller=createOrdinarySurfaceFocus({document:rootRef.current?.ownerDocument??globalThis.document,isCurrent:owns,mayRestore:()=>!committed.current?.modalOpen,readRoot:()=>rootRef.current,readSurface:()=>surfaceRef.current});
  const slot={incarnation,controller};returnFocus.current=slot;
  return()=>{if(returnFocus.current===slot)returnFocus.current=null;controller.dispose();};
 },[incarnation,rootRef]);
 function open(){
  if(!owns())return null;
  if(returnFocus.current?.incarnation===incarnation)returnFocus.current.controller.capture('tutorial');
  const token={incarnation,consumed:false};intent.current=token;
  setState({incarnation,token,collapsed:false});return token;
 }
 function close(explicitToken){
  // Optional exact token supports an imperative open/close in the same batch.
  // Native button events are not tokens; literal rendered close captures state.
  const expected=explicitToken?.incarnation===incarnation?explicitToken:state?.token;
  if(!owns()||!expected||intent.current!==expected)return;
  if(returnFocus.current?.incarnation===incarnation)returnFocus.current.controller.restore('tutorial');
  intent.current=null;setState(null);
 }
 function handoff(action){
  const expected=state?.token;
  if(!owns()||committed.current?.modalOpen||committed.current?.state!==state||usedHandoff.current===state||!expected||intent.current!==expected||state.collapsed||typeof action!=='function')return {executed:false,reason:'Expand the current tutorial before opening a task.'};
  usedHandoff.current=state;
  let result;try{result=action();}catch(error){usedHandoff.current=null;throw error;}
  const accepted=result?.executed===true&&result.value!==false;
  if(!accepted)usedHandoff.current=null;
  if(accepted&&owns()&&intent.current===expected){
   // Yield to the destination's existing focus route, without restoring the opener.
   setState(value=>value?.token===expected?{...value,collapsed:true}:value);
  }
  return result;
 }
 function toggle(){
  const expected=state?.token;if(!owns()||!expected||intent.current!==expected)return;
  setState(value=>value?.token===expected?{...value,collapsed:!value.collapsed}:value);
 }
 let visible=false;try{visible=owner!=null&&state?.incarnation===incarnation&&intent.current===state.token&&isCurrent?.()===true;}catch{}
 return {visible,collapsed:visible&&state.collapsed===true,open,close,toggle,handoff,focusRef,surfaceRef};
}
function focusable(node){
 try{
  if(!node?.isConnected||node.disabled||typeof node.focus!=='function'||!node.getClientRects?.().length)return false;
  for(let current=node;current;current=current.parentElement)if(current.hidden||current.inert||current.getAttribute?.('aria-hidden')==='true')return false;
  return true;
 }catch{return false;}
}
