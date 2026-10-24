import {useInsertionEffect,useMemo,useRef} from 'react';
import {readSelectedEvidenceDependency,selectedEvidenceSourceCurrent} from '../shared/evidence-selected-source.js';

export function useSelectedEvidenceDependency({selected,selectionIntent,actorId,sessionToken,workspaceId,isCurrent}){
 const sourceCurrent=selectedEvidenceSourceCurrent(selected);
 const owner=useMemo(()=>Object.freeze({}),[selected,selectionIntent,actorId,sessionToken,workspaceId,isCurrent,sourceCurrent]);
 const committed=useRef(null);
 useInsertionEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
 // Capture once per literal selection incarnation. A later catalogue cannot
 // relabel an unchanged old selected record as a new canonical source.
 return useMemo(()=>{
  const selectionToken=selectionIntent?.capture?.();
  const dependency=readSelectedEvidenceDependency(selected,{actorId,sessionToken,workspaceId,selectionToken,selectionCurrent:token=>selectionIntent?.isCurrent(token)===true,isCurrent});
  return dependency?Object.freeze({...dependency,isCurrent:()=>committed.current===owner&&dependency.isCurrent()}):null;
 },[owner]);
}
