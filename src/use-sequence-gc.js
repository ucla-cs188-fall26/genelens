import {useMemo,useRef,useLayoutEffect} from 'react';

// Saved/viewed DNA, not the independently owned unsaved editor draft.
function gcCount(sequence){
 let count=0;
 for(let index=0;index<sequence.length;index++){const code=sequence.charCodeAt(index);if(code===71||code===67)count++;}
 return count;
}
const formatted=(count,length)=>length?((count/length)*100).toFixed(1):'0';
export function sequenceGC(sequence){return formatted(gcCount(sequence),sequence.length);}
const scopeKeys=['owner','genome','chrom','start','sourceVersion','reference','historyIndex','domain'];
function deriveCount(previous,sequence,context){
 const revision=context?.revision,edit=revision?.edit;
 if(previous&&context?.owner&&context.historyIndex===null&&context.domain==='project'&&scopeKeys.every(key=>Object.is(previous.context?.[key],context[key]))&&typeof previous.revisionId==='string'&&previous.revisionId&&revision?.parentId===previous.revisionId&&typeof revision.id==='string'&&revision.id!==previous.revisionId&&edit&&Number.isSafeInteger(edit.start)&&Number.isSafeInteger(edit.end)&&edit.start>=0&&edit.end>=edit.start&&edit.end<=previous.sequence.length&&typeof edit.sequence==='string'&&typeof edit.removed==='string'&&edit.removed===previous.sequence.slice(edit.start,edit.end)&&previous.sequence.slice(0,edit.start)+edit.sequence+previous.sequence.slice(edit.end)===sequence)
  return previous.count-gcCount(edit.removed)+gcCount(edit.sequence);
 return gcCount(sequence);
}
export function useSequenceGC(sequence,context=null){
 const committed=useRef(null);
 // Equal primitive DNA has the same exact count regardless of source metadata.
 const count=useMemo(()=>deriveCount(committed.current,sequence,context),[sequence]);
 useLayoutEffect(()=>{committed.current={sequence,count,revisionId:context?.revision?.id,context:context?Object.fromEntries(scopeKeys.map(key=>[key,context[key]])):null};},[sequence,count,context?.revision?.id,...scopeKeys.map(key=>context?.[key])]);
 useLayoutEffect(()=>()=>{committed.current=null;},[]);
 return useMemo(()=>formatted(count,sequence.length),[count,sequence.length]);
}
