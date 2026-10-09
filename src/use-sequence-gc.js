import {useMemo} from 'react';

// Saved/viewed DNA, not the independently owned unsaved editor draft.
export function sequenceGC(sequence){
 let count=0;
 for(let index=0;index<sequence.length;index++){const code=sequence.charCodeAt(index);if(code===71||code===67)count++;}
 return sequence.length?((count/sequence.length)*100).toFixed(1):'0';
}
export function useSequenceGC(sequence){return useMemo(()=>sequenceGC(sequence),[sequence]);}
