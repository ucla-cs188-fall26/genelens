import {useInsertionEffect,useMemo,useRef,useState} from 'react';
import {inkInspectionScope,sameViewportInkRecord} from '../shared/viewport-ink-inspection.js';

export function useViewportInkInspection({annotations,workspaceId,userId,isLive,readOnly,inspectionScope,readRestoreAvailability,onRestoreSavedView}){
 const capability=inkInspectionScope(inspectionScope),owner=capability.owner;
 const lifetime=useMemo(()=>({}),[owner,workspaceId,userId,isLive,readOnly]),initial=useMemo(()=>({lifetime,ticket:{}}),[lifetime]);
 const [stored,setStored]=useState(null),[outcome,setOutcome]=useState(null),choice=stored?.lifetime===lifetime?stored:initial,committed=useRef(null),intent=useRef(null),admitting=useRef(false);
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
 function close(){if(selected&&current(selected.record,selected.index,selected.records))replace({lifetime,ticket:{}});}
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
 return {ready,selected,inspect,close,restore,restoreAvailability:availability(),message:outcome?.ticket===choice.ticket?outcome.text:''};
}
