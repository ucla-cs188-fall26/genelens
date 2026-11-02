import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createStagedGeneStructure} from './staged-gene-structure.js';
import {trackProjectionScheduler} from './staged-track-projection.js';

const empty=Object.freeze([]);
export function useStagedGeneStructure({owner,contextKey,state,data,chromosomeOverview,min,max,center,selected,enabled=true,scheduler=trackProjectionScheduler}){
  const token=useMemo(()=>Object.freeze({}),[owner,scheduler,enabled]),committed=useRef(null),runtime=useRef(null),known=useRef(null),[,changed]=useState(0);
  const input=useMemo(()=>({owner:token,state,data,chromosomeOverview,view:{min,max,center,selected},isCurrent:()=>committed.current===token}),[token,state,data,chromosomeOverview,min,max,center,selected]);
  useInsertionEffect(()=>{
    committed.current=token;
    return()=>{if(committed.current===token)committed.current=null;};
  },[token]);
  useLayoutEffect(()=>{
    if(!enabled)return;
    const captured={token,reader:null};
    captured.reader=createStagedGeneStructure({scheduler,onChange(){if(runtime.current===captured&&committed.current===token)changed(value=>value+1);}});
    runtime.current=captured;captured.reader.commit(input);changed(value=>value+1);
    return()=>{if(runtime.current===captured)runtime.current=null;captured.reader.dispose();};
  },[token]);
  useLayoutEffect(()=>{if(runtime.current?.token===token)runtime.current.reader.commit(input);},[input]);
  const result=runtime.current?.token===token?runtime.current.reader.read(input):{status:'pending',genes:empty,displayed:empty,isCurrent:()=>false};
  // A gene source still fetching has answered nothing: its empty rows must not
  // read as "no genes here" and clear the context drawn for this chromosome.
  const unsettled=(data?.tracks||[]).some(track=>track.kind==='genes'&&['waiting','retrying'].includes(track.status));
  const superseded=unsettled&&known.current?.contextKey===contextKey&&result.genes.length<known.current.genes.length;
  useLayoutEffect(()=>{
    if(superseded)return;
    if(result.genes.length)known.current={contextKey,genes:result.genes,displayed:result.displayed};
    else if(!unsettled&&result.status==='ready'||known.current?.contextKey!==contextKey)known.current=null;
  },[contextKey,superseded,unsettled,result.status,result.genes,result.displayed]);
  // Streamed reference navigation replaces the owner on every window. Keep the
  // last context on screen, noncurrent, instead of blanking until staging ends.
  const context=known.current;
  return contextKey!==undefined&&context?.contextKey===contextKey&&(superseded||result.status==='pending'&&!result.genes.length)?{status:'pending',genes:context.genes,displayed:context.displayed,isCurrent:()=>false}:result;
}
