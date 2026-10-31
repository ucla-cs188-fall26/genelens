import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {useViewerHintPlacement} from '../src/use-viewer-hint-placement.js';
const rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
async function fixture(run,{strict=false}={}){
 const keys=['window','ResizeObserver','requestAnimationFrame','cancelAnimationFrame','IS_REACT_ACT_ENVIRONMENT'],previous=Object.fromEntries(keys.map(k=>[k,globalThis[k]])),observers=[],frames=new Map(),oldFrames=[],writes=[],sceneElement={current:null};let id=0,reads=0,shown=true,drawerRect=rect(772,125,650,811),unmounted=false;
 class Window extends EventTarget{}const window=new Window();globalThis.window=window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.ResizeObserver=class{constructor(callback){this.callback=callback;this.targets=new Set();this.disconnected=false;observers.push(this);}observe(target){this.targets.add(target);}disconnect(){this.disconnected=true;this.targets.clear();}};
 globalThis.requestAnimationFrame=callback=>{frames.set(++id,callback);oldFrames.push(callback);return id;};globalThis.cancelAnimationFrame=key=>frames.delete(key);
 const style={values:new Map(),getPropertyValue:k=>style.values.get(k)?.value||'',getPropertyPriority:k=>style.values.get(k)?.priority||'',setProperty(k,value,priority=''){writes.push([k,value,priority]);style.values.set(k,{value,priority});},removeProperty(k){writes.push([k,null]);style.values.delete(k);}};
 const scene=new EventTarget(),drawer={getBoundingClientRect(){reads++;return drawerRect;},getClientRects(){return drawerRect.width?[drawerRect]:[];}},node={style,parentElement:scene,getBoundingClientRect(){reads++;return shown?rect(12,895,Math.min(1064,parseFloat(style.getPropertyValue('max-width'))||1064),44):rect(0,0,0,0);}};
 scene.isConnected=true;scene.getBoundingClientRect=()=>{reads++;return rect(0,82,1440,870);};scene.querySelector=selector=>selector===':scope > #viewer-keyboard-hint'?node:null;scene.closest=selector=>selector==='.app'?{querySelector:key=>key==='.tool-drawer'?drawer:null}:null;
 function Host(){useViewerHintPlacement(sceneElement);return null;}
 const root=createRoot({width:20,height:20});await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 const render=()=>act(async()=>root.render(strict?React.createElement(React.StrictMode,null,React.createElement(Host)):React.createElement(Host))),flush=()=>act(async()=>{for(const [key,callback]of [...frames]){frames.delete(key);callback();}}),resize=async()=>{for(const observer of observers)if(!observer.disconnected)observer.callback();await flush();};
 try{await render();await run({sceneElement,scene,node,drawer,style,frames,oldFrames,writes,observers,window,render,flush,resize,setDrawer(value){drawerRect=value;},setShown(value){shown=value;},get reads(){return reads;},async unmount(){await act(async()=>root.unmount());unmounted=true;}});}finally{if(!unmounted)await act(async()=>root.unmount());for(const[k,v]of Object.entries(previous)){if(v===undefined)delete globalThis[k];else globalThis[k]=v;}}
}
test('actual App installs geometry-only hint hook with existing scene ref',async()=>{const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');assert.ok(/import\s*\{useViewerHintPlacement\}\s*from ['"]\.\/use-viewer-hint-placement\.js['"]/.test(source),'actual App imports the React-only hook');assert.ok(/useViewerHintPlacement\(sceneElement\)/.test(source),'actual App calls it with the original exact scene ref');});
test('initial absent scene becomes mounted, native focus and live drawer resize constrain hint then restore original no-drawer style',()=>fixture(async f=>{
 assert.equal(f.observers.length,0);f.setShown(false);f.sceneElement.current=f.scene;await f.render();assert.equal(f.style.getPropertyValue('max-width'),'');assert.ok(f.observers.some(o=>o.targets.has(f.node)&&o.targets.has(f.drawer)));
 f.setShown(true);f.scene.dispatchEvent(new Event('focusin'));await f.flush();assert.equal(f.style.getPropertyValue('max-width'),'748px');
 f.setDrawer(rect(620,125,802,811));await f.resize();assert.equal(f.style.getPropertyValue('max-width'),'596px');
 f.setDrawer(rect(1422,125,0,811));await f.resize();assert.equal(f.style.getPropertyValue('max-width'),'','original CSS is restored exactly on close');
 f.setDrawer(rect(772,125,650,811));await f.resize();assert.equal(f.style.getPropertyValue('max-width'),'748px');
 f.setShown(false);f.scene.dispatchEvent(new Event('focusout'));await f.flush();assert.equal(f.style.getPropertyValue('max-width'),'');
}));
test('workspace/ref replacement and unmount deny stale RAF/observer writes; StrictMode keeps cleanup exact',()=>fixture(async f=>{
 f.sceneElement.current=f.scene;await f.render();assert.equal(f.style.getPropertyValue('max-width'),'748px');f.window.dispatchEvent(new Event('resize'));const old=f.oldFrames.at(-1);assert.equal(f.frames.size,1);
 f.sceneElement.current=null;await f.render();assert.equal(f.frames.size,0);assert.equal(f.style.getPropertyValue('max-width'),'');const count=f.writes.length,reads=f.reads;old();for(const o of f.observers)o.callback();await f.flush();assert.equal(f.writes.length,count);assert.equal(f.reads,reads);
 f.sceneElement.current=f.scene;await f.render();assert.equal(f.style.getPropertyValue('max-width'),'748px');f.window.dispatchEvent(new Event('resize'));const last=f.oldFrames.at(-1);await f.unmount();assert.equal(f.style.getPropertyValue('max-width'),'');const final=f.writes.length,finalReads=f.reads;last();for(const o of f.observers)o.callback();await f.flush();assert.equal(f.writes.length,final);assert.equal(f.reads,finalReads);assert.ok(f.observers.every(o=>o.disconnected));
},{strict:true}));

test('preexisting inline max-width and priority survive noncollision and teardown',()=>fixture(async f=>{
 f.style.setProperty('max-width','980px','important');f.sceneElement.current=f.scene;await f.render();assert.equal(f.style.getPropertyValue('max-width'),'748px');f.setDrawer(rect(1422,125,0,811));await f.resize();assert.equal(f.style.getPropertyValue('max-width'),'980px');assert.equal(f.style.getPropertyPriority('max-width'),'important');await f.unmount();assert.equal(f.style.getPropertyValue('max-width'),'980px');assert.equal(f.style.getPropertyPriority('max-width'),'important');
}));
