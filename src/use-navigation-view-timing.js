import {useEffect,useInsertionEffect,useMemo,useRef} from 'react';
import {createNavigationViewTiming} from '../shared/navigation-view-timing.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
export function useNavigationViewTiming({authority,intent,source}){
 const committed=useRef(null),owner=useMemo(()=>({}),[authority,intent?.token,source.genome,source.chrom,source.start,source.sequence,source.reference,source.sequenceRevision?.id,declaredSourceVersion(source)]);
 useInsertionEffect(()=>{
  const session=createNavigationViewTiming({source:source.genome==='custom'?'custom-working':'ucsc-reference',isCurrent:()=>committed.current?.owner===owner&&authority.isCurrent()&&intent.isCurrent()});
  const entry={owner,session};committed.current=entry;
  return()=>{if(committed.current===entry)committed.current=null;session.dispose();};
 },[owner]);
 useEffect(()=>committed.current?.owner===owner?committed.current.session.observeLongTasks():undefined,[owner]);
 return useMemo(()=>{
  const read=()=>committed.current?.owner===owner?committed.current.session:null;
  return Object.freeze({recordView:(...args)=>read()?.recordView(...args),capture:view=>read()?.capture(view)??null,snapshot:()=>read()?.snapshot()??Object.freeze({status:'unavailable'})});
 },[owner]);
}
