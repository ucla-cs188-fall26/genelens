import {useLayoutEffect,useRef} from 'react';
import {modalFocusOwner} from './modal-focus-owner.js';
export function useModalFocus(dialog,close,onClose,doc=globalThis.document){
 const opener=useRef(doc?.activeElement),latest=useRef(onClose),ownership=useRef(null);
 useLayoutEffect(()=>{latest.current=onClose;},[onClose]);
 useLayoutEffect(()=>{
  if(!doc||!dialog.current)return;
  const owner=modalFocusOwner(doc).acquire({element:dialog.current,preferred:close.current,opener:opener.current,onClose:()=>latest.current()});
  ownership.current=owner;
  return()=>{owner.release();if(ownership.current===owner)ownership.current=null;};
 },[doc,dialog,close]);
 return {onKeyDown:event=>ownership.current?.keydown(event),onClickCapture:()=>ownership.current?.handoff(),onSubmitCapture:()=>ownership.current?.handoff(),onChangeCapture:()=>ownership.current?.handoff()};
}
