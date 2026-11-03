import {commitKeyboardFrame,commitNavigationFrame} from './keyboard-frame-commit.js';
import {useCallback,useInsertionEffect,useMemo,useRef} from 'react';
import {localSelectionZoomAnchor} from '../shared/selection-state.js';
import {useViewerKeyboard} from './use-viewer-keyboard.js';

/** App-owned semantic adapter. One committed owner, real R3F reader, existing
 * view commands; no document/science state or independent navigation store. */
export function useWorkspaceViewerNavigation({owner,wheelSessionOwner,elementRef,pointerRef,isCurrent,enabled,blocked,view,state,range,selected,chromosomes,level,strand=view.strand??'+',runLocalPresentation,applyView,applyPanView,resetView,onUnavailable,onWheelUnavailable,preferences,takeControl,openPointerChromosome}){
 const committed=useRef(null),projection=useRef(null),wheelSurface=useRef(null);
 useInsertionEffect(()=>{const current={owner,wheelSessionOwner,isCurrent,enabled,blocked,view,state,range,selected,chromosomes,level,strand,runLocalPresentation,applyView,applyPanView,resetView,onUnavailable,onWheelUnavailable,preferences,takeControl,openPointerChromosome};committed.current=current;return()=>{if(committed.current===current)committed.current=null;};});
 const owns=useCallback(()=>{try{return committed.current?.owner===owner&&committed.current.isCurrent()===true;}catch{return false;}},[owner]);
 const registerProjection=useCallback((read,registeredOwner,readPointer,display,readPan,commitScene,canvas)=>{
  if(!owns()||registeredOwner!==owner||typeof read!=='function')return()=>{};
  // The actual Fiber canvas owns wheel momentum; semantic source changes still
  // replace projection/pending-view ownership. Only committed registrations mint.
  const scope=committed.current.wheelSessionOwner,prior=wheelSurface.current;
  if(scope&&canvas&&(!prior||prior.scope!==scope||prior.canvas!==canvas))wheelSurface.current={scope,canvas,token:{}};
  const record={owner,read,readPointer,display,readPan,commitScene};projection.current=record;
  return()=>{if(projection.current===record)projection.current=null;};
 },[owner,owns]);
 const currentProjection=useCallback(()=>{
  const record=projection.current,current=committed.current;
  return owns()&&record?.owner===owner&&record.display?.center===current.view.center&&record.display?.span===current.view.span&&record.display?.level===current.level?record:null;
 },[owner,owns]);
 const invoke=useCallback((callback)=>{if(!owns())return;const current=committed.current;if(!current.enabled||current.blocked)return;try{return current.runLocalPresentation(()=>{if(owns())return callback(current);});}catch{/* A real pointer/composition/layout gesture retains ownership. */}},[owns]);
 const apply=useCallback(next=>invoke(current=>commitKeyboardFrame(()=>{if(owns())return current.applyView(next,{frameCoalesced:true});},currentProjection()?.commitScene)),[invoke,owns,currentProjection]);
 const unavailable=useCallback(reason=>{if(owns())committed.current.onUnavailable?.(reason);},[owns]);
 const context=useMemo(()=>({owner,view:{center:view.center,span:view.span},
  get enabled(){return owns()&&committed.current.enabled===true;},
  get modal(){return !owns()||!!committed.current.blocked;},
  get gestureActive(){if(!owns())return true;try{return committed.current.runLocalPresentation(()=>false);}catch{return true;}},
  takeControl:()=>{if(owns())committed.current.takeControl?.();},
  // Genome view: zoom-in opens the chromosome under the pointer, like scroll-in.
  openPointerChromosome:()=>{if(!owns()||committed.current.level!=='genome')return false;try{return committed.current.openPointerChromosome?.()===true;}catch{return false;}},
  readProjection:()=>currentProjection()?.read(),
  get bounds(){if(!owns())return undefined;const current=committed.current,project=current.state.genome==='custom',size=project?current.state.sequence.length:current.chromosomes.find(row=>row.name===current.state.chrom)?.size,start=project?current.state.start:0;return Number.isFinite(size)&&size>=0?{start,end:start+size}:undefined;},
  get anchor(){if(!owns())return undefined;const current=committed.current,pointer=pointerRef.current,coordinate=pointer?.owner===owner?currentProjection()?.readPointer?.(pointer):null;
   const minimum=current.state.genome==='custom'?current.state.start:0,maximum=current.state.genome==='custom'?current.state.start+current.state.sequence.length:current.chromosomes.find(row=>row.name===current.state.chrom)?.size;
   if(Number.isFinite(coordinate)&&coordinate>=minimum&&Number.isFinite(maximum)&&coordinate<=maximum&&coordinate>=current.view.center-current.view.span/2&&coordinate<=current.view.center+current.view.span/2)return coordinate;
   return localSelectionZoomAnchor(current.state,current.range,current.selected,current.view);
  }
 }),[owner,view.center,view.span,owns,currentProjection,pointerRef]);
 useViewerKeyboard({elementRef,context,applyView:apply,onUnavailable:unavailable});
 const commitFrame=useCallback(update=>{
  if(!owns()||!committed.current.enabled||committed.current.blocked)return;
  // Wheel frames are already coalesced; a normal update keeps the app interruptible.
  return update(committed.current);
 },[owns,currentProjection]);
 const wheelContext=useMemo(()=>({owner,current:owns,
  get sessionOwner(){const surface=wheelSurface.current;return owns()&&surface&&surface.scope===committed.current.wheelSessionOwner?surface.token:owner;},
  get enabled(){return owns()&&committed.current.enabled===true;},get blocked(){return !owns()||!!committed.current.blocked;},
  get view(){return committed.current?.view;},get level(){return committed.current?.level;},get strand(){return committed.current?.strand??'+';},get preferences(){return committed.current?.preferences;},get keyboardGestureActive(){return context.gestureActive;},get bounds(){return context.bounds;},
  readProjection:()=>currentProjection()?.read(),
  readPan:(event,intent,base)=>owns()?currentProjection()?.readPan?.({x:event.clientX,y:event.clientY,owner},intent,base)??null:null,
  readAnchor:(event,base)=>{if(!owns())return undefined;const current=committed.current,explicit=event.biolensZoomCoordinate,bounds=context.bounds;if(Number.isFinite(explicit)&&(!bounds||explicit>=bounds.start&&explicit<=bounds.end))return explicit;const record=currentProjection(),point=record?.readPointer?.({x:event.clientX,y:event.clientY,owner});if(Number.isFinite(point)){const coordinate=current.level==='sequence'?base.center+(point-current.view.center)*base.span/current.view.span:point,bounds=context.bounds;if(Number.isFinite(coordinate)&&(!bounds||coordinate>=bounds.start&&coordinate<=bounds.end))return coordinate;}return localSelectionZoomAnchor(current.state,current.range,current.selected,base);},
  takeControl:()=>{if(owns()&&committed.current.enabled&&!committed.current.blocked)committed.current.takeControl?.();},
  // Wheel may accompany an owned range drag. Layout/keyboard pointer barriers
  // do not replace the original committed view-command/source checks here.
  commitFrame,
  applyView:next=>commitFrame(current=>current.applyView(next,{frameCoalesced:true})),
  applyPanView:next=>commitFrame(current=>(current.applyPanView??current.applyView)(next,{frameCoalesced:true})),
  onUnavailable:reason=>{if(owns()){const current=committed.current;(typeof current.onWheelUnavailable==='function'?current.onWheelUnavailable:current.onUnavailable)?.(reason);}},
 }),[owner,owns,currentProjection,context,commitFrame]);
 const reset=useCallback(()=>invoke(current=>current.resetView()),[invoke]);
 return {owner,registerProjection,reset,wheelContext};
}
