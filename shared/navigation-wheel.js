import {genomicZoomView,boundGenomicPinchView} from './genomic-pinch.js';
import {localXAtCoordinate} from '../src/scene-targets.js';
export const NAVIGATION_PROFILES=Object.freeze([['mouse','Mouse wheel'],['trackpad','Trackpad'],['legacy','Legacy wheel zoom']].map(Object.freeze));
export const NAVIGATION_DIRECTIONS=Object.freeze([['system','Use system direction'],['reverse','Reverse direction']].map(Object.freeze));
export function normalizeNavigationPreferences(value={}){return {profile:NAVIGATION_PROFILES.some(([id])=>id===value?.profile)?value.profile:'mouse',direction:NAVIGATION_DIRECTIONS.some(([id])=>id===value?.direction)?value.direction:'system'};}
export function navigationPreferenceWarning(value={}){return value?.profile!==undefined&&!NAVIGATION_PROFILES.some(([id])=>id===value.profile)||value?.direction!==undefined&&!NAVIGATION_DIRECTIONS.some(([id])=>id===value.direction)?'A saved navigation choice is unsupported. The displayed fallback applies for this session; choose explicitly to replace it.':null;}
export function wheelPixels(event,{width,height}={}){
 const {deltaX=0,deltaY=0,deltaMode=0}=event??{};if(![deltaX,deltaY].every(Number.isFinite)||![0,1,2].includes(deltaMode))return null;
 const x=deltaX*(deltaMode===1?16:deltaMode===2?width:1),y=deltaY*(deltaMode===1?16:deltaMode===2?height:1);
 return [x,y].every(Number.isFinite)&&(x!==0||y!==0)?{x,y}:null;
}
/** UI gesture metadata only. One admitted surface owns a wheel transaction. */
export function createWheelGestureSession(){let active=null,cache=new WeakMap();return {
 reset(owner){if(owner===undefined||active?.owner===owner){active=null;cache=new WeakMap();}},
 retire(){if(active)active={...active,owner:{},native:true};cache=new WeakMap();},
 noteNative(event,preferences,owner){if(!owner||![event?.deltaX??0,event?.deltaY??0].every(Number.isFinite)||!(event.deltaX||event.deltaY))return;const now=Number.isFinite(event.timeStamp)?event.timeStamp:0;active={owner,key:preferences?.owner??preferences,axis:null,pinch:false,native:true,time:now};},
 blocked(event,preferences,owner){const prefs=normalizeNavigationPreferences(preferences);if(![0,1,2].includes(event.deltaMode??0)||![event.deltaX??0,event.deltaY??0].every(Number.isFinite)||!((event.deltaX??0)||(event.deltaY??0))||((prefs.profile==='legacy'||event.ctrlKey&&prefs.profile==='trackpad')&&!event.deltaY))return false;return !!active&&active.owner!==owner&&!event.metaKey&&!event.altKey&&(!event.ctrlKey||prefs.profile==='trackpad'||prefs.profile==='legacy')&&Number.isFinite(event.timeStamp)&&event.timeStamp>=active.time&&event.timeStamp-active.time<=160;},
 classify(event,preferences,{owner,width,height,time=event?.timeStamp}={}){
  if(!event||typeof event!=='object'||!owner)return null;const prefs=normalizeNavigationPreferences(preferences),key=preferences?.owner??preferences;
  const cached=cache.get(event);if(cached&&cached.owner===owner&&cached.key===key)return cached.intent;
  if(event.defaultPrevented||event.metaKey||event.altKey)return null;
  const pixels=wheelPixels(event,{width,height});if(!pixels)return null;
  if(event.ctrlKey&&prefs.profile!=='trackpad'&&prefs.profile!=='legacy')return null;
  const now=Number.isFinite(time)?time:0,pinch=event.ctrlKey===true&&prefs.profile==='trackpad';
  if(active&&(now<active.time||now-active.time>160))active=null;if(active&&active.key!==key){active={...active,owner:{},key,native:true,time:now};return null;}if(active&&!active.native&&active.pinch!==pinch)active=null;
  if(active&&active.owner!==owner){active.time=now;return null;}
  const axis=prefs.profile==='legacy'||pinch?'y':active?.axis??(Math.abs(pixels.x)>Math.abs(pixels.y)?'x':'y'),delta=pixels[axis];
  if(delta===0)return null;
  const kind=pinch||prefs.profile==='legacy'||prefs.profile==='mouse'&&axis==='y'?'zoom':'pan',value=delta*(!pinch&&prefs.direction==='reverse'?-1:1);
  active={owner,key,pinch,axis,time:now};const intent=kind==='zoom'?{kind,axis,factor:Math.exp(Math.max(-250,Math.min(250,value))*.0018)}:{kind,axis,pixels:value};cache.set(event,{owner,key,intent});return intent;
 }
};}
export function boundNavigationView(view,bounds){if(!view||![view.center,view.span].every(Number.isFinite)||view.span<=0)return null;const span=Math.max(12,Math.min(4e9,view.span));if(bounds&&[bounds.start,bounds.end].every(Number.isFinite)&&bounds.end>bounds.start)return boundGenomicPinchView({center:view.center,span},bounds);if(bounds&&bounds.start===bounds.end&&Number.isFinite(bounds.start))return {center:bounds.start,span};return {center:view.center,span};}
/** Same sampled genomic axis used by keyboard navigation, with actual CSS pixels. */
export function screenGenomicDelta(projection,pixels,width){const[a,b]=projection??[];if(!a||!b||![a.x,b.x,a.coordinate,b.coordinate,pixels,width].every(Number.isFinite)||width<=0||Math.abs(b.x-a.x)<1e-8||a.coordinate===b.coordinate)return null;return pixels*(b.coordinate-a.coordinate)/((b.x-a.x)*width/2);}
export function wheelViewIntent({intent,view,projection,width,anchor,bounds,strand='+',maxSpan=4e9}){
 if(!intent||!view||![view.center,view.span].every(Number.isFinite)||view.span<=0)return {status:'unavailable'};let next;
 if(intent.kind==='pan'){const delta=screenGenomicDelta(projection,intent.pixels,width);if(delta===null)return {status:'unavailable',reason:'The visible genomic axis is edge-on or unavailable. Reset the view or open a chromosome before panning.'};next={center:view.center+delta,span:view.span};}
 else if(intent.kind==='zoom'){const point=Number.isFinite(anchor)?anchor:view.center,localX=localXAtCoordinate(point,view)*(strand==='-'?-1:1);const span=Math.max(12,Math.min(Number.isFinite(maxSpan)?maxSpan:4e9,view.span*intent.factor));next=span===view.span?{center:view.center,span:view.span}:genomicZoomView({span:view.span,anchor:point,strand},span/view.span,1,localX);}
 if(!next)return {status:'unavailable'};next=boundNavigationView(next,bounds);return !next?{status:'unavailable'}:{status:next.center===view.center&&next.span===view.span?'noop':'ready',view:{...view,...next}};
}

