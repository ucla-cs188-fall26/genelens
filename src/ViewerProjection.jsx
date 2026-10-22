import {useLayoutEffect} from 'react';
import {useThree} from '@react-three/fiber';
import {readGenomicProjection} from '../shared/viewer-navigation.js';

/** Optional local registration; no registration means no new scheduling work. */
export default function ViewerProjection({register,owner,view,strand,level}) {
  const {camera}=useThree();
  useLayoutEffect(()=>{
    if(!register)return;
    let current=true;
    const read=()=>current?readGenomicProjection(camera,{view,strand,level}):null;
    const retire=register(read,owner);
    return()=>{current=false;retire?.();};
  },[register,owner,camera,view.center,view.span,strand,level]);
  return null;
}
