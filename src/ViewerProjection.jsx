import {useLayoutEffect} from 'react';
import {useThree} from '@react-three/fiber';
import {readGenomicProjection,readGenomicPointer} from '../shared/viewer-navigation.js';

/** Optional local registration; no registration means no new scheduling work. */
export default function ViewerProjection({register,owner,view,strand,level,state,chromosomes}) {
  const {camera,gl}=useThree();
  useLayoutEffect(()=>{
    if(!register)return;
    let current=true;
    const options={view,strand,level,state,chromosomes};
    const read=()=>current?readGenomicProjection(camera,options):null;
    const readPointer=pointer=>current?readGenomicPointer(camera,gl.domElement.getBoundingClientRect?.(),pointer,options):null;
    const retire=register(read,owner,readPointer,{center:view.center,span:view.span,level});
    return()=>{current=false;retire?.();};
  },[register,owner,camera,gl,view.center,view.span,strand,level,state,chromosomes]);
  return null;
}
