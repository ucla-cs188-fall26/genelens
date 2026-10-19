/** Dismiss only a complete primary gesture that began and ended outside.
 * A dialog resizing between pointer-down and click must not invent dismissal. */
export function createModalBackdropIntent(onDismiss){
 let gesture=null;
 return {
  onPointerDownCapture(event){
   if(event.button!==0||event.isPrimary===false||gesture&&gesture.pointerId!==event.pointerId){gesture=null;return;}
   gesture={pointerId:event.pointerId,outside:event.target===event.currentTarget,released:false};
  },
  onPointerUpCapture(event){if(gesture?.pointerId===event.pointerId)gesture.released=gesture.outside&&event.target===event.currentTarget;},
  onPointerCancelCapture(){gesture=null;},
  onLostPointerCaptureCapture(){if(gesture&&!gesture.released)gesture=null;},
  onClick(event){const current=gesture;gesture=null;if(current?.outside&&current.released&&event.target===event.currentTarget&&event.detail>0)onDismiss();}
 };
}
