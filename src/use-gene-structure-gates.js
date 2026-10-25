import {useInsertionEffect,useLayoutEffect,useMemo,useRef} from 'react';
import {transcriptSourceIdentity} from '../shared/transcript-display.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';

const unavailable=Object.freeze({isCurrent:()=>false,subscribe:()=>()=>{}});
function notify(entry){
 for(const subscription of [...entry.listeners])if(entry.listeners.has(subscription)){
  try{Promise.resolve(subscription.listener()).catch(()=>{});}catch{}
 }
}

// Ephemeral membership only. Leaves retain and independently check each
// original scientific gate; this hook never qualifies new biological input.
// Published model graphs follow the existing immutable React input contract:
// source updates replace models/arrays. Label identity is not a validator for
// arbitrary in-place exon/CDS mutation, and no full model JSON is retained here.
export function useGeneStructureGates({owner,models,canInspect,membership}){
 const committed=useRef(null),delivery=useRef(null);
 const entry=useMemo(()=>{
  const scope={active:false,listeners:new Set(),gates:new Map()};
  if(membership!==undefined){
   // Source/model membership was built in owned scheduled work. The local
   // committed component gate remains separate; no render-time catalogue scan
   // or predicate result is cached by this branch.
   scope.prepared=membership;
   scope.localGate=Object.freeze({
    isCurrent(){
     const captured=delivery.current;
     return scope.active&&committed.current===scope&&captured?.scope===scope&&(!captured.canInspect||captured.canInspect()===true)&&scope.active&&committed.current===scope&&delivery.current===captured;
    },
    subscribe(listener){const subscription={listener};if(scope.active)scope.listeners.add(subscription);return()=>scope.listeners.delete(subscription);}
   });
   return scope;
  }
  for(const model of models){
   if(scope.gates.has(model))continue;
   const identity=transcriptSourceIdentity(model),scientific=model[AUTOMATIC_PRESENTATION_GATE];
   const member=()=>scope.active&&committed.current===scope&&scope.gates.get(model)===gate&&
    transcriptSourceIdentity(model)===identity&&model[AUTOMATIC_PRESENTATION_GATE]===scientific;
   const gate=Object.freeze({
    isCurrent(){
     try{
      const captured=delivery.current;
      return member()&&captured?.scope===scope&&(!captured.canInspect||captured.canInspect()===true)&&
       member()&&delivery.current===captured;
     }catch{return false;}
    },
    subscribe(listener){const subscription={listener};if(scope.active)scope.listeners.add(subscription);return()=>scope.listeners.delete(subscription);}
   });
   scope.gates.set(model,gate);
  }
  return scope;
 },[owner,models,membership]);
 useInsertionEffect(()=>{
  entry.active=true;committed.current=entry;
  return()=>{entry.active=false;if(committed.current===entry)committed.current=null;};
 },[entry]);
 useInsertionEffect(()=>{
  const captured={scope:entry,canInspect};delivery.current=captured;
  return()=>{if(delivery.current===captured)delivery.current=null;};
 },[entry,canInspect]);
 useLayoutEffect(()=>{notify(entry);},[entry,canInspect]);
 useLayoutEffect(()=>()=>{
  notify(entry);
  entry.listeners.clear();
 },[entry]);
 return useMemo(()=>entry.localGate?model=>entry.prepared?.gateFor(model,entry.localGate)||unavailable:model=>entry.gates.get(model)||unavailable,[entry]);
}
