// Pixel contacts never become scientific selections. The captured genomic
// anchor and camera-plane x coordinate define an absolute view, not an
// accumulation of deltas against possibly uncommitted React state.
export const PINCH_CONTROL_CLEANUP=Symbol('pinch-controls-cleanup');
// Coordinate plane of the atlas picking surface. Keep biological anchors
// independent of capsule curvature, gene-band depth, and padded hit geometry.
export const ATLAS_PINCH_DEPTH=.8+Math.fround(.05);
export function withPinchControlCleanup(control,callback){
  if(!control)return callback();
  const owned=Object.hasOwn(control,PINCH_CONTROL_CLEANUP),previous=control[PINCH_CONTROL_CLEANUP];
  control[PINCH_CONTROL_CLEANUP]=true;
  try{return callback();}finally{if(owned)control[PINCH_CONTROL_CLEANUP]=previous;else delete control[PINCH_CONTROL_CLEANUP];}
}
export function pinchContacts(points){
  if(points.length!==2||points.some(p=>!Number.isFinite(p.clientX)||!Number.isFinite(p.clientY)))return null;
  const [a,b]=points,distance=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  return distance>1?{distance,clientX:(a.clientX+b.clientX)/2,clientY:(a.clientY+b.clientY)/2}:null;
}
// Shared anchored scale math; wheel and contact adapters retain separate guards.
export function genomicZoomView(initial,numerator,denominator,localX){
 if(!initial||![initial.span,initial.anchor,numerator,denominator,localX].every(Number.isFinite)||initial.span<=0||numerator<=0||denominator<=0)return null;
 const span=Math.max(12,Math.min(4e9,initial.span*numerator/denominator));
 const center=initial.anchor-localX*(initial.strand==='-'?-1:1)*span/22;
 return Number.isFinite(span)&&Number.isFinite(center)?{span,center}:null;
}
export function genomicPinchView(initial,currentDistance,localX){
  if(!initial||![initial.distance,initial.span,initial.anchor,currentDistance,localX].every(Number.isFinite)||initial.distance<=1||currentDistance<=1||initial.span<=0)return null;
  return genomicZoomView(initial,initial.distance,currentDistance,localX);
}
export function chromosomePinchCoordinate(chromosome,groupY){
  if(!chromosome||![chromosome.size,chromosome.height,chromosome.axisCenter,groupY].every(Number.isFinite)||chromosome.size<=0||chromosome.height<=0)return null;
  return Math.max(0,Math.min(chromosome.size,(.5-(groupY-chromosome.axisCenter)/chromosome.height)*chromosome.size));
}
export function chromosomePinchRayCoordinate(chromosome,origin,direction){
  if(!chromosome||!Number.isFinite(chromosome.anchorDepth)||!Array.isArray(origin)||!Array.isArray(direction)||origin.length!==3||direction.length!==3||![...origin,...direction].every(Number.isFinite)||Math.abs(direction[2])<1e-12)return null;
  const distance=(chromosome.anchorDepth-origin[2])/direction[2];
  if(!Number.isFinite(distance)||distance<0)return null;
  return chromosomePinchCoordinate(chromosome,origin[1]+distance*direction[1]);
}
export function boundGenomicPinchView(view,{start=0,end=1e12}={}){
  if(!view||![view.span,view.center,start,end].every(Number.isFinite)||end<=start)return null;
  const span=Math.max(12,Math.min(4e9,view.span));
  const padding=Math.min(span,end-start)/2;return {span,center:Math.max(start+padding,Math.min(end-padding,view.center))};
}
