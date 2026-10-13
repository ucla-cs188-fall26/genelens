/** A single committed coordinate scope and latest screen projection. */
export function createLensAnchorStore(){
 let active=null,value=null;const listeners=new Set();
 const notify=()=>{for(const listener of [...listeners])listener();};
 return {
  activate(scope){if(active===scope)return;active=scope;value=null;notify();},
  publish(scope,next){if(active!==scope)return false;if(Object.is(value,next))return true;value=next;notify();return true;},
  snapshot(scope){return scope===active?value:null;},
  subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},
 };
}
export function lensAnchorStyle(anchor,width,height,size){
 if(size&&Number.isFinite(size.width)&&Number.isFinite(size.height)){
  const availableWidth=Number.isFinite(width)&&width>0?width:1000,availableHeight=Number.isFinite(height)&&height>0?height:700;
  const lensWidth=Math.min(Math.max(0,size.width),Math.max(0,availableWidth-16)),lensHeight=Math.min(Math.max(0,size.height),Math.max(0,availableHeight-16));
  const maxLeft=Math.max(8,availableWidth-lensWidth-8),maxTop=Math.max(8,availableHeight-lensHeight-8);
  const minLeft=Math.min(60,maxLeft),minTop=Math.min(150,maxTop);
  return {left:Math.max(minLeft,Math.min(anchor?.visible?anchor.x-lensWidth/2:64,maxLeft)),top:Math.max(minTop,Math.min(anchor?.visible?anchor.y+48:180,maxTop))};
 }
 return {
 left:anchor?.visible?Math.max(60,Math.min(anchor.x-220,(width||1000)-480)):64,
 top:anchor?.visible?Math.max(150,Math.min(anchor.y+48,(height||700)-280)):180,
};}
/** A new scoped recipient must receive even an unchanged coordinate/hidden key. */
export function refreshLensProjectionRecipient(projected,publisher,next){
 if(publisher.current===next)return false;
 publisher.current=next;projected.current=null;return true;
}
