import {useInsertionEffect,useRef} from 'react';
export function useSavedRegionScope({work,documentState,historyIndex,isCurrent,original}){
 const committed=useRef(null),owner={};
 const ownOwner=()=>committed.current?.owner===owner&&isCurrent()===true&&committed.current?.owner===owner;
 const displayCurrent=(index,region)=>isCurrent()===true&&Number.isSafeInteger(index)&&index>=0&&documentState?.annotationLibrary?.[index]===region;
 const own=(index,region)=>{
  const entry=committed.current;
  const passive=()=>entry?.owner===owner&&committed.current===entry&&Number.isSafeInteger(index)&&index>=0&&documentState?.annotationLibrary?.[index]===region;
  return passive()&&isCurrent()===true&&passive();
 };
 useInsertionEffect(()=>{const entry={owner};committed.current=entry;return()=>{if(committed.current===entry)committed.current=null;};});
 return {owner,isCurrent:own,isOwnerCurrent:ownOwner,readOriginal(){
  if(isCurrent()!==true)return {status:'unavailable'};
  const value=original?.inspect?.()??{status:'unavailable'};
  return isCurrent()===true?{...value,canRecover:value.status==='retained'&&historyIndex===null}:{status:'unavailable'};
 },readAvailability(index,region){
  if(!displayCurrent(index,region))return {canFrame:false,canCopy:false,canRecover:false,reason:'The saved region changed. Inspect it again.'};
  const retained=original?.inspect?.()??{status:'unavailable',reason:'A verified account is required to create a copy.'},live=historyIndex===null,canonical=work.state.annotationLibrary?.[index]===region;
  const canFrame=live&&region.genome===work.state.genome&&region.chrom===work.state.chrom&&region.start===work.state.start&&region.sequence===work.state.sequence;
  if(!displayCurrent(index,region))return {canFrame:false,canCopy:false,canRecover:false,reason:'The saved region changed. Inspect it again.'};
  return {canFrame,canCopy:live&&canonical&&retained.status==='empty',canRecover:false,
   reason:!live?'Return to live to frame or copy a retained region.':retained.status==='retained'?'An original copy request is retained. Recover that original request; creating another copy is unavailable.':retained.status==='unavailable'?retained.reason:!canFrame?'This retained DNA differs from the working DNA. Create a separate editable copy to open it.':''};
 }};
}
