import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useRef,useLayoutEffect} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import * as THREE from 'three';
import {useTranscriptContextLayout} from '../src/use-transcript-context-layout.js';

extend(THREE);
// Actual hook/Fiber/camera and popup planner. Controlled DOM bounds/observer
// delivery establish lifecycle semantics, not browser rectangles or cost.
async function fixture(run){
 const keys=['window','ResizeObserver','requestAnimationFrame','cancelAnimationFrame','IS_REACT_ACT_ENVIRONMENT'],previous=Object.fromEntries(keys.map(key=>[key,globalThis[key]])),observers=[],frames=new Map(),fonts=new EventTarget(),window=new EventTarget();let serial=0,root,store,current,commits=0,reads=0,height=870,panelHeight=180;
 const rect=()=>({left:0,top:0,right:1440,bottom:height,width:1440,height}),chrome={getBoundingClientRect(){reads++;return {left:1200,top:0,right:1440,bottom:height,width:240,height};}},popup={querySelector(){return null;},querySelectorAll(){return [];}};
 const document={fonts},canvas={width:1440,height:870,ownerDocument:document,closest:()=>popup,getBoundingClientRect(){reads++;return rect();}},panel={get offsetHeight(){reads++;return panelHeight;}};
 globalThis.window=window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.ResizeObserver=class{constructor(callback){this.callback=callback;this.nodes=new Set();this.closed=false;observers.push(this);}observe(node){this.nodes.add(node);}unobserve(node){this.nodes.delete(node);}disconnect(){this.closed=true;this.nodes.clear();}};
 globalThis.requestAnimationFrame=callback=>{const id=++serial;frames.set(id,callback);return id;};globalThis.cancelAnimationFrame=id=>frames.delete(id);
 function Component({scope='one',contentKey='initial'}){const group=useRef(),layout=useTranscriptContextLayout({root:group,scope,contentKey});current=layout;useLayoutEffect(()=>{commits++;});return React.createElement('group',{ref:group});}
 const render=async(props={})=>act(async()=>root.render(React.createElement(Component,props))),flush=async()=>act(async()=>{const pending=[...frames.values()];frames.clear();for(const callback of pending)callback();}),frame=async()=>act(async()=>{for(const subscriber of store.internal.subscribers)subscriber.ref.current(store,1/60);});
 try{root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},camera:{position:[0,0,30],fov:45},size:{width:1440,height:870,top:0,left:0},frameloop:'never',dpr:1,onCreated:value=>{store=value;}});await render();await run({render,flush,frame,panel,chrome,observers,fonts,window,frames,get layout(){return current;},get reads(){return reads;},get commits(){return commits;},get camera(){return store.camera;},setPanelHeight:value=>{panelHeight=value;},setHeight:value=>{height=value;},showChrome:()=>{popup.querySelector=selector=>selector==='.inspector'?chrome:null;popup.querySelectorAll=selector=>selector.includes('.inspector')?[chrome]:[];},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());for(const key of keys)if(previous[key]===undefined)delete globalThis[key];else globalThis[key]=previous[key];}
}

test('actual layout hook accepts a late portal ref after its last parent refresh and caches stable frames',()=>fixture(async f=>{
 assert.equal(f.layout.ready,true);assert.equal(f.observers[0].nodes.has(f.panel),false);const before=f.reads;
 // No parent render, resize or pointer event accompanies this portal attach.
 await act(async()=>f.layout.panelRef(f.panel));assert.equal(f.frames.size,1);await f.flush();assert.ok(f.reads>before);assert.equal(f.observers[0].nodes.has(f.panel),true);
 const reads=f.reads,commits=f.commits;for(let i=0;i<5;i++)await f.frame();assert.equal(f.reads,reads);assert.equal(f.commits,commits);
 f.camera.position.x+=2;f.camera.updateMatrixWorld();await f.frame();assert.equal(f.reads,reads,'camera reprojection must use cached intrinsic/chrome dimensions');
}));

test('actual layout hook batches resize/font/chrome changes and reenters from no-room fallback',()=>fixture(async f=>{
 await act(async()=>f.layout.panelRef(f.panel));await f.flush();f.setPanelHeight(230);f.setHeight(120);f.showChrome();
 await act(async()=>{f.observers[0].callback([]);f.fonts.dispatchEvent(new Event('loadingdone'));f.window.dispatchEvent(new Event('resize'));});assert.equal(f.frames.size,1);await f.flush();assert.equal(f.layout.external,true);assert.equal(f.observers[0].nodes.has(f.chrome),true);
 f.setHeight(870);await act(async()=>f.observers[0].callback([]));await f.flush();assert.equal(f.layout.ready,true);assert.equal(f.layout.external,false,'restored usable host must leave conventional fallback without changing scientific inputs');
 const reads=f.reads;await f.render({contentKey:'changed label'});assert.ok(f.reads>reads,'changed content is remeasured');
}));

test('retired portal refs and queued observer callbacks cannot measure or publish for a new owner or unmount',()=>fixture(async f=>{
 const oldRef=f.layout.panelRef,oldObserver=f.observers[0];await act(async()=>oldRef(f.panel));const queued=[...f.frames.values()];await f.render({scope:'two'});const currentRef=f.layout.panelRef;assert.notEqual(currentRef,oldRef);const reads=f.reads,commits=f.commits;
 await act(async()=>{oldRef(f.panel);oldObserver.callback([]);for(const callback of queued)callback();});assert.equal(f.reads,reads);assert.equal(f.commits,commits);assert.equal(oldObserver.closed,true);
 const observer=f.observers.at(-1);await act(async()=>currentRef(f.panel));const pending=[...f.frames.values()];await f.unmount();const finalReads=f.reads;await act(async()=>{currentRef(f.panel);observer.callback([]);for(const callback of pending)callback();});assert.equal(f.reads,finalReads);assert.ok(f.observers.every(item=>item.closed));assert.equal(f.frames.size,0);
}));
