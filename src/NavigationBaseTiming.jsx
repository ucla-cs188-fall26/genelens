import {useLayoutEffect,useRef} from 'react';
import {useThree} from '@react-three/fiber';
import {observeNavigationBases} from './navigation-base-observer.js';
export default function NavigationBaseTiming({measurement,points,detailed,letters,pickTargets,bonds}){
 const scene=useThree(state=>state.scene),canvas=useThree(state=>state.gl.domElement),current=useRef(null);
 // This committed reader is retired before old callbacks can report a later model.
 useLayoutEffect(()=>{const value={points,detailed,letters,pickTargets,bonds};current.current=value;return()=>{if(current.current===value)current.current=null;};},[points,detailed,letters,pickTargets,bonds]);
 useLayoutEffect(()=>{if(!measurement)return;const observer=observeNavigationBases({scene,canvas,measurement,read:()=>{const value=current.current;return value&&{points:value.points,detailed:value.detailed,letters:value.letters.current,pickTargets:value.pickTargets.current,bonds:value.bonds.current};}});return()=>observer.dispose();},[scene,canvas,measurement]);
 return null;
}
