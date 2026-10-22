import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';

// Auxiliary published SIMULATED inventory, never scientific execution status.
export function useResearchArtifactCatalog({actorId,workspaceId,panelScope,kind,readOnly,request}){
 const token=useMemo(()=>({}),[actorId,workspaceId,panelScope,kind,readOnly]);
 const owner=useRef(null),attempt=useRef(null);
 const [stored,setStored]=useState(null);
 useLayoutEffect(()=>{owner.current=token;return()=>{if(owner.current===token){owner.current=null;const retired=attempt.current;attempt.current=null;retired?.controller.abort();}};},[token]);
 async function refresh(){
  if(owner.current!==token)return null;
  const retired=attempt.current;attempt.current=null;retired?.controller.abort();
  const active={token,controller:new AbortController()};attempt.current=active;
  const current=()=>owner.current===token&&attempt.current===active;
  setStored({token,attempt:active,status:'pending',files:[],error:null});
  try{
   const files=await request('/research/artifacts',undefined,{signal:active.controller.signal});
   if(!Array.isArray(files)||files.some(file=>!file||typeof file!=='object'||typeof file.name!=='string'||typeof file.url!=='string'))throw Error('Published artifact catalog returned an invalid file inventory.');
   if(current())setStored({token,attempt:active,status:'ready',files,error:null});
   return current()?files:null;
  }catch(error){
   if(current())setStored({token,attempt:active,status:'failed',files:[],error:error?.message||'Published artifact catalog could not be read.'});
   return null; // A catalog read cannot fail an already recorded scientific run.
  }
 }
 useEffect(()=>{void refresh();},[token]);
 const state=stored?.token===token?stored:{status:'pending',files:[],error:null};
 const retry=()=>{
  if(state.status!=='failed'||owner.current!==token||attempt.current!==state.attempt)return;
  // Consume synchronously, including two clicks before React commits pending.
  const retired=attempt.current;attempt.current=null;retired?.controller.abort();void refresh();
 };
 return {...state,refresh,retry};
}
