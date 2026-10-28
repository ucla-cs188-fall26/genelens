import {useInsertionEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {createGenomicSelectionGesture} from '../shared/genomic-selection-gesture.js';
const empty=Object.freeze({active:false}),none={subscribe:()=>()=>{},getSnapshot:()=>empty,getServerSnapshot:()=>empty};
export const useGenomicGesturePreview=session=>useSyncExternalStore((session??none).subscribe,(session??none).getSnapshot,(session??none).getServerSnapshot);
/** One App-owned local presentation session. Original producers retain every write/ACK guard. */
export function useGenomicSelectionGesture({owner,isCurrent,selectionIntent,selectedWriter,range,state,scope,readOnly,onRange,onIntervals,onUnavailable}){
 const committed=useRef(null),previous=useRef(null);
 const [session]=useState(()=>createGenomicSelectionGesture({readContext:()=>{
  const record=committed.current;if(!record)return null;const receiptCurrent=receipt=>receipt?.kind==='target'?record.selectionIntent.isTargetCurrent(receipt.value):receipt?.kind==='writer'?record.selectionIntent.isTargetWriteReceiptCurrent(receipt.value,record.selectedWriter):receipt?.kind==='ticket'?record.selectionIntent.isTargetSelectionTicketCurrent(receipt.value):false;
  const wrap=(result,kind)=>result?.receipt&&receiptCurrent({kind,value:result.receipt})?{receipt:{kind,value:result.receipt},completion:result.completion}:result?.completion?{completion:result.completion}:null;
  return {owner:record.owner,current:()=>committed.current===record&&record.isCurrent(),length:record.state.sequence.length,range:record.range,intervals:record.state.selection?.kind==='interval-set'?record.state.selection.intervals:null,
   captureReceipt:()=>({kind:'target',value:record.selectionIntent.captureTarget()}),receiptCurrent,
   pending:()=>record.selectionIntent.getSelectionSnapshot(record.scope).some(row=>row.phase==='pending'),uncertain:()=>record.selectionIntent.getSelectionSnapshot(record.scope).some(row=>row.phase==='unconfirmed'),unavailable:record.onUnavailable,
   commitRange:next=>wrap(record.onRange(next,!record.readOnly,{selectOnly:!record.readOnly,returnWriteReceipt:true}),'writer'),
   commitIntervals:intervals=>{if(record.readOnly){record.onUnavailable?.('Separate interval selection requires writable working DNA. A contiguous range remains available for local inspection.');return null;}return wrap(record.onIntervals(intervals),'ticket');}
  };
 }}));
 useInsertionEffect(()=>{const record={owner,isCurrent,selectionIntent,selectedWriter,range,state,scope,readOnly,onRange,onIntervals,onUnavailable};committed.current=record;return()=>{if(committed.current===record)committed.current=null;};});
 useLayoutEffect(()=>{if(previous.current&&previous.current!==owner)session.retire();previous.current=owner;},[owner,session]);
 useLayoutEffect(()=>()=>session.retire(),[session]);return session;
}
