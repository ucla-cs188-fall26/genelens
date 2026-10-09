import {useCallback,useRef} from 'react';
import {bindAutomaticSceneGate} from '../shared/automatic-scene-gate.js';
/** Callback refs bind when the independent Html DOM portal actually mounts. */
export function useAutomaticDOMGate(gate){
  const cleanup=useRef(null);
  return useCallback(node=>{
    cleanup.current?.();cleanup.current=null;
    if(node){const dispose=bindAutomaticSceneGate(gate,{elements:[node]});cleanup.current=dispose;return()=>{dispose();if(cleanup.current===dispose)cleanup.current=null;};}
  },[gate]);
}
