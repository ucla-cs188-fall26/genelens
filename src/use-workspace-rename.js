import {useCallback,useInsertionEffect,useRef,useState} from 'react';
import {useWorkspaceField,useWorkspaceFieldReceipt,useToolDraftStatus,workspaceFieldReceiptCurrent} from './use-workspace-field.js';

/** Private naming preparation and initial admission only. Original action,
 * journal, authorization and accepted rename event remain App-owned. */
export function useWorkspaceRename(options){
 const {owner,actorId,workspaceId,currentName='',permission}=options;
 const [name,writeName]=useWorkspaceField(workspaceId,'workspace-rename','name',currentName);
 const receipt=useWorkspaceFieldReceipt(workspaceId,'workspace-rename','name',currentName),storage=useToolDraftStatus(workspaceId);
 const committed=useRef(null),opening=useRef(null),inputIntent=useRef(0),flights=useRef(new Map()),admitting=useRef(false);
 const [opened,setOpened]=useState(null),[phase,setPhase]=useState(null),[,notify]=useState(0);
 const key=typeof actorId==='string'&&actorId&&typeof workspaceId==='string'&&workspaceId?JSON.stringify([actorId,workspaceId]):null;
 useInsertionEffect(()=>{const entry={...options,name,writeName,receipt,key};committed.current=entry;return()=>{if(committed.current===entry)committed.current=null;};});
 useInsertionEffect(()=>()=>{committed.current=null;opening.current=null;},[]);
 const current=useCallback(expected=>{try{const entry=committed.current;const owns=()=>entry&&committed.current===entry&&entry.owner===expected&&!!entry.key;return owns()&&entry.isCurrent()===true&&owns()?entry:null;}catch{return null;}},[]);
 const eligible=entry=>{try{const value=entry.readPermission();return current(entry.owner)===entry&&value?.enabled===true;}catch{return false;}};
 const recovery=entry=>{try{const rows=entry.readRecovery();if(!Array.isArray(rows))return 'Original rename recovery status is unavailable. Review Workspace status before saving.';return rows.some(row=>row?.request?.type==='rename'&&row.status!=='rejected')?'An earlier rename has an unresolved original operation. Review recovery before saving another name.':null;}catch{return 'Original rename recovery status is unavailable. Review Workspace status before saving.';}};
 const announce=(entry,message)=>{if(current(entry.owner)===entry)entry.onUnavailable?.(message);};
 const open=useCallback(()=>{
  const entry=current(owner);if(!entry)return false;if(!eligible(entry)){announce(entry,entry.readPermission()?.disabledReason||'Renaming is unavailable in the current workspace.');return false;}
  const ticket={owner,session:null};opening.current=ticket;setOpened(ticket);setPhase(null);entry.onOpen();ticket.session=entry.captureModalSession();return true;
 },[owner,current]);
 const close=useCallback(()=>{const entry=current(owner);if(!entry||!opened||opening.current!==opened||!entry.isOpen||!entry.isCurrentModalSession(opened.session))return false;opening.current=null;setOpened(null);entry.onClose();return true;},[owner,opened,current]);
 const changeName=useCallback(event=>{
  const entry=current(owner);if(!entry||!opened||opening.current!==opened||!entry.isOpen||!entry.isCurrentModalSession(opened.session)||!eligible(entry))return false;inputIntent.current++;entry.writeName(event.target.value);setPhase(null);return true;
 },[owner,opened,current]);
 const save=useCallback(async()=>{
  if(admitting.current)return false;admitting.current=true;let entry,ticket,flight;
  try{
   entry=current(owner);ticket=opened;
   if(!entry||!ticket||opening.current!==ticket||ticket.owner!==owner||!entry.isOpen||!entry.isCurrentModalSession(ticket.session)||!eligible(entry)||entry.receipt!==receipt||!workspaceFieldReceiptCurrent(receipt))return false;
   if(flights.current.has(entry.key))return false;
   const blocked=recovery(entry);if(blocked){announce(entry,blocked);return false;}
   if(typeof entry.name!=='string'||!entry.name.trim()||entry.name.length>120){announce(entry,'Use a nonblank name no longer than 120 characters.');return false;}
   if(current(owner)!==entry||!eligible(entry)||!workspaceFieldReceiptCurrent(receipt)||opening.current!==ticket)return false;
   flight={key:entry.key,name:entry.name,owner,receipt,intent:inputIntent.current,ticket};flights.current.set(entry.key,flight);setPhase({owner,status:'pending',message:''});notify(value=>value+1);
  }finally{admitting.current=false;}
  try{
   await entry.rename(flight.name);
   const latest=current(owner);if(!latest)return true;
   const sameInput=inputIntent.current===flight.intent&&workspaceFieldReceiptCurrent(flight.receipt);
   if(opening.current===ticket&&latest.isCurrentModalSession(ticket.session))setPhase({owner,receipt:flight.receipt,status:sameInput?'saved':'saved-draft',message:sameInput?'Workspace name saved.':'Submitted name saved. Newer name text is retained and is not saved.'});
   if(sameInput&&opening.current===ticket&&latest.isCurrentModalSession(ticket.session)){opening.current=null;setOpened(null);latest.onClose();}
   // Existing list controller reports its own actor-owned read failure. An
   // auxiliary list read never holds Save pending or reverses accepted rename.
   try{latest.refreshList()?.catch?.(()=>{});}catch{}
   return true;
  }catch(error){
   const latest=current(owner);if(latest&&opening.current===ticket&&latest.isCurrentModalSession(ticket.session)){const unresolved=recovery(latest);setPhase({owner,status:unresolved?'recovery':'error',message:unresolved||`Rename did not finish: ${error?.message||String(error)}. The prepared name is retained.`});}return false;
  }finally{
   if(flights.current.get(flight.key)===flight)flights.current.delete(flight.key);
   // Resource-latch settlement can unblock the current same-key preparation;
   // it never transfers the old response/message or closes another owner.
   if(committed.current)notify(value=>value+1);
  }
 },[owner,receipt,opened,current]);
 const flight=key?flights.current.get(key):null,pending=!!flight;
 let recoveryReason=null;try{if(options.isCurrent()===true)recoveryReason=recovery({...options,key});}catch{}
 const invalidName=typeof name!=='string'||!name.trim()||name.length>120;
 const reason=permission?.enabled!==true?permission?.disabledReason||'Renaming is unavailable in the current workspace.':!workspaceFieldReceiptCurrent(receipt)?'Rename preparation is not ready for the current verified account.':invalidName?'Use a nonblank name no longer than 120 characters.':recoveryReason;
 const displayed=phase?.owner===owner?phase:null;
 const message=pending?`Saving submitted name “${flight.name}”. New text is retained as a draft. Closing does not cancel this request.`:displayed?.status==='saved'&&!workspaceFieldReceiptCurrent(displayed.receipt)?'The current name text is a local draft.':displayed?.message||'';
 return {name:typeof name==='string'?name:'',open,close,changeName,save,pending,disabled:pending||!!reason,readOnly:permission?.enabled!==true,reason,message,status:pending?'pending':displayed?.status||'idle',storageMessage:storage.state==='ready'?null:storage.message};
}
