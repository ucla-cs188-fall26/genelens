import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {startTrackProjection,trackProjectionScheduler} from './staged-track-projection.js';
const emptyTracks=Object.freeze([]),emptyProjection=new Map();

export function useStagedTrackProjection({tracks=emptyTracks,min,max,owner,scheduler=trackProjectionScheduler}){
 const token=useMemo(()=>Object.freeze({}),[tracks,min,max,owner,scheduler]),committed=useRef(null),[publication,setPublication]=useState(null);
 useInsertionEffect(()=>{committed.current=token;return()=>{if(committed.current===token)committed.current=null;};},[token]);
 useLayoutEffect(()=>{
  const current=()=>committed.current===token;
  // Do not retain an unowned previous-source projection while its replacement
  // yields. Unchanged input tokens keep the completed publication without work.
  setPublication(previous=>previous?.token===token?previous:null);
  const lease=startTrackProjection({tracks,min,max,scheduler,isCurrent:current,
   onResult:projections=>{if(current())setPublication({token,status:'ready',projections});},
   onError:error=>{if(current())setPublication({token,status:'failed',reason:error?.message||'Viewport projection failed.'});}});
  return()=>lease.cancel();
 },[token]);
 const value=publication?.token===token?publication:null;
 return {status:value?.status||'pending',reason:value?.reason,projections:value?.projections||emptyProjection,
  isCurrent:()=>value?.status==='ready'&&committed.current===token};
}
