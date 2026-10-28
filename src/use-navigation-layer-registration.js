import {useCallback,useInsertionEffect,useMemo,useRef,useState} from 'react';
import {createOwnedNavigationLayerReader} from '../shared/navigation-layer-producers.js';
/** Registers a producer's committed reader, never its biological payload. */
export function useNavigationLayerRegistration({owner,isCurrent}){
 const token=useMemo(()=>({}),[owner]),committed=useRef(null),publication=useRef(null),[epoch,changed]=useState(0);
 useInsertionEffect(()=>{committed.current=token;return()=>{if(committed.current===token)committed.current=null;};},[token]);
 const publish=useCallback(reader=>{if(committed.current!==token||!isCurrent()||typeof reader?.read!=='function'||reader.isCurrent?.()!==true)return;const entry={token,reader};publication.current=entry;changed(value=>value+1);return()=>{if(publication.current===entry){publication.current=null;if(committed.current===token)changed(value=>value+1);}};},[token,isCurrent]);
 const captured=publication.current;
 const reader=useMemo(()=>createOwnedNavigationLayerReader({planIdentity:captured?.reader.planIdentity??token,isCurrent:()=>committed.current===token&&isCurrent()&&publication.current===captured&&captured?.token===token&&captured.reader.isCurrent?.()===true,read:()=>captured.reader.read()}),[token,captured,epoch,isCurrent]);
 return {publish,reader};
}