export function navigationWheelHint(value,{tracks=false}={}){const{profile,direction}=normalizeNavigationPreferences(value);return (profile==='trackpad'?'Two-finger scroll pans the view; pinch zooms':profile==='mouse'?'Vertical wheel zooms; horizontal wheel pans':'Legacy vertical wheel zooms; horizontal-only wheel stays native')+(tracks?(profile==='trackpad'?' · horizontal scroll pans coordinates; vertical scroll follows track lanes; Shift-wheel stays native':' · Shift-wheel scrolls track lanes'):'')+(direction==='reverse'?' · scroll direction reversed; pinch unchanged':'');}

const sameCamera=(a,b)=>a===b||!!a&&!!b&&['position','target'].every(key=>Array.isArray(a[key])&&Array.isArray(b[key])&&a[key].length===b[key].length&&a[key].every((value,index)=>value===b[key][index]));
export function scenePanViewIntent({view,next,bounds}){if(!next)return {status:'unavailable',reason:'The visible camera pan plane is unavailable. Reset the view to continue.'};const bounded=next.center===view.center&&next.span===view.span?{center:view.center,span:view.span}:boundNavigationView(next,bounds);if(!bounded)return {status:'unavailable'};return {status:bounded.center===view.center&&bounded.span===view.span&&sameCamera(next.camera,view.camera)?'noop':'ready',view:{...next,...bounded}};}
