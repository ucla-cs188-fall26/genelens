import {useInsertionEffect,useMemo,useRef} from 'react';
import {advanceViewportInkSourceReceipt} from '../shared/viewport-ink-source-receipt.js';
import {sameViewportInkRecord} from '../shared/viewport-ink-inspection.js';

export function useViewportInkScope({owner,work,historyIndex,annotations,readWork,isCurrent}){
 const committed=useRef(null),previous=committed.current;
 const receipt=advanceViewportInkSourceReceipt(previous?.owner===owner&&previous.historyIndex===historyIndex?previous.receipt:null,work,historyIndex);
 const token=useMemo(()=>({}),[owner,historyIndex,receipt?.epoch]);
 useInsertionEffect(()=>{
  const entry={owner,token,receipt,historyIndex,annotations,readWork,isCurrent};committed.current=entry;
  return()=>{if(committed.current===entry)committed.current=null;};
 });
 return useMemo(()=>Object.freeze({owner:token,isCurrent({records,record,index}={}){
  try{
   const entry=committed.current,same=()=>entry&&committed.current===entry&&entry.owner===owner&&entry.token===token;
   if(!same()||!entry.receipt||!Number.isSafeInteger(index)||index<0||!Array.isArray(records)||!sameViewportInkRecord(record,records[index])||!sameViewportInkRecord(record,entry.annotations?.[index])||entry.isCurrent?.()!==true||!same())return false;
   const live=entry.readWork?.(),next=advanceViewportInkSourceReceipt(entry.receipt,live,entry.historyIndex);
   return !!next&&next.epoch===entry.receipt.epoch&&(entry.historyIndex!==null||sameViewportInkRecord(record,live.state.freeformAnnotations[index]))&&same()&&entry.isCurrent?.()===true&&same()&&entry.readWork?.()===live&&same();
  }catch{return false;}
 }}),[token]);
}
