import {useRef,useLayoutEffect} from 'react';
import {captureToolMutationPermission} from '../shared/tool-mutation-permission.js';
export function useToolMutationPermission(owner,allowed){
 const current=useRef({owner,allowed});
 useLayoutEffect(()=>{current.current={owner,allowed};},[owner,allowed]);
 return ()=>captureToolMutationPermission(current,owner);
}
