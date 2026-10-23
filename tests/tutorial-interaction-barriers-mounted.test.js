import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';

class Target{
 constructor(){this.listeners=new Map();this.adds=0;this.removes=0;}
 addEventListener(type,fn){let rows=this.listeners.get(type);if(!rows)this.listeners.set(type,rows=new Set());rows.add(fn);this.adds++;}
 removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);this.removes++;}
 emit(type,values={}){const event={type,preventDefault(){throw Error('Observer must not prevent default');},stopPropagation(){throw Error('Observer must not stop propagation');},...values};for(const fn of [...this.listeners.get(type)||[]])fn(event);}
 count(){return [...this.listeners.values()].reduce((n,rows)=>n+rows.size,0);}
}
function node(tag='DIV',parentElement=null,attributes={}){const value={tagName:tag,parentElement,isConnected:true,isContentEditable:false,getAttribute:name=>attributes[name]??null};value.contains=other=>{for(let current=other;current;current=current.parentElement)if(current===value)return true;return false;};return value;}
async function fixture(run,{strict=false,late=false}={}){
 const prior={window:globalThis.window,document:globalThis.document,act:globalThis.IS_REACT_ACT_ENVIRONMENT},window=new Target(),document=new Target();document.visibilityState='visible';document.hasFocus=()=>true;document.activeElement=null;window.document=document;
 const owner=node(),foreign=node(),rootRef={current:late?null:owner};let rendered,root;
 globalThis.window=window;globalThis.document=document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 try{const {useTutorialInteractionBarriers}=await import(new URL('../src/use-tutorial-interaction-barriers.js',import.meta.url).href);
  function Probe(){rendered=useTutorialInteractionBarriers({rootRef});return null;}
  const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});const render=async()=>act(async()=>root.render(strict?React.createElement(React.StrictMode,null,React.createElement(Probe)):React.createElement(Probe)));await render();
  await run({window,document,owner,foreign,rootRef,node,render,act,emit:async(type,values)=>act(async()=>window.emit(type,values)),get value(){return rendered;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());for(const [key,value]of Object.entries(prior)){const name=key==='act'?'IS_REACT_ACT_ENVIRONMENT':key;if(value===undefined)delete globalThis[name];else globalThis[name]=value;}}
}
const flags=value=>({inputActive:value.inputActive,gestureActive:value.gestureActive,composing:value.composing});
test('late root is failclosed, then real focused editable input blocks without native event mutation',()=>fixture(async f=>{
 assert.equal(f.value.readCurrent().inputActive,true);f.rootRef.current=f.owner;await f.render();assert.deepEqual(flags(f.value),{inputActive:false,gestureActive:false,composing:false});const input=f.node('INPUT',f.owner);f.document.activeElement=input;await f.emit('focusin',{target:input});assert.equal(f.value.readCurrent().inputActive,true);await f.emit('focusout',{target:input,relatedTarget:f.foreign});assert.equal(f.value.inputActive,false);
},{late:true}));
test('only actual owned invitation descendants avoid pointer self-removal; ordinary buttons still block',()=>fixture(async f=>{
 const invitation=f.node('ASIDE',f.owner,{'data-tutorial-invitation':''}),button=f.node('BUTTON',invitation);await f.emit('pointerdown',{target:button,pointerId:1,buttons:1});assert.equal(f.value.gestureActive,false);await f.emit('pointerup',{target:button,pointerId:1,buttons:0});const ordinary=f.node('BUTTON',f.owner);await f.emit('pointerdown',{target:ordinary,pointerId:2,buttons:1});assert.equal(f.value.gestureActive,true);await f.emit('pointerup',{target:ordinary,pointerId:2,buttons:0});assert.equal(f.value.gestureActive,false);
}));
test('held chord and capture loss remain blocked until physical release; outside release retires owned pointer',()=>fixture(async f=>{
 const canvas=f.node('CANVAS',f.owner);await f.emit('pointerdown',{target:canvas,pointerId:1,buttons:3});await f.emit('pointerup',{target:f.foreign,pointerId:1,buttons:1});assert.equal(f.value.gestureActive,true);await f.emit('lostpointercapture',{target:canvas,pointerId:1,buttons:1});assert.equal(f.value.gestureActive,true);await f.emit('pointerup',{target:f.foreign,pointerId:1,buttons:0});assert.equal(f.value.gestureActive,false);
}));
test('pointer cancellation and multiple IDs are independent',()=>fixture(async f=>{
 await f.emit('pointerdown',{target:f.owner,pointerId:1,buttons:1});await f.emit('pointerdown',{target:f.owner,pointerId:2,buttons:1});await f.emit('pointercancel',{target:f.owner,pointerId:1});assert.equal(f.value.gestureActive,true);await f.emit('pointercancel',{target:f.owner,pointerId:2});assert.equal(f.value.gestureActive,false);
}));
test('owned composition suppresses until exact end; foreign composition does not acquire',()=>fixture(async f=>{
 const input=f.node('TEXTAREA',f.owner);await f.emit('compositionstart',{target:f.foreign});assert.equal(f.value.composing,false);await f.emit('compositionstart',{target:input});assert.equal(f.value.composing,true);await f.emit('compositionend',{target:f.foreign});assert.equal(f.value.composing,true);await f.emit('compositionend',{target:input});assert.equal(f.value.composing,false);
}));
test('blur/hidden keep offer suppressed even after clearing physical gestures',()=>fixture(async f=>{
 await f.emit('pointerdown',{target:f.owner,pointerId:1,buttons:1});await f.emit('blur',{target:f.window});assert.equal(f.value.gestureActive,false);assert.equal(f.value.readCurrent().inputActive,true);await f.emit('focus',{target:f.window});assert.equal(f.value.inputActive,false);f.document.visibilityState='hidden';await f.act(async()=>f.document.emit('visibilitychange'));assert.equal(f.value.inputActive,true);f.document.visibilityState='visible';await f.act(async()=>f.document.emit('visibilitychange'));assert.equal(f.value.inputActive,false);
}));
test('root replacement scopes focus, while a held physical gesture cannot evaporate on ref replacement',()=>fixture(async f=>{
 const input=f.node('INPUT',f.owner);await f.emit('focusin',{target:input});await f.emit('pointerdown',{target:f.owner,pointerId:1,buttons:1});f.rootRef.current=f.foreign;await f.render();assert.equal(f.value.inputActive,false);assert.equal(f.value.gestureActive,true);await f.emit('pointerup',{target:f.owner,pointerId:1,buttons:0});assert.equal(f.value.gestureActive,false);await f.emit('focusin',{target:input});assert.equal(f.value.inputActive,false);
}));
test('stable rerender does not reattach; unmount and StrictMode retire exact listeners and readCurrent',()=>fixture(async f=>{
 const adds=f.window.adds,read=f.value.readCurrent;await f.render();assert.equal(f.window.adds,adds);assert.ok(f.window.count()>0);await f.unmount();assert.equal(f.window.count(),0);assert.equal(f.document.count(),0);assert.equal(read().inputActive,true);
},{strict:true}));
test('invitation non-control text gesture is not excluded merely by ancestor marker',()=>fixture(async f=>{
 const invitation=f.node('ASIDE',f.owner,{'data-tutorial-invitation':''}),paragraph=f.node('P',invitation);await f.emit('pointerdown',{target:paragraph,pointerId:1,buttons:1});assert.equal(f.value.gestureActive,true);
}));
test('visible document without window focus stays suppressed until real window focus',()=>fixture(async f=>{
 f.document.visibilityState='hidden';await f.act(async()=>f.document.emit('visibilitychange'));f.document.hasFocus=()=>false;f.document.visibilityState='visible';await f.act(async()=>f.document.emit('visibilitychange'));assert.equal(f.value.readCurrent().inputActive,true);await f.emit('focus',{target:f.window});assert.equal(f.value.inputActive,false);
}));
test('boot-held pointer survives root attachment and pointermove chord updates until release',()=>fixture(async f=>{
 await f.emit('pointerdown',{target:f.foreign,pointerId:4,buttons:1});f.rootRef.current=f.owner;await f.render();assert.equal(f.value.gestureActive,true);await f.emit('pointermove',{target:f.foreign,pointerId:4,buttons:3});assert.equal(f.value.readCurrent().gestureActive,true);await f.emit('pointermove',{target:f.foreign,pointerId:4,buttons:0});assert.equal(f.value.gestureActive,false);
},{late:true}));
test('noneditable owned focus and foreign marked controls cannot claim editable ownership',()=>fixture(async f=>{
 await f.emit('focusin',{target:f.node('BUTTON',f.owner)});assert.equal(f.value.inputActive,false);await f.emit('focusin',{target:f.node('INPUT',f.foreign)});assert.equal(f.value.inputActive,false);const editable=f.node('DIV',f.owner);editable.isContentEditable=true;await f.emit('focusin',{target:editable});assert.equal(f.value.inputActive,true);
}));
