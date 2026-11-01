import {pinchContacts,genomicPinchView,withPinchControlCleanup} from '../shared/genomic-pinch.js';

const navigationModes=['orbit','inspect','select',undefined];
/** Canvas contact lifetimes only; biological ownership and ray geometry stay in SceneInteraction. */
export function createSceneContactController({canvas,controls,readContext,readGesture,preparePinch,readPinchPoint,onBeginPinch,onSuppressClick,
 makeCancel=id=>new PointerEvent('pointercancel',{pointerId:id,pointerType:'touch',bubbles:true})}){
 const touches=new Map(),cancelledContacts=new Set(),ignoredContacts=new Set();
 let active=true,pinch=null,draining=false,cleaning=false,delegatedControl=null;
 const block=event=>{event.preventDefault();event.stopImmediatePropagation();};
 const restoreControls=()=>{if(controls.current)controls.current.enabled=navigationModes.includes(readContext().interactionMode);};
 const rememberCancelled=id=>{cancelledContacts.delete(id);cancelledContacts.add(id);while(cancelledContacts.size>32)cancelledContacts.delete(cancelledContacts.values().next().value);};
 const cleanupControl=id=>{const event=makeCancel(id);event.biolensControlCleanup=true;withPinchControlCleanup(controls.current,()=>canvas.dispatchEvent(event));};
 const delegateControl=event=>{if(active&&event.pointerType!=='touch'&&readContext().interactionMode==='select'&&controls.current?.enabled)delegatedControl={pointerId:event.pointerId};};
 function cancelDelegatedControl(){
  const contact=delegatedControl;if(!contact)return;delegatedControl=null;
  const previous=cleaning;cleaning=true;
  try{cleanupControl(contact.pointerId);}finally{cleaning=previous;restoreControls();}
 }
 const delegatedUp=event=>{if(delegatedControl?.pointerId===event.pointerId&&event.buttons===0)delegatedControl=null;};
 const delegatedMove=event=>{if(delegatedControl?.pointerId===event.pointerId&&event.buttons===0)cancelDelegatedControl();};
 function finishPinch(){
  if(!pinch&&!draining)return;
  pinch=null;draining=false;onSuppressClick();restoreControls();readContext().onGestureState?.(null);
 }
 function releaseCapture(id){
  if(!canvas.hasPointerCapture?.(id))return;
  try{canvas.releasePointerCapture(id);}catch(error){
   // A browser may have retired its active pointer before processing lost capture.
   if(!['NotFoundError','InvalidStateError'].includes(error?.name))throw error;
  }
 }
 function cancelTouches(){
  if(cleaning)return;cleaning=true;
  const ids=[...new Set([...touches.keys(),...ignoredContacts])];touches.clear();ignoredContacts.clear();
  let failure;
  try{
   for(const id of ids){rememberCancelled(id);try{cleanupControl(id);}catch(error){failure??=error;}finally{try{releaseCapture(id);}catch(error){failure??=error;}}}
  }finally{try{finishPinch();}finally{cleaning=false;}}
  if(failure)throw failure;
 }
 function beginPinch(){
  const pair=pinchContacts([...touches.values()]);if(!pair)return;
  onBeginPinch();draining=true;
  if(controls.current)controls.current.enabled=false;
  readContext().onGestureState?.('pinch');
  for(const id of touches.keys())try{canvas.setPointerCapture(id);}catch{}
  pinch=preparePinch(pair);
 }
 function touchDown(event){
  const data=readContext();
  if(!active||event.pointerType!=='touch'||event.target!==canvas||!data.onPinchView)return false;
  cancelledContacts.delete(event.pointerId);ignoredContacts.delete(event.pointerId);
  if(readGesture()&&['draw','pin'].includes(readGesture().owner)){
   ignoredContacts.add(event.pointerId);try{canvas.setPointerCapture(event.pointerId);}catch{}block(event);return true;
  }
  touches.set(event.pointerId,{clientX:event.clientX,clientY:event.clientY});
  if(touches.size===2&&!draining)beginPinch();
  if(draining){try{canvas.setPointerCapture(event.pointerId);}catch{}block(event);return true;}
  return false;
 }
 function touchMove(event){
  if(!active)return false;
  if(ignoredContacts.has(event.pointerId)){block(event);return true;}
  if(!touches.has(event.pointerId))return false;
  touches.set(event.pointerId,{clientX:event.clientX,clientY:event.clientY});
  if(!draining)return false;
  block(event);const pair=pinchContacts([...touches.values()]);if(!pinch||!pair)return true;
  if(pinch.chromosome){if(!pinch.opened&&pair.distance>pinch.distance*1.02){pinch.opened=true;readContext().onPinchChromosome?.(pinch.chromosome,pinch.anchor);}return true;}
  const point=readPinchPoint(pair,pinch.plane),next=point&&genomicPinchView(pinch,pair.distance,point.x);
  if(next)readContext().onPinchView?.(next);
  return true;
 }
 function touchUp(event){
  if(!active)return false;
  if(ignoredContacts.delete(event.pointerId)){
   rememberCancelled(event.pointerId);cleaning=true;
   try{releaseCapture(event.pointerId);}finally{cleaning=false;block(event);}
   return true;
  }
  if(!touches.has(event.pointerId))return false;
  touches.delete(event.pointerId);if(!draining)return false;
  rememberCancelled(event.pointerId);cleaning=true;
  try{cleanupControl(event.pointerId);}finally{
   try{releaseCapture(event.pointerId);}finally{cleaning=false;block(event);if(!touches.size)finishPinch();}
  }
  return true;
 }
 const cancelledContactEvent=event=>{
  if(event.biolensControlCleanup===true||!cancelledContacts.has(event.pointerId))return;
  event.preventDefault();event.stopPropagation();
 };
 const freshContact=event=>{cancelledContacts.delete(event.pointerId);ignoredContacts.delete(event.pointerId);};
 return {touchDown,touchMove,touchUp,cancelTouches,delegateControl,cancelDelegatedControl,delegatedUp,delegatedMove,cancelledContactEvent,freshContact,
  isCancelled:id=>cancelledContacts.has(id),get cleaning(){return cleaning;},get draining(){return draining;},get delegatedPointerId(){return delegatedControl?.pointerId;},
  dispose(){if(!active)return;active=false;try{cancelDelegatedControl();}finally{cancelTouches();}}
 };
}
