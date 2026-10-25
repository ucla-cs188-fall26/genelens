import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createStagedTranscriptParts} from './staged-transcript-parts.js';
import {trackProjectionScheduler} from './staged-track-projection.js';

const empty=Object.freeze([]);
export function useStagedTranscriptParts({scope,sourceOwner:providedSourceOwner,sourceModels:providedSourceModels,models,displayed,min,max,isCurrent,includeGeneExonCounts=false,enabled=true,scheduler=trackProjectionScheduler,workQuantum=2048}){
 const owner=useMemo(()=>Object.freeze({}),[scope]),sourceOwner=providedSourceOwner??owner,sourceModels=providedSourceModels??models;
 const request=useMemo(()=>Object.freeze({}),[owner,sourceOwner,sourceModels,models,displayed,min,max,enabled,includeGeneExonCounts]);
 const committed=useRef(null),delivery=useRef(null),runtime=useRef(null),[revision,changed]=useState(0);
 useInsertionEffect(()=>{committed.current=request;return()=>{if(committed.current===request)committed.current=null;};},[request]);
 useInsertionEffect(()=>{
  const captured={request,isCurrent};delivery.current=captured;
  return()=>{if(delivery.current===captured)delivery.current=null;};
 },[request,isCurrent]);
 const input=useMemo(()=>({owner,sourceOwner,sourceModels,models,displayed,min,max,includeGeneExonCounts,isCurrent(){
  const captured=delivery.current;
  return enabled&&committed.current===request&&captured?.request===request&&(!captured.isCurrent||captured.isCurrent()===true)&&committed.current===request&&delivery.current===captured;
 }}),[request]);
 useLayoutEffect(()=>{
  if(!enabled)return;
  const captured={reader:null};
  captured.reader=createStagedTranscriptParts({scheduler,workQuantum,onChange(){if(runtime.current===captured&&committed.current!==null)changed(value=>value+1);}});
  runtime.current=captured;captured.reader.commit(input);changed(value=>value+1);
  return()=>{if(runtime.current===captured)runtime.current=null;captured.reader.dispose();};
 },[scheduler,workQuantum,enabled]);
 useLayoutEffect(()=>{runtime.current?.reader.commit(input);},[input]);
 const captured=runtime.current;
 return useMemo(()=>captured?captured.reader.read(input):{
  status:'pending',counts:null,sections:displayed.map(model=>({model,status:'pending',parts:empty})),sectionFor:model=>({model,status:'pending',parts:empty}),currentModel:()=>null,currentPart:()=>null,isCurrent:()=>false
 },[captured,input,revision]);
}
