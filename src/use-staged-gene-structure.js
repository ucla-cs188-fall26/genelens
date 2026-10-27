import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createStagedGeneStructure} from './staged-gene-structure.js';
import {trackProjectionScheduler} from './staged-track-projection.js';

const empty=Object.freeze([]);
export function useStagedGeneStructure({owner,state,data,chromosomeOverview,min,max,center,selected,enabled=true,scheduler=trackProjectionScheduler}){
  const token=useMemo(()=>Object.freeze({}),[owner,scheduler,enabled]),committed=useRef(null),runtime=useRef(null),[,changed]=useState(0);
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
  return runtime.current?.token===token?runtime.current.reader.read(input):{status:'pending',genes:empty,displayed:empty,isCurrent:()=>false};
}
