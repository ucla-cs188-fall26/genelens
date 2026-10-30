import {useInsertionEffect,useMemo,useRef} from 'react';
import {advanceOriginalRecordsSourceReceipt} from '../shared/original-records-source-receipt.js';
/** Current-owned read-only inspection; recorded provenance is not eligibility. */
export function useOriginalRecordsScope({owner,work,historyIndex,selected,selectionIntent,readWork,readHistory,readSelected,isCurrent}){
 const committed=useRef(null),lifetime=useRef(null),previous=committed.current;
 const continuing=previous?.outerOwner===owner&&previous.historyIndex===historyIndex;
 const receipt=advanceOriginalRecordsSourceReceipt(continuing?previous.receipt:null,work,historyIndex);
 const records=selected?.details?.aggregation?.originalFeatures,selection=selectionIntent.capture();
 const retain=continuing&&previous.selected===selected&&previous.records===records&&previous.receipt?.epoch===receipt?.epoch&&selectionIntent.isCurrent(previous.selection);
 const incarnation=useMemo(()=>retain?previous.incarnation:{},[retain?previous.incarnation:null,owner,selected,records,receipt?.epoch,selection.generation]);
 useInsertionEffect(()=>{const entry={outerOwner:owner,incarnation,selected,records,selection,selectionIntent,receipt,historyIndex,readWork,readHistory,readSelected,isCurrent};committed.current=entry;lifetime.current=incarnation;return()=>{if(committed.current===entry){committed.current=null;lifetime.current=null;}};});
 return useMemo(()=>({owner:incarnation,isCurrent(selection,originals){
  try{
   const entry=committed.current;
   const own=()=>entry&&lifetime.current===incarnation&&committed.current===entry&&entry.incarnation===incarnation&&entry.outerOwner!==null&&['object','function'].includes(typeof entry.outerOwner)&&entry.selected===selection&&entry.records===originals&&Array.isArray(originals)&&entry.selectionIntent.isCurrent(entry.selection);
   if(!own()||entry.isCurrent?.()!==true||!own()||entry.readHistory?.()!==entry.historyIndex||!own()||entry.readSelected?.()!==selection||!own())return false;
   const live=entry.readWork?.(),next=advanceOriginalRecordsSourceReceipt(entry.receipt,live,entry.historyIndex);
   return !!entry.receipt&&!!next&&next.epoch===entry.receipt.epoch&&own()&&entry.isCurrent?.()===true&&own();
  }catch{return false;}
 },isSelectionCurrent(selection){
  try{
   const entry=committed.current;
   const own=()=>entry&&lifetime.current===incarnation&&committed.current===entry&&entry.incarnation===incarnation&&entry.outerOwner!==null&&['object','function'].includes(typeof entry.outerOwner)&&entry.selected===selection&&selection!==null&&typeof selection==='object'&&entry.selectionIntent.isCurrent(entry.selection);
   if(!own()||entry.isCurrent?.()!==true||!own()||entry.readHistory?.()!==entry.historyIndex||!own()||entry.readSelected?.()!==selection||!own())return false;
   const live=entry.readWork?.(),next=advanceOriginalRecordsSourceReceipt(entry.receipt,live,entry.historyIndex);
   return !!entry.receipt&&!!next&&next.epoch===entry.receipt.epoch&&own()&&entry.isCurrent?.()===true&&own();
  }catch{return false;}
 }}),[incarnation]);
}
