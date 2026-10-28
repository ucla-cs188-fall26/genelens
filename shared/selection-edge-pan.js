import {boundNavigationView} from './navigation-wheel.js';
/** Bounded CSS-pixel edge intent, not a pointer event or scientific target. */
export function selectionEdgeVector({rectangle,pointer,elapsed=16,axes='x'}){
 if(!rectangle||!pointer||![rectangle.left,rectangle.top,rectangle.width,rectangle.height,pointer.x,pointer.y,elapsed].every(Number.isFinite)||rectangle.width<=0||rectangle.height<=0||elapsed<=0)return null;
 const component=(value,low,length)=>{const edge=Math.min(36,length/4),ratio=value<low+edge?-Math.min(1,(low+edge-value)/edge):value>low+length-edge?Math.min(1,(value-low-length+edge)/edge):0;return ratio*Math.min(24,length*.035)*Math.min(32,elapsed)/16;};
 const x=axes==='y'?0:component(pointer.x,rectangle.left,rectangle.width),y=axes==='x'?0:component(pointer.y,rectangle.top,rectangle.height);return x||y?{x,y}:null;
}
/** A clamped or opposite-direction correction cannot become an autoscroll step. */
export function boundedSelectionPan(view,delta,bounds){if(!Number.isFinite(delta)||Math.abs(delta)<1e-10)return null;const next=boundNavigationView({center:view.center+delta,span:view.span},bounds);return next&&next.span===view.span&&next.center!==view.center&&Math.sign(next.center-view.center)===Math.sign(delta)?{...view,...next}:null;}
