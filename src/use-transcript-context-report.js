import {useCallback,useInsertionEffect,useMemo,useRef,useState} from 'react';

export function useTranscriptContextReport(dependencies){
 const owner=useMemo(()=>({}),dependencies),committed=useRef(null),publisher=useRef(null),[record,setRecord]=useState(null);
 // Ref-only commit authority is installed before descendant layout effects.
 // No state, DOM, or publication occurs in this insertion-phase guard.
 useInsertionEffect(()=>{committed.current=owner;publisher.current=null;return()=>{if(committed.current===owner){committed.current=null;publisher.current=null;}};},[owner]);
 const claim=useCallback(token=>{if(committed.current===owner)publisher.current=token;},[owner]);
 const publish=useCallback((token,value)=>{
  if(committed.current!==owner||publisher.current!==token)return;
  if(value!==null&&(!value||value.external!==true||!['models','displayedModels','parts','geometryParts'].every(key=>Number.isSafeInteger(value[key])&&value[key]>=0)||value.displayedModels>value.models||value.geometryParts>value.parts||value.geometryParts>value.displayedModels*128))return;
  setRecord(previous=>{if(value===null)return previous?.owner===owner?null:previous;const next={owner,models:value.models,displayedModels:value.displayedModels,parts:value.parts,geometryParts:value.geometryParts};return previous?.owner===owner&&['models','displayedModels','parts','geometryParts'].every(key=>previous[key]===next[key])?previous:next;});
 },[owner]);
 const release=useCallback(token=>{if(committed.current!==owner||publisher.current!==token)return;publisher.current=null;setRecord(previous=>previous?.owner===owner?null:previous);},[owner]);
 const channel=useMemo(()=>({claim,publish,release}),[claim,publish,release]);
 return {channel,report:record?.owner===owner?record:null};
}
