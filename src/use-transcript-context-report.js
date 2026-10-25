import {useCallback,useInsertionEffect,useMemo,useRef,useState} from 'react';

const pendingSchema='biolens-transcript-preparation/1';
function validCounts(value){
 return value?.external===true&&['models','displayedModels','parts','geometryParts'].every(key=>Number.isSafeInteger(value[key])&&value[key]>=0)&&value.displayedModels<=value.models&&value.geometryParts<=value.parts&&value.geometryParts<=value.displayedModels*128;
}
function validPending(value){
 return value?.external===true&&value.schema===pendingSchema&&['pending','unavailable'].includes(value.state)&&['models','displayedModels'].every(key=>Number.isSafeInteger(value[key])&&value[key]>=0)&&value.displayedModels<=value.models&&value.parts===null&&value.geometryParts===null;
}

export function useTranscriptContextReport(dependencies){
 const owner=useMemo(()=>({}),dependencies),committed=useRef(null),publisher=useRef(null),[record,setRecord]=useState(null);
 // Ref-only commit authority is installed before descendant layout effects.
 // No state, DOM, or publication occurs in this insertion-phase guard.
 useInsertionEffect(()=>{committed.current=owner;publisher.current=null;return()=>{if(committed.current===owner){committed.current=null;publisher.current=null;}};},[owner]);
 const claim=useCallback(token=>{if(committed.current===owner)publisher.current=token;},[owner]);
 const publish=useCallback((token,value,preparation)=>{
  if(committed.current!==owner||publisher.current!==token)return;
  const pending=value?.schema===pendingSchema;
  if(value!==null&&!(pending?validPending(value):validCounts(value)))return;
  if(preparation!==undefined){
   if(!preparation||!['currentModel','currentPart','isCurrent'].every(key=>typeof preparation[key]==='function'))return;
   if(value!==null&&!pending){try{if(preparation.isCurrent()!==true)return;}catch{return;}}
  }
  if(committed.current!==owner||publisher.current!==token)return;
  setRecord(previous=>{
   if(committed.current!==owner||publisher.current!==token)return previous;
   if(value===null)return previous?.owner===owner?null:previous;
   const next={owner,models:value.models,displayedModels:value.displayedModels,parts:value.parts,geometryParts:value.geometryParts,...(pending?{schema:pendingSchema,state:value.state}:{}),...(preparation===undefined?{}:{preparation})};
   return previous?.owner===owner&&['schema','state','models','displayedModels','parts','geometryParts','preparation'].every(key=>previous[key]===next[key])?previous:next;
  });
 },[owner]);
 const release=useCallback(token=>{if(committed.current!==owner||publisher.current!==token)return;publisher.current=null;setRecord(previous=>previous?.owner===owner?null:previous);},[owner]);
 const channel=useMemo(()=>({claim,publish,release}),[claim,publish,release]);
 return {channel,report:record?.owner===owner?record:null};
}
