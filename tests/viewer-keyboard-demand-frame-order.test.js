import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {Group,Vector3} from 'three';
import {createViewerKeyboardController} from '../src/viewer-keyboard-controller.js';
import {commitKeyboardFrame} from '../src/keyboard-frame-commit.js';
import {useViewerKeyboard} from '../src/use-viewer-keyboard.js';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
const Projection=(await import(await actualJsxCompiler()(new URL('../src/ViewerProjection.jsx',import.meta.url)))).default;

// Real installed reconciler, original controller/projection/committers/demand
// loop. Controlled RAF delivery models native callbacks queued during a frame
// running only in the next frame. No synthetic millisecond budget/GPU claim.
for(const taskMode of [false,true])test('actual demand root '+(taskMode?'task+current-hook draws after one delivered frame':'original RAF draws after two delivered frames'),async()=>{
 const previous={raf:globalThis.requestAnimationFrame,caf:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT,scheduler:globalThis.scheduler},tasks=[],frames=new Map(),events=[],listeners=new Map(),owner={},object=new Group(),canvas={width:200,height:200,getBoundingClientRect:()=>({left:0,top:0,width:200,height:200})},controls={current:{target:new Vector3()}};object.name='actual-scalar-geometry';let serial=0,frame=0,root,controller,projection,view={center:100,span:100};
 globalThis.scheduler=taskMode?{postTask(callback,options){assert.equal(options.priority,'user-blocking');tasks.push(callback);return Promise.resolve();}}:undefined;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.requestAnimationFrame=callback=>{frames.set(++serial,callback);return serial;};globalThis.cancelAnimationFrame=id=>frames.delete(id);
 const runFrame=async()=>{frame++;const ready=[...frames];await act(async()=>{for(const [id,callback]of ready){if(!frames.has(id))continue;frames.delete(id);callback(frame);}});};
 const register=(read,registeredOwner,_pointer,display,_pan,commit)=>{assert.equal(registeredOwner,owner);const record={read,display,commit};projection=record;return()=>{if(projection===record)projection=null;};};
 const applyView=next=>commitKeyboardFrame(()=>root.render(React.createElement(Scene,{next})),projection?.commit);
 function Scene({next}){if(taskMode)useViewerKeyboard({elementRef:{current:element},context:{owner,enabled:true,view:next,bounds:{start:0,end:1000},readProjection:()=>projection?.read()},applyView});useLayoutEffect(()=>{view=next;events.push({kind:'commit',frame,center:next.center});},[next]);return React.createElement(React.Fragment,null,React.createElement('primitive',{object,position:[next.center,0,0]}),React.createElement(Projection,{register,owner,view:next,strand:'+',level:'sequence',state:{genome:'custom',start:0,sequence:'A'.repeat(1000)},controls}));}
 const element={ownerDocument:{},closest:()=>null,addEventListener:(name,callback)=>listeners.set(name,callback),removeEventListener:(name,callback)=>{if(listeners.get(name)===callback)listeners.delete(name);}};element.ownerDocument.activeElement=element;
 try{
  root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){events.push({kind:'draw',frame,center:object.position.x});},setSize(){},setPixelRatio(){}},size:{width:200,height:200,top:0,left:0},frameloop:'demand',dpr:1,camera:{position:[0,0,30]}});await act(async()=>root.render(React.createElement(Scene,{next:view})));for(let i=0;i<8&&frames.size;i++)await runFrame();assert.equal(frames.size,0,'original demand loop settled');events.length=0;
  const initialFrame=frame;if(!taskMode)controller=createViewerKeyboardController({element,readContext:()=>({owner,enabled:true,view,bounds:{start:0,end:1000},readProjection:()=>projection?.read()}),applyView});
  listeners.get('keydown')({key:'ArrowRight',target:element,composedPath:()=>[element],preventDefault(){}});assert.equal(events.length,0,'original key is queued');assert.equal(taskMode?tasks.length:frames.size,1);
  if(taskMode)await act(async()=>tasks.shift()());else await runFrame();const committed=events.find(event=>event.kind==='commit');assert.equal(committed.center,110);assert.equal(object.position.x,110,'actual THREE object updated in owned commit');assert.equal(events.filter(event=>event.kind==='draw').length,0,'invalidating the stopped demand loop inside RAF does not draw in that same RAF');assert.ok(frames.size>0);
  await runFrame();const drawn=events.find(event=>event.kind==='draw');assert.equal(drawn.center,110);assert.equal(drawn.frame,committed.frame+1,'actual renderer draw is one delivered animation frame after geometry commit');assert.equal(drawn.frame-initialFrame,taskMode?1:2);if(taskMode){for(let i=0;i<4;i++)listeners.get('keydown')({key:'ArrowRight',repeat:true,target:element,composedPath:()=>[element],preventDefault(){}});assert.equal(tasks.length,1);await act(async()=>tasks.shift()());assert.equal(view.center,150,'current hook own-commit cancellation does not lose accumulated repeats');await runFrame();assert.equal(events.filter(row=>row.kind==='draw').at(-1).center,150);}
  console.log(JSON.stringify({taskMode,committed,drawn,qualification:'Controlled frame ordering, not browser duration or hardware presentation.'}));
 }finally{controller?.dispose();if(root){await act(async()=>root.unmount());for(let i=0;i<8&&frames.size;i++)await runFrame();}for(const [name,value]of Object.entries({requestAnimationFrame:previous.raf,cancelAnimationFrame:previous.caf,IS_REACT_ACT_ENVIRONMENT:previous.act,scheduler:previous.scheduler})){if(value===undefined)delete globalThis[name];else globalThis[name]=value;}}
});
