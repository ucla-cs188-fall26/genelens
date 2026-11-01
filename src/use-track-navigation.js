import {commitNavigationFrame} from './keyboard-frame-commit.js';
import {genomicScreenTransform} from '../shared/genomic-screen-transform.js';
import {navigationWheelHint} from '../shared/navigation-wheel.js';
import {useCallback,useContext,useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {NavigationViewAdmissionContext,useNavigationPreferencesContext} from './navigation-preferences.js';
import {useViewerWheel} from './use-viewer-wheel.js';
import {useViewerKeyboard} from './use-viewer-keyboard.js';
import {localSelectionZoomAnchor} from '../shared/selection-state.js';
export function useTrackNavigation({elementRef,owner,isCurrent,view,state,range,strand='+',onNavigateView,onZoom}){
 const preferences=useNavigationPreferencesContext(),admission=useContext(NavigationViewAdmissionContext),committed=useRef(null),pointer=useRef(null),[notice,setNotice]=useState(null);
 useInsertionEffect(()=>{const record={owner,isCurrent,view,state,range,strand,onNavigateView,onZoom,preferences,admission};committed.current=record;return()=>{if(committed.current===record)committed.current=null;};});
 const current=()=>{const value=committed.current;return value?.owner===owner&&value.isCurrent()&&value.preferences.current()&&(!value.admission||value.admission.current());};
 const unavailable=message=>{if(current())setNotice(previous=>previous?.owner===owner&&previous.text===message?previous:{owner,text:message});};
 function plot(){const element=elementRef.current,svg=element?.querySelector('svg'),box=svg?.getBoundingClientRect(),rect=element?.getBoundingClientRect();return element&&box?.width&&rect?.width?{element,box,rect,left:box.left+box.width*.144,right:box.left+box.width*.980}:null;}
 function projection(){if(!current())return null;const geometry=plot(),value=committed.current;if(!geometry)return null;const{view}=value;return [{coordinate:genomicScreenTransform({view,strand:value.strand}).coordinateAt(144),x:(geometry.left-geometry.rect.left)/geometry.rect.width*2-1,y:0},{coordinate:genomicScreenTransform({view,strand:value.strand}).coordinateAt(980),x:(geometry.right-geometry.rect.left)/geometry.rect.width*2-1,y:0}];}
 function anchor(event,base){const value=committed.current,geometry=plot(),x=event?.clientX;if(geometry&&Number.isFinite(x)&&x>=geometry.left&&x<=geometry.right)return genomicScreenTransform({view:base,strand:value.strand,left:geometry.left,right:geometry.right}).coordinateAt(x);return localSelectionZoomAnchor(value.state,value.range,null,base);}
 function commitFrame(update){
  if(!current())return;
  const commit=()=>{if(current())return update();},admission=committed.current.admission;
  return typeof admission?.commitFrame==='function'?admission.commitFrame(commit):commitNavigationFrame(commit);
 }
 const context=useMemo(()=>({owner,current:()=>current(),get enabled(){return current()&&committed.current.admission?.enabled!==false;},get blocked(){return !current()||!!committed.current.admission?.blocked;},get modal(){return this.blocked;},get gestureActive(){return !!committed.current?.admission?.keyboardGestureActive;},get view(){return committed.current?.view;},level:'sequence',get strand(){return committed.current?.strand;},get preferences(){return committed.current?.preferences;},get bounds(){const value=committed.current;if(value.admission?.bounds)return value.admission.bounds;const start=value.state.start,end=start+value.state.sequence.length;return value.state.genome==='custom'?{start,end}:undefined;},supportsPanY:false,get supportsPan(){return typeof committed.current?.onNavigateView==='function';},get maxSpan(){return committed.current?.admission?.maxSpan;},takeControl:()=>{if(current())committed.current.admission?.takeControl?.();},readProjection:projection,readAnchor:anchor,get anchor(){const value=committed.current;return anchor(pointer.current?.owner===owner?pointer.current:null,value.view);},applyView:(next,options)=>{if(!current())return;return commitFrame(()=>{setNotice(null);const value=committed.current;if(typeof value.onNavigateView==='function')return value.onNavigateView(next,{...options,frameCoalesced:true});if(next.span!==value.view.span&&typeof value.onZoom==='function'){const factor=next.span/value.view.span,point=factor===1?undefined:(next.center-value.view.center*factor)/(1-factor);return value.onZoom(factor,point);}unavailable('This tracks owner has not supplied a genomic pan command.');});},applyPanView:next=>context.applyView(next,{preserveSceneLevel:true}),onUnavailable:unavailable}),[owner,elementRef]);
 const ownsEvent=event=>{const element=elementRef.current,svg=element?.querySelector('svg');return !event.shiftKey&&!!element&&(event.target===element||!!svg?.contains(event.target));};
 const keyboardApply=useCallback(next=>context.applyView(next),[context]);
 useViewerWheel({elementRef,context,ownsEvent});useViewerKeyboard({elementRef,context,applyView:keyboardApply,onUnavailable:context.onUnavailable});
 useLayoutEffect(()=>{const element=elementRef.current;if(!element)return;const move=event=>{pointer.current={owner,x:event.clientX,y:event.clientY,clientX:event.clientX,clientY:event.clientY};},leave=()=>{pointer.current=null;};element.addEventListener('pointermove',move);element.addEventListener('pointerleave',leave);return()=>{element.removeEventListener('pointermove',move);element.removeEventListener('pointerleave',leave);pointer.current=null;};},[owner,elementRef]);
 return {notice:notice?.owner===owner?notice.text:null,hint:navigationWheelHint(preferences,{tracks:true})};
}
