import {useInsertionEffect,useMemo,useRef} from 'react';
import {createOwnedNavigationLayerReader} from '../shared/navigation-layer-producers.js';
export function useNavigationLayerProducer({owner,planOwner=owner,isCurrent,read}){
 const committed=useRef(null),token=useMemo(()=>({}),[owner]);
 useInsertionEffect(()=>{const entry={token,isCurrent,read};committed.current=entry;return()=>{if(committed.current===entry)committed.current=null;};},[token,isCurrent,read]);
 return useMemo(()=>createOwnedNavigationLayerReader({planIdentity:planOwner,isCurrent:()=>committed.current?.token===token&&committed.current.isCurrent()===true,read:()=>committed.current?.read()}),[token,planOwner]);
}
