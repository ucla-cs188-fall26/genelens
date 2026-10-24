import {useInsertionEffect,useMemo,useRef} from 'react';
import {advanceEvidenceDependencySourceReceipt,evidenceDependencyCanonicalKey} from '../shared/evidence-dependency-source-receipt.js';

// Per-source request routing receipts. The actor resource store and ordinary
// scientific analysis do not belong to this optional priority lifetime.
export function useEvidenceDependencySourceOwner({owner,work,assembly,catalog,historyIndex,workRef,isCurrent}){
 const committed=useRef(null),previous=committed.current;
 const receipt=advanceEvidenceDependencySourceReceipt(previous?.owner===owner?previous.receipt:null,work,{assembly,catalog,historyIndex});
 const token=useMemo(()=>Object.freeze({}),[owner,assembly,historyIndex,receipt?.dnaEpoch]);
 useInsertionEffect(()=>{const entry={owner,token,receipt,assembly,catalog,historyIndex,workRef,isCurrent};committed.current=entry;return()=>{if(committed.current===entry)committed.current=null;};});
 const children=useMemo(()=>new WeakMap(),[token]);
 const manifestKey=receipt?JSON.stringify([...receipt.epochs.keys()].sort()):null;
 return useMemo(()=>{
  const entryCurrent=()=>{try{const entry=committed.current;if(!entry||entry.token!==token||entry.owner!==owner||!entry.receipt||entry.isCurrent?.()!==true||committed.current!==entry||!entry.workRef||!Object.hasOwn(Object.getOwnPropertyDescriptor(entry.workRef,'current')||{},'value'))return null;return entry;}catch{return null;}};
  const read=(entry,base)=>advanceEvidenceDependencySourceReceipt(base,entry.workRef.current,{assembly:entry.assembly,catalog:entry.catalog,historyIndex:entry.historyIndex});
  return Object.freeze({isCurrent(){
   const entry=entryCurrent();if(!entry)return false;const next=read(entry,entry.receipt);return !!next&&next.dnaEpoch===entry.receipt.dnaEpoch&&committed.current===entry&&entry.token===token;
  },forSource(intent,key){
   const entry=entryCurrent();if(!entry||evidenceDependencyCanonicalKey(intent,entry.assembly,entry.receipt.workspaceId)!==key)return null;
   const next=read(entry,entry.receipt),epoch=entry.receipt.epochs.get(key);
   if(!next||next.dnaEpoch!==entry.receipt.dnaEpoch||!epoch||next.epochs.get(key)!==epoch||committed.current!==entry)return null;
   let child=children.get(epoch);if(!child){const captured=entry.receipt;child=Object.freeze({isCurrent(){const active=entryCurrent();if(!active)return false;const current=read(active,captured);return !!current&&current.dnaEpoch===captured.dnaEpoch&&current.epochs.get(key)===epoch&&committed.current===active&&active.token===token;}});children.set(epoch,child);}return child;
  }});
 },[token,manifestKey,catalog]);
}
