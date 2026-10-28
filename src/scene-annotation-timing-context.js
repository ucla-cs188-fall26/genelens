import React,{createContext,useCallback,useInsertionEffect,useMemo,useRef} from 'react';
import {createOwnedNavigationLayerReader} from '../shared/navigation-layer-producers.js';
export const SceneAnnotationTimingContext=createContext(null);
export function SceneAnnotationTimingProvider({owner,isCurrent,children}){
 const token=useMemo(()=>({}),[owner,isCurrent]),committed=useRef(null),publication=useRef(null);
 useInsertionEffect(()=>{committed.current=token;return()=>{if(committed.current===token)committed.current=null;};},[token]);
 const publish=useCallback(plan=>{if(committed.current!==token||!isCurrent())return;const entry={token,plan};publication.current=entry;return()=>{if(publication.current===entry)publication.current=null;};},[token,isCurrent]);
 const reader=useMemo(()=>createOwnedNavigationLayerReader({planIdentity:owner,isCurrent:()=>committed.current===token&&isCurrent()&&publication.current?.token===token&&publication.current.plan.isCurrent(),read:()=>({known:true,complete:publication.current.plan.ready===true,empty:false,layers:[{id:'locus-annotations',status:publication.current.plan.ready?'ready':'pending'}]})}),[token,isCurrent]);
 const value=useMemo(()=>({publish,reader}),[publish,reader]);return React.createElement(SceneAnnotationTimingContext.Provider,{value},children);
}
