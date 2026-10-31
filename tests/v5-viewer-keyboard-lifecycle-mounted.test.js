import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useImperativeHandle} from 'react';
import {createRoot} from '@react-three/fiber';
import {useViewerKeyboard} from '../src/use-viewer-keyboard.js';
function element(id){const listeners=new Map();const value={id,listeners,adds:0,removes:0,ownerDocument:{},closest:()=>null,addEventListener(type,fn,capture){assert.equal(listeners.has(type),false,'no duplicate listener');listeners.set(type,{fn,capture});value.adds++;},removeEventListener(type,fn,capture){const previous=listeners.get(type);if(previous?.fn===fn){assert.equal(capture,previous.capture);listeners.delete(type);value.removes++;}},focus(){}};value.ownerDocument.activeElement=value;return value;}
async function mounted(run,{strict=false}={}){
 const old={act:globalThis.IS_REACT_ACT_ENVIRONMENT,raf:globalThis.requestAnimationFrame,caf:globalThis.cancelAnimationFrame},frames=new Map(),applied=[],elementRef={current:null};let root,next=0;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.requestAnimationFrame=fn=>{frames.set(++next,fn);return next;};globalThis.cancelAnimationFrame=id=>frames.delete(id);
 const Target=React.forwardRef(function Target({target},ref){useImperativeHandle(ref,()=>target,[target]);return null;});
 const applyView=(view,context)=>applied.push({view,context}),context={owner:{},enabled:true,view:{center:500,span:200},readProjection:()=>[{x:-1,y:0,coordinate:400},{x:1,y:0,coordinate:600}]};
 function View({show,target,context}){useViewerKeyboard({elementRef,context,applyView});return show?React.createElement(Target,{target,ref:elementRef}):null;}
 try{
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  let props={show:false,target:null,context};const render=async patch=>{props={...props,...patch};await act(async()=>root.render(strict?React.createElement(React.StrictMode,null,React.createElement(View,props)):React.createElement(View,props)));};
  await render({});await run({render,context,elementRef,frames,applied,unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());for(const [key,value]of Object.entries({IS_REACT_ACT_ENVIRONMENT:old.act,requestAnimationFrame:old.raf,cancelAnimationFrame:old.caf})){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}
const key=(node,repeat=false)=>node.listeners.get('keydown').fn({key:'ArrowRight',repeat,target:node,composedPath:()=>[node],preventDefault(){}});
test('actual hook attaches after boot-null ref becomes a committed element with same context/ref',()=>mounted(async f=>{
 const target=element('late');assert.equal(f.elementRef.current,null);await f.render({show:true,target});assert.equal(f.elementRef.current,target);assert.equal(target.listeners.size,4);key(target);assert.equal(f.frames.size,0);assert.equal(f.applied[0].view.center,520);await f.unmount();assert.equal(target.listeners.size,0);
}));
test('replacement retires old listeners/queued keys while ordinary rerender does not reattach',()=>mounted(async f=>{
 const first=element('A'),second=element('B');await f.render({show:true,target:first});assert.equal(first.listeners.size,4);const adds=first.adds;await f.render({});assert.equal(first.adds,adds);
 key(first,true);const retired=[...f.frames.values()].at(-1),oldKey=first.listeners.get('keydown').fn;await f.render({target:second,context:{...f.context,owner:{}}});assert.equal(first.listeners.size,0);assert.equal(second.listeners.size,4);retired();oldKey({key:'ArrowRight',target:first,composedPath:()=>[first],preventDefault(){throw Error('retired node must be inert');}});assert.equal(f.applied.length,0);
 key(second);assert.equal(f.frames.size,0);assert.equal(f.applied[0].view.center,520);await f.render({show:false});assert.equal(second.listeners.size,0);await f.render({show:true,target:first,context:f.context});assert.equal(first.listeners.size,4);retired();assert.equal(f.applied.length,1);await f.unmount();assert.equal(first.listeners.size,0);assert.equal(first.adds,first.removes);assert.equal(second.adds,second.removes);
}));
test('controlled StrictMode late registration and repeated hide/show retain exactly one listener set',()=>mounted(async f=>{
 const target=element('strict');for(let index=0;index<3;index++){await f.render({show:true,target});assert.equal(target.listeners.size,4);await f.render({show:false});assert.equal(target.listeners.size,0);}await f.unmount();assert.equal(target.adds,target.removes);
},{strict:true}));
