import {Vector3} from 'three';
import {localXAtCoordinate} from '../src/scene-targets.js';

/** Read committed camera matrices only; never force a frame or change its pose. */
export function readGenomicProjection(camera,{view,strand,level}) {
  if(level!=='sequence'||!camera||!Number.isFinite(view?.center)||!Number.isFinite(view?.span)||view.span<=0)return null;
  const direction=strand==='-'?-1:1;
  const samples=[view.center-view.span/2,view.center+view.span/2].map(coordinate=>{
    const world=new Vector3(localXAtCoordinate(coordinate,view)*direction,0,0);
    const depth=world.clone().applyMatrix4(camera.matrixWorldInverse).z;
    const projected=world.project(camera);
    return {coordinate,x:projected.x,y:projected.y,depth};
  });
  return samples.every(point=>[point.coordinate,point.x,point.y,point.depth].every(Number.isFinite)&&point.depth<0)?samples:null;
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
