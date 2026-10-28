import React,{createContext,useCallback,useContext,useInsertionEffect,useMemo,useRef,useState} from 'react';
export const EvidencePinContext=createContext(null);
const EMPTY_PINS=Object.freeze([]);
/** Presentation IDs only. Source authority never comes from retained pin state. */
export function EvidencePinProvider({scope,sourceOwner,isCurrent,children}){
 const [byScope,setByScope]=useState(()=>new Map()),owner=useMemo(()=>({}),[scope,sourceOwner,isCurrent]),current=useRef(null);
 useInsertionEffect(()=>{current.current=owner;return()=>{if(current.current===owner)current.current=null;};},[owner]);
 const update=useCallback(change=>{if(current.current!==owner||isCurrent&&isCurrent()!==true)return false;setByScope(previous=>{if(current.current!==owner||isCurrent&&isCurrent()!==true)return previous;const before=previous.get(scope)||EMPTY_PINS,next=typeof change==='function'?change(before):change;if(next===before)return previous;return new Map(previous).set(scope,[...new Set(next.filter(id=>typeof id==='string'&&id))]);});return true;},[scope,owner,isCurrent]);
 const pinned=byScope.get(scope)||EMPTY_PINS,value=useMemo(()=>({pinned,setPinned:update}),[pinned,update]);
 return React.createElement(EvidencePinContext.Provider,{value},children);
}
export function useEvidencePins(){
 const shared=useContext(EvidencePinContext),[local,setLocal]=useState([]);
 return shared||{pinned:local,setPinned:setLocal};
}
