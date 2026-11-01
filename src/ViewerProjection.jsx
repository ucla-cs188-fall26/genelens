import {useLayoutEffect} from 'react';
import {useThree,flushSync} from '@react-three/fiber';
import {readGenomicProjection,readGenomicPointer,readScenePan} from '../shared/viewer-navigation.js';

/** Optional local registration; no registration means no new scheduling work. */
export default function ViewerProjection({register,owner,view,strand,level,state,chromosomes,controls}) {
  const {camera,gl}=useThree();
  useLayoutEffect(()=>{
    if(!register)return;
    let current=true;
    const options={view,strand,level,state,chromosomes};
    const read=()=>current?readGenomicProjection(camera,options):null;
    const readPointer=pointer=>current?readGenomicPointer(camera,gl.domElement.getBoundingClientRect?.(),pointer,options):null;
    const readPan=(pointer,intent,base)=>{if(!current)return null;const delta={x:intent.axis==='x'?intent.pixels:0,y:intent.axis==='y'?intent.pixels:0};return readScenePan(camera,gl.domElement.getBoundingClientRect?.(),pointer,{x:pointer.x-delta.x,y:pointer.y-delta.y},{...options,view:base,target:controls?.current?.target?.toArray?.()??view.camera?.target??[0,0,0],cameraOverride:base.camera!==view.camera?base.camera:undefined})?.view??null;};
    const commitScene=callback=>{if(!current)return;return flushSync(()=>{if(current)return callback();});};
    const retire=register(read,owner,readPointer,{center:view.center,span:view.span,level},readPan,commitScene,gl.domElement);
    return()=>{current=false;retire?.();};
  },[register,owner,camera,gl,view.center,view.span,strand,level,state,chromosomes,controls]);
  return null;
}
