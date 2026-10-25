import {useCallback,useInsertionEffect,useLayoutEffect,useRef,useState} from 'react';

// Local export preparation only. Each snapshot supplies its original artifact
// producers and currentness checks; the browser owns the requested download.
export function useWorkspaceExportCenter(options){
 const {owner}=options,committed=useRef(null),opened=useRef(null),flight=useRef(null);
 const [ticket,setTicket]=useState(null),[phase,setPhase]=useState(null),[busy,setBusy]=useState(false);
 useInsertionEffect(()=>{const entry={...options};committed.current=entry;return()=>{if(committed.current===entry)committed.current=null;};});
 useInsertionEffect(()=>()=>{committed.current=null;opened.current=null;flight.current?.controller.abort();},[]);
 const read=useCallback(expected=>{
  try{const entry=committed.current,owns=()=>!!entry&&committed.current===entry&&entry.owner===expected;
   return owns()&&entry.isCurrent()===true&&owns()?entry:null;
  }catch{return null;}
 },[]);
 const ownsModal=useCallback(value=>{
  try{const entry=read(value?.owner);return !!entry&&opened.current===value&&entry.isCurrentModalSession(value.session)===true&&read(value.owner)===entry&&opened.current===value;}
  catch{return false;}
 },[read]);
 const current=useCallback(value=>{
  try{return ownsModal(value)&&value.snapshot.isCurrent()===true&&ownsModal(value);}catch{return false;}
 },[ownsModal]);
 useLayoutEffect(()=>{const active=flight.current;if(!active)return;let valid=false;try{valid=current(active.ticket)&&(!active.row.isCurrent||active.row.isCurrent()===true);}catch{}if(!valid)active.controller.abort();});
 const open=useCallback(()=>{
  const entry=read(owner);if(!entry)return false;
  try{
   const snapshot=entry.capture();
   if(!snapshot||!Array.isArray(snapshot.rows)||snapshot.isCurrent()!==true||read(owner)!==entry)return false;
   const next={owner,snapshot,session:null};opened.current=next;setTicket(next);setPhase(null);
   entry.onOpen();next.session=entry.captureModalSession();
   return current(next);
  }catch(error){if(read(owner)===entry)entry.onUnavailable?.(`Export preparation failed: ${error.message}`);return false;}
 },[owner,read,current]);
 const close=useCallback(()=>{
  if(!ownsModal(ticket))return false;const entry=read(owner);if(!entry||!ownsModal(ticket))return false;
  opened.current=null;flight.current?.controller.abort();setTicket(null);setPhase(null);entry.onClose();return true;
 },[owner,ticket,read,ownsModal]);
 const rowStatus=useCallback(row=>{
  if(!current(ticket)||!ticket.snapshot.rows.includes(row))return {enabled:false,reason:'Reopen Export for the current document snapshot.'};
  if(row.enabled===false)return {enabled:false,reason:row.reason||'This artifact is unavailable in the captured snapshot.'};
  try{if(row.isCurrent&&row.isCurrent()!==true)return {enabled:false,reason:'The original artifact source changed. Reopen Export for its current source.'};}catch{return {enabled:false,reason:'The original artifact source could not be verified.'};}
  return {enabled:true,reason:null};
 },[ticket,current]);
 const exportRow=useCallback(async row=>{
  if(flight.current||!current(ticket)||!ticket.snapshot.rows.includes(row)||row.enabled===false||typeof row.prepare!=='function')return false;
  const entry=read(owner),attempt={ticket,row,controller:new AbortController()};flight.current=attempt;setBusy(true);
  const owns=()=>{try{return flight.current===attempt&&!attempt.controller.signal.aborted&&current(ticket)&&(!row.isCurrent||row.isCurrent()===true)&&current(ticket);}catch{return false;}};
  let downloadRequested=false;
  try{
   if(!owns())return false;
   setPhase({ticket,id:row.id,status:'preparing',message:`Preparing ${row.label}…`});
   const artifact=await row.prepare({isCurrent:owns,signal:attempt.controller.signal});
   if(!owns())return false;
   const {name,text,type}=artifact||{};
   if(typeof name!=='string'||typeof text!=='string')throw Error('The export producer did not return a complete artifact.');
   if(!owns())return false;
   entry.download(name,text,type||'application/json');
   downloadRequested=true;
   if(owns())setPhase({ticket,id:row.id,status:'requested',message:`Download requested: ${name}. Check your browser's downloads for completion.`});
   return true;
  }catch(error){
   if(owns())setPhase({ticket,id:row.id,status:'failed',message:`Export generation failed: ${error.message}. Your selection is retained; you can try again.`});
   return false;
  }finally{if(flight.current===attempt){flight.current=null;if(committed.current){setBusy(false);if(ownsModal(ticket)&&!rowStatus(row).enabled)setPhase({ticket,id:row.id,status:downloadRequested?'requested':'stopped',message:downloadRequested?'The browser download was already requested. Reopen Export for the current document.':'Export stopped because the captured document or artifact source changed. Reopen Export to review its current scope.'});}}}
 },[owner,ticket,current,read,ownsModal,rowStatus]);
 const displayed=ticket?.owner===owner?ticket:null;
 return {open,close,exportRow,rowStatus,busy,snapshot:displayed?.snapshot??null,
  available:!!displayed&&current(displayed),phase:phase?.ticket===displayed?phase:null};
}
