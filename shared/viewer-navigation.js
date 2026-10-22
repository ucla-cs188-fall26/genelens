import {Vector2,Vector3,Raycaster,Plane} from 'three';
import {localXAtCoordinate,coordinateAtLocalX,sequenceDragPlaneNormal} from '../src/scene-targets.js';

/** Same coordinate geometry as sequence scene / ChromosomeOverview's 22-unit
 * horizontal rod. Genome atlas has no single genomic axis; do not invent one. */
function genomicAxis({view,strand,level,state,chromosomes=[]}){
 if(!Number.isFinite(view?.center)||!Number.isFinite(view?.span)||view.span<=0)return null;
 if(level==='sequence'){
  const direction=strand==='-'?-1:1;
  return {start:view.center-view.span/2,end:view.center+view.span/2,toX:coordinate=>localXAtCoordinate(coordinate,view)*direction,fromX:x=>coordinateAtLocalX(x*direction,view)};
 }
 if(level==='chromosome'){
  const project=state?.genome==='custom',size=project?state.sequence?.length:chromosomes.find(row=>row.name===state?.chrom)?.size,origin=project?state.start:0;
  if(!Number.isFinite(size)||size<=0||!Number.isFinite(origin))return null;
  return {start:origin,end:origin+size,toX:coordinate=>(coordinate-origin)/size*22-11,fromX:x=>origin+(x+11)/22*size};
 }
 return null;
}

/** Read committed camera matrices only; never force a frame or change its pose. */
export function readGenomicProjection(camera,options) {
  const axis=genomicAxis(options);if(!axis||!camera)return null;
  const samples=[axis.start,axis.end].map(coordinate=>{
    const world=new Vector3(axis.toX(coordinate),0,0);
    const depth=world.clone().applyMatrix4(camera.matrixWorldInverse).z;
    const projected=world.project(camera);
    return {coordinate,x:projected.x,y:projected.y,depth};
  });
  return samples.every(point=>[point.coordinate,point.x,point.y,point.depth].every(Number.isFinite)&&point.depth<0)?samples:null;
}

/** On-demand real camera ray/axis-plane intersection, not screen-x guessing. */
export function readGenomicPointer(camera,rectangle,pointer,options){
 const axis=genomicAxis(options);if(!axis||!readGenomicProjection(camera,options)||!pointer||!rectangle||![pointer.x,pointer.y,rectangle.left,rectangle.top,rectangle.width,rectangle.height].every(Number.isFinite)||rectangle.width<=0||rectangle.height<=0||pointer.x<rectangle.left||pointer.x>rectangle.left+rectangle.width||pointer.y<rectangle.top||pointer.y>rectangle.top+rectangle.height)return null;
 const normal=sequenceDragPlaneNormal(camera.getWorldDirection(new Vector3()).toArray());if(!normal)return null;
 const ray=new Raycaster();ray.setFromCamera(new Vector2((pointer.x-rectangle.left)/rectangle.width*2-1,-(pointer.y-rectangle.top)/rectangle.height*2+1),camera);
 const point=ray.ray.intersectPlane(new Plane(new Vector3(...normal),0),new Vector3());if(!point)return null;
 const coordinate=axis.fromX(point.x);return Number.isFinite(coordinate)&&coordinate>=axis.start&&coordinate<=axis.end?coordinate:null;
}

export function keyboardViewIntent({key,view,projection,anchor,bounds}) {
  if(!Number.isFinite(view?.center)||!Number.isFinite(view?.span)||view.span<=0)return {status:'unavailable'};
  let {center,span}=view;
  if(key==='ArrowLeft'||key==='ArrowRight'){
    const [a,b]=projection||[];
    if(!a||!b||![a.x,b.x,a.coordinate,b.coordinate].every(Number.isFinite)||Math.abs(b.x-a.x)<1e-8||a.coordinate===b.coordinate)return {status:'unavailable',reason:'Genomic axis is edge-on or unavailable; reset the view before horizontal navigation.'};
    center+=(key==='ArrowRight'?1:-1)*Math.sign((b.coordinate-a.coordinate)/(b.x-a.x))*span*.1;
  }else if(key==='ArrowUp'||key==='ArrowDown'){
    const factor=key==='ArrowUp'?1/1.15:1.15;
    const next=Math.max(12,Math.min(4e9,span*factor));
    const point=Number.isFinite(anchor)?anchor:center;
    center=point+(center-point)*next/span;
    span=next;
  }else return {status:'unavailable'};
  if(bounds&&Number.isFinite(bounds.start)&&Number.isFinite(bounds.end)&&bounds.end>=bounds.start){
    const padding=Math.min(span,bounds.end-bounds.start)/2;
    center=Math.max(bounds.start+padding,Math.min(bounds.end-padding,center));
  }
  return {status:center===view.center&&span===view.span?'noop':'ready',view:{...view,center,span}};
}
