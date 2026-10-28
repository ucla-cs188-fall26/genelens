import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {prepareOwnedWorkingGeneStyleBinding} from './owned-working-gene-style-binding.js';
/** A presentation-only consumer of two original, independently leased sources. */
export function useOwnedWorkingGeneStyles({catalogue,overviewSource,enabled}){
 const overview=overviewSource?.overview,scope=overviewSource?.scope,sourceCurrent=overviewSource?.isCurrent;
 const owner=useMemo(()=>({}),[catalogue,overview,scope,sourceCurrent,enabled]),committed=useRef(null),[result,setResult]=useState(null);
 useInsertionEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
 useLayoutEffect(()=>{if(!enabled||!catalogue||!overview||!scope)return;const controller=new AbortController();let held;const current=()=>committed.current===owner&&!controller.signal.aborted&&catalogue.isCurrent()&&sourceCurrent?.()===true;prepareOwnedWorkingGeneStyleBinding({catalogue,overview,scope,isCurrent:current,signal:controller.signal}).then(binding=>{if(!current()){binding.release();return;}held=binding;setResult({owner,binding});},error=>{if(committed.current===owner&&!controller.signal.aborted)setResult({owner,error});});return()=>{controller.abort();held?.release();};},[owner]);
 const actual=result?.owner===owner?result:null,binding=actual?.binding?.isCurrent()?actual.binding:null;
 return {status:!enabled||actual?.error?'unavailable':binding?'ready':'pending',binding};
}
