import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSceneContactController} from '../src/scene-contact-controller.js';
class Pointer extends Event{constructor(type,fields){super(type,{cancelable:true,bubbles:true});Object.assign(this,fields);}}
function fixture(){
 const canvas=new EventTarget(),captured=new Set(),views=[],gestures=[],cancelled=[];let retiredCapture=false,gesture=null;
 Object.assign(canvas,{setPointerCapture:id=>captured.add(id),hasPointerCapture:id=>captured.has(id),releasePointerCapture:id=>{captured.delete(id);if(retiredCapture){retiredCapture=false;throw new DOMException('Pointer already retired','NotFoundError');}}});
 const controls={current:{enabled:true}},context={interactionMode:'select',onPinchView:view=>views.push(view),onGestureState:value=>gestures.push(value)};
 let controller;
 canvas.addEventListener('pointercancel',event=>{cancelled.push(event.pointerId);controller.cancelTouches();});
 controller=createSceneContactController({canvas,controls,readContext:()=>context,readGesture:()=>gesture,onBeginPinch(){},onSuppressClick(){},preparePinch:pair=>({...pair,span:200,anchor:500,strand:'+',plane:{}}),readPinchPoint:()=>({x:0}),makeCancel:id=>new Pointer('pointercancel',{pointerId:id})});
 const event=(id,x,type='touch')=>({target:canvas,pointerType:type,pointerId:id,clientX:x,clientY:0,buttons:1,preventDefault(){},stopImmediatePropagation(){}});
 return {canvas,controls,controller,captured,views,gestures,cancelled,event,retireCapture:()=>retiredCapture=true,setGesture:value=>gesture=value};
}
test('retired final browser capture cannot leave pinch navigation draining or controls disabled',()=>{
 const f=fixture();try{
 f.controller.touchDown(f.event(1,0));f.controller.touchDown(f.event(2,60));assert.equal(f.controls.current.enabled,false);
 f.controller.touchUp(f.event(2,60));f.retireCapture();assert.doesNotThrow(()=>f.controller.touchUp(f.event(1,0)));
 assert.equal(f.controller.cleaning,false);assert.equal(f.controller.draining,false);assert.equal(f.controls.current.enabled,true);assert.equal(f.captured.size,0);
 f.controller.touchDown(f.event(3,0));f.controller.touchDown(f.event(4,60));f.controller.touchMove(f.event(4,90));assert.ok(f.views.length);f.controller.cancelTouches();assert.equal(f.controls.current.enabled,true);
 }finally{f.controller.dispose();}
});
test('cancel/dispose are reentrant and old contacts cannot resume after physical cleanup',()=>{
 const f=fixture();f.controller.touchDown(f.event(1,0));f.controller.touchDown(f.event(2,60));f.controller.dispose();assert.equal(f.captured.size,0);assert.equal(f.controls.current.enabled,true);assert.deepEqual(f.cancelled,[1,2]);
 const count=f.views.length;assert.equal(f.controller.touchMove(f.event(1,100)),false);assert.equal(f.controller.touchDown(f.event(3,0)),false);assert.equal(f.views.length,count);f.controller.dispose();
});
test('cancelled-contact tombstones remain bounded and fresh pointer reuse starts a new lifetime',()=>{
 const f=fixture();try{f.setGesture({owner:'draw'});for(let id=0;id<40;id++){f.controller.touchDown(f.event(id,0));f.controller.touchUp(f.event(id,0));}assert.equal(f.controller.isCancelled(0),false);assert.equal(f.controller.isCancelled(39),true);f.controller.freshContact(f.event(39,0));assert.equal(f.controller.isCancelled(39),false);}finally{f.controller.dispose();}
});
test('delegated orbit cleanup cancels only its actual mouse contact',()=>{
 const f=fixture();try{f.controller.delegateControl(f.event(1,0,'mouse'));f.controller.delegatedUp({...f.event(2,0,'mouse'),buttons:0});assert.equal(f.controller.delegatedPointerId,1);f.controller.delegatedMove({...f.event(1,0,'mouse'),buttons:0});assert.equal(f.controller.delegatedPointerId,undefined);assert.deepEqual(f.cancelled,[1]);assert.equal(f.controls.current.enabled,true);}finally{f.controller.dispose();}
});
