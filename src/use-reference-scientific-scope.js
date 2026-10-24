import {useInsertionEffect,useMemo,useRef} from 'react';
import {advanceOriginalRecordsSourceReceipt} from '../shared/original-records-source-receipt.js';

// Dependency access follows canonical scientific receipts independently from
// the longer-lived actor sequence store. No selected-record authority is needed.
export function useReferenceScientificScope({owner,work,historyIndex,readWork,isCurrent}){
 const committed=useRef(null),previous=committed.current;
 const receipt=advanceOriginalRecordsSourceReceipt(previous?.owner===owner?previous.receipt:null,work,historyIndex);
 const token=useMemo(()=>({}),[owner,historyIndex,receipt?.epoch]);
 useInsertionEffect(()=>{
  const entry={owner,token,receipt,historyIndex,readWork,isCurrent};committed.current=entry;
  return()=>{if(committed.current===entry)committed.current=null;};
 });
 return useMemo(()=>Object.freeze({isCurrent(){
  try{
   const entry=committed.current,owns=()=>!!entry&&committed.current===entry&&entry.token===token&&entry.owner===owner;
   if(!owns()||entry.isCurrent?.()!==true||!owns()||!entry.receipt)return false;
   const next=advanceOriginalRecordsSourceReceipt(entry.receipt,entry.readWork?.(),entry.historyIndex);
   return !!next&&next.epoch===entry.receipt.epoch&&owns()&&entry.isCurrent?.()===true&&owns();
  }catch{return false;}
 }}),[token]);
}
