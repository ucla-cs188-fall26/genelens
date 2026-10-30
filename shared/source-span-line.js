// Numeric drawing mechanism only: no source identity, admission or registration.
// The caller supplies an already admitted immutable source segment and existing
// line geometry. This is the original clipped GeneStructure point expression.
export function writeSourceSpanLine(geometry,segment,view){
 if(!view?.active||!Number.isFinite(view.min)||!Number.isFinite(view.max)||!Number.isFinite(view.span)||view.span<=0||!(segment.end>view.min&&segment.start<view.max))return false;
 const start=(Math.max(view.min,segment.start)-view.center)/view.span*22,end=(Math.min(view.max,segment.end)-view.center)/view.span*22;
 geometry.attributes.instanceStart.setXYZ(0,start,0,0);geometry.attributes.instanceEnd.setXYZ(0,end,0,0);geometry.attributes.instanceStart.needsUpdate=true;geometry.attributes.instanceEnd.needsUpdate=true;geometry.computeBoundingBox();geometry.computeBoundingSphere();return true;
}
