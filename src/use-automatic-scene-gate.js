import {useLayoutEffect} from 'react';
import {useThree} from '@react-three/fiber';
import {bindAutomaticSceneGate} from '../shared/automatic-scene-gate.js';
export function useAutomaticSceneGate(gate,objectRef,firstRef,secondRef,onInvalidated){
  const invalidate=useThree(state=>state.invalidate);
  useLayoutEffect(()=>bindAutomaticSceneGate(gate,{object:objectRef?.current,elements:[firstRef?.current,secondRef?.current],invalidate,onInvalidated}),[gate,objectRef,firstRef,secondRef,invalidate,onInvalidated]);
}
