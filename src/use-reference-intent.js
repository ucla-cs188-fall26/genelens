import {useMemo,useRef,useInsertionEffect} from 'react';
// Presentation/science lifetime is narrower than verified biological storage.
export function useReferenceIntent({authority,generation,historyIndex,genome,chrom,readCurrent}){
 const committed=useRef(null),owner=useMemo(()=>({token:{},current:()=>{const current=readCurrent();return authority.isCurrent()&&current.generation===generation&&current.historyIndex===historyIndex;}}),[authority,generation,historyIndex,genome,chrom]);
 useInsertionEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
 return useMemo(()=>({token:owner.token,isCurrent:()=>committed.current===owner&&owner.current()}),[owner]);
}
