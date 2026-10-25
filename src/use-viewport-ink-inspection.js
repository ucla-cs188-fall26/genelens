import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {inkInspectionScope,sameViewportInkRecord} from '../shared/viewport-ink-inspection.js';
import {createOrdinarySurfaceFocus} from './ordinary-surface-focus.js';

export function useViewportInkInspection({annotations,workspaceId,userId,isLive,readOnly,inspectionScope,readRestoreAvailability,onRestoreSavedView,returnFocusBeforeClose=false}){
 const capability=inkInspectionScope(inspectionScope),owner=capability.owner;
 const returnBeforeUnmount=returnFocusBeforeClose===true;
 const lifetime=useMemo(()=>({}),[owner,workspaceId,userId,isLive,readOnly,returnBeforeUnmount]),initial=useMemo(()=>({lifetime,ticket:{}}),[lifetime]);
 const [stored,setStored]=useState(null),[outcome,setOutcome]=useState(null),choice=stored?.lifetime===lifetime?stored:initial,committed=useRef(null),intent=useRef(null),admitting=useRef(false);
 const listRootRef=useRef(null),inspectionRef=useRef(null),headingRef=useRef(null),focusOpening=useRef(null);
 useInsertionEffect(()=>{const entry={lifetime,choice,annotations,owner,isCurrent:capability.isCurrent,readRestoreAvailability,onRestoreSavedView};committed.current=entry;if(intent.current?.lifetime!==lifetime)intent.current=choice;return()=>{if(committed.current===entry)committed.current=null;};});
 const opaque=owner!==null&&['object','function'].includes(typeof owner),ready=opaque&&typeof capability.isCurrent==='function';
 function current(record,index,records){
  try{
   const entry=committed.current,same=()=>entry&&committed.current===entry&&entry.lifetime===lifetime&&entry.choice.ticket===choice.ticket&&intent.current?.ticket===choice.ticket&&entry.owner===owner&&sameViewportInkRecord(record,entry.annotations[index]);
   if(!same()||!opaque||typeof entry.isCurrent!=='function')return null;
   const captured={records,record,index};
   return entry.isCurrent(captured)===true&&same()&&entry.isCurrent(captured)===true&&same()?entry:null;
  }catch{return null;}
 }
 function replace(next){intent.current=next;setStored(next);}
 function inspect(record,index,records,invoker){
  if(admitting.current)return;admitting.current=true;
  try{if(current(record,index,records))replace({lifetime,ticket:{},record,index,records,invoker});}finally{admitting.current=false;}
 }
 const selected=choice.record&&sameViewportInkRecord(choice.record,annotations[choice.index])?choice:null;
 function visible(node){
  const root=listRootRef.current,doc=root?.ownerDocument;
  if(!node||!root||root.isConnected===false||node.isConnected===false||!root.contains(node)||node.disabled||node.closest?.('[hidden],[inert]')||!node.getClientRects?.().length||typeof node.focus!=='function')return false;
  const style=doc?.defaultView?.getComputedStyle?.(node);return style?.visibility!=='hidden'&&style?.visibility!=='collapse';
 }
 function focusCurrent(request){
  try{
   const entry=committed.current,opening=request.opening,expected=request.phase==='return'?request.closing:opening;
   const same=()=>focusOpening.current===request&&entry&&committed.current===entry&&listRootRef.current===request.root&&request.root?.isConnected!==false&&entry.lifetime===request.lifetime&&entry.owner===request.owner&&intent.current?.ticket===expected.ticket&&(entry.choice.ticket===expected.ticket||request.phase==='return'&&entry.choice.ticket===opening.ticket)&&sameViewportInkRecord(opening.record,entry.annotations[opening.index]);
   if(!same()||!request.owner||typeof entry.isCurrent!=='function')return false;
   const captured={records:opening.records,record:opening.record,index:opening.index};
   return entry.isCurrent(captured)===true&&same()&&entry.isCurrent(captured)===true&&same();
  }catch{return false;}
 }
 function disposeFocus(){focusOpening.current?.controller?.dispose();focusOpening.current=null;}
 useLayoutEffect(()=>()=>disposeFocus(),[lifetime]);
 useLayoutEffect(()=>{
  const previous=focusOpening.current;
  if(!selected){
   if(previous&&(previous.phase!=='return'||!focusCurrent(previous)))disposeFocus();
   // Once this committed occurrence has been replaced, its local opening is
   // retired. Returning values do not constitute another explicit Inspect.
   if(choice.record)replace({lifetime,ticket:{}});
   return;
  }
  if(previous?.opening.ticket===selected.ticket)return;
  disposeFocus();const doc=listRootRef.current?.ownerDocument;if(!doc)return;
  const request={lifetime,owner,opening:selected,phase:'open',root:listRootRef.current,surface:inspectionRef.current,controller:null};focusOpening.current=request;
  request.controller=createOrdinarySurfaceFocus({document:doc,isCurrent:()=>focusCurrent(request),mayRestore:()=>visible(request.opening.invoker),readRoot:()=>request.root,readSurface:()=>request.surface,...(returnBeforeUnmount?{schedule:callback=>{callback();return null;},cancel:()=>{}}:{})});
  request.controller.capture('ink-inspection',selected.invoker);
  const heading=headingRef.current,mayFocus=()=>focusCurrent(request)&&headingRef.current===heading&&visible(selected.invoker)&&visible(heading)&&(doc.activeElement===selected.invoker||doc.activeElement===doc.body);
  if(mayFocus()){heading.scrollIntoView?.({block:'nearest',inline:'nearest'});if(mayFocus())heading.focus({preventScroll:true});}
 });
 function close(){
  if(!selected||!current(selected.record,selected.index,selected.records))return;
  const next={lifetime,ticket:{}},request=focusOpening.current;
  if(request?.opening.ticket===selected.ticket){request.phase='return';request.closing=next;intent.current=next;request.controller.restore('ink-inspection');setStored(next);}
  else replace(next);
 }
 function availability(){
  if(!selected||!ready||typeof readRestoreAvailability!=='function'||typeof onRestoreSavedView!=='function')return {enabled:false,reason:'Restoring this saved view is unavailable until its current workspace connection is ready.'};
  try{const value=readRestoreAvailability(selected.record,selected.index);return value?.enabled===true?{enabled:true,reason:null}:{enabled:false,reason:value?.reason||'This saved view cannot be restored in the current context.'};}catch{return {enabled:false,reason:'This saved view cannot be restored in the current context.'};}
 }
 async function restore(){
  if(admitting.current||!selected)return;admitting.current=true;
  let issued;
  try{
   const entry=current(selected.record,selected.index,selected.records);if(!entry||typeof entry.readRestoreAvailability!=='function'||typeof entry.onRestoreSavedView!=='function')return;
   const value=entry.readRestoreAvailability(selected.record,selected.index);if(value?.enabled!==true||current(selected.record,selected.index,selected.records)!==entry)return;
   issued=entry.onRestoreSavedView(selected.record,selected.index,inspectionScope);
  }catch(error){if(current(selected.record,selected.index,selected.records))setOutcome({ticket:choice.ticket,text:error.message||String(error)});return;
  }finally{admitting.current=false;}
  try{return await issued;}catch(error){if(current(selected.record,selected.index,selected.records))setOutcome({ticket:choice.ticket,text:error.message||String(error)});}
 }
 return {ready,selected,inspect,close,restore,listRootRef,inspectionRef,headingRef,restoreAvailability:availability(),message:outcome?.ticket===choice.ticket?outcome.text:''};
}
