import {useLayoutEffect,useRef} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import {observeNavigationFrame} from './navigation-frame-observer.js';

export default function NavigationFrameTiming({measurement}){
 const scene=useThree(state=>state.scene),observer=useRef(null);
 useLayoutEffect(()=>{
  if(!measurement)return;
  const captured=observeNavigationFrame({scene,measurement});observer.current=captured;
  return()=>{if(observer.current===captured)observer.current=null;captured.dispose();};
 },[scene,measurement]);
 // Negative priority observes before ordinary frame work without taking over
 // Fiber's renderer. The same scene's normal onAfterRender closes the interval.
 useFrame(()=>observer.current?.begin(),-100);
 return null;
}
