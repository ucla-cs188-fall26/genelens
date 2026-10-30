// Exact original body from ff5a0531dc88c3f92d5319d7ee839f345b44c2fa; shared/viewer-navigation.js blob c58cefc017846981ab83f56a30d6b9fb07407303.
import {Vector2,Vector3,Raycaster,Plane} from 'three';
import {sequenceDragPlaneNormal} from '../../src/scene-targets.js';
export function originalReadScenePan(camera,rectangle,from,to,{view,strand='+',level='sequence',target=[0,0,0],cameraOverride}={}){
 if(!camera||!rectangle||!view||![rectangle.left,rectangle.top,rectangle.width,rectangle.height,from?.x,from?.y,to?.x,to?.y,view.center,view.span].every(Number.isFinite)||rectangle.width<=0||rectangle.height<=0||view.span<=0)return null;
 let sampled=camera,origin=target;
 if(cameraOverride?.position?.length===3&&cameraOverride?.target?.length===3&&[...cameraOverride.position,...cameraOverride.target].every(Number.isFinite)){sampled=camera.clone();sampled.position.fromArray(cameraOverride.position);sampled.lookAt(new Vector3().fromArray(cameraOverride.target));sampled.updateMatrixWorld();origin=cameraOverride.target;}
 if(!Array.isArray(origin))origin=origin?.toArray?.();if(origin?.length!==3||!origin.every(Number.isFinite))return null;
 const normal=sequenceDragPlaneNormal(sampled.getWorldDirection(new Vector3()).toArray());if(!normal)return null;
 const plane=new Plane(new Vector3(...normal),0),ray=new Raycaster(),point=pointer=>{ray.setFromCamera(new Vector2((pointer.x-rectangle.left)/rectangle.width*2-1,-(pointer.y-rectangle.top)/rectangle.height*2+1),sampled);return ray.ray.intersectPlane(plane,new Vector3());},before=point(from),after=point(to);if(!before||!after)return null;
 const delta=before.sub(after),horizontal=delta.x,genomicDelta=level==='sequence'?horizontal*view.span/22*(strand==='-'?-1:1):0;if(level==='sequence')delta.x=0;
 const moved=delta.lengthSq()>1e-20,saved=moved?{position:sampled.position.clone().add(delta).toArray(),target:new Vector3().fromArray(origin).add(delta).toArray()}:view.camera;
 return {view:{...view,center:view.center+genomicDelta,...(moved?{camera:saved}:{})},genomicDelta,camera:moved?saved:{position:sampled.position.toArray(),target:[...origin]},delta:delta.toArray()};
}
