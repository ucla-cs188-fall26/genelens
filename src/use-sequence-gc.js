import {useMemo} from 'react';

// Saved/viewed DNA, not the independently owned unsaved editor draft.
export function sequenceGC(sequence){
 return sequence.length?(((sequence.match(/[GC]/g)||[]).length/sequence.length)*100).toFixed(1):'0';
}
export function useSequenceGC(sequence){return useMemo(()=>sequenceGC(sequence),[sequence]);}
