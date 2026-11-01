import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {useViewerHintPlacement} from '../src/use-viewer-hint-placement.js';
const rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
async function fixture(run,{strict=false}={}){
 const keys=['window','ResizeObserver','MutationObserver','getComputedStyle','requestAnimationFrame','cancelAnimationFrame','IS_REACT_ACT_ENVIRONMENT'],previous=Object.fromEntries(keys.map(k=>[k,globalThis[k]])),observers=[],mutations=[],obstacles=[],frames=new Map(),oldFrames=[],writes=[],sceneElement={current:null};let railRect=null;let dockRect=null,dockPresent=false,cssBottom=12;let drainLayoutFrames=false;let id=0,reads=0,shown=true,drawerRect=rect(772,125,650,811),unmounted=false;
 class Window extends EventTarget{}const window=new Window();globalThis.window=window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.ResizeObserver=class{constructor(callback){this.callback=callback;this.targets=new Set();this.disconnected=false;observers.push(this);}observe(target){this.targets.add(target);}disconnect(){this.disconnected=true;this.targets.clear();}};
 globalThis.getComputedStyle=node=>({bottom:node.style?.getPropertyValue('bottom')||cssBottom+'px'});
 globalThis.MutationObserver=class{constructor(callback){this.callback=callback;this.disconnected=false;mutations.push(this);}observe(target,options){(this.targets??=[]).push({target,options});}disconnect(){this.disconnected=true;}};
 globalThis.requestAnimationFrame=callback=>{frames.set(++id,callback);oldFrames.push(callback);return id;};globalThis.cancelAnimationFrame=key=>frames.delete(key);
 const style={values:new Map(),getPropertyValue:k=>style.values.get(k)?.value||'',getPropertyPriority:k=>style.values.get(k)?.priority||'',setProperty(k,value,priority=''){writes.push([k,value,priority]);style.values.set(k,{value,priority});},removeProperty(k){writes.push([k,null]);style.values.delete(k);}};
 const rail={getBoundingClientRect(){return railRect??rect(0,0,0,0);},getClientRects(){return railRect?[railRect]:[];}},dock={getBoundingClientRect(){reads++;return dockRect??rect(0,0,0,0);},getClientRects(){return dockRect?.width&&dockRect?.height?[dockRect]:[];}},scene=new EventTarget(),drawer={getBoundingClientRect(){reads++;return drawerRect;},getClientRects(){return drawerRect.width?[drawerRect]:[];}},node={style,parentElement:scene,get offsetLeft(){return parseFloat(style.getPropertyValue('left'))||12;},getBoundingClientRect(){reads++;const width=Math.min(1064,parseFloat(style.getPropertyValue('max-width'))||1064),height=width<300?112:width<500?80:44,bottom=952-(parseFloat(style.getPropertyValue('bottom'))||cssBottom);return shown?rect(node.offsetLeft,bottom-height,width,height):rect(0,0,0,0);}};
 scene.isConnected=true;scene.getBoundingClientRect=()=>{reads++;return rect(0,82,1440,870);};scene.querySelectorAll=()=>obstacles;scene.querySelector=selector=>selector===':scope > #viewer-keyboard-hint'?node:null;scene.closest=selector=>selector==='.app'?{querySelector:key=>key==='.studio-toolrail'?rail:key==='.tool-drawer'?drawer:key==='.studio-bottom-dock'&&dockPresent?dock:null,querySelectorAll:()=>obstacles}:null;
 function Host(){useViewerHintPlacement(sceneElement);React.useLayoutEffect(()=>{if(drainLayoutFrames)for(const [key,callback]of [...frames]){frames.delete(key);callback();}});return null;}
 const root=createRoot({width:20,height:20});await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 const render=()=>act(async()=>root.render(strict?React.createElement(React.StrictMode,null,React.createElement(Host)):React.createElement(Host))),flush=()=>act(async()=>{for(const [key,callback]of [...frames]){frames.delete(key);callback();}}),resize=async()=>{for(const observer of observers)if(!observer.disconnected)observer.callback();await flush();};
 try{await render();await run({sceneElement,scene,node,drawer,dock,style,frames,oldFrames,writes,observers,mutations,window,render,flush,resize,setDrainLayoutFrames(value){drainLayoutFrames=value;},setObstacles(values){obstacles.splice(0,obstacles.length,...values.map(value=>({getBoundingClientRect(){reads++;return value;},getClientRects:()=>[value],matches:()=>true})));},get obstacles(){return obstacles;},async mutate(records=[{type:'childList',target:scene}]){for(const observer of mutations)if(!observer.disconnected)observer.callback(records);await flush();},setDrawer(value){drawerRect=value;},setDock(value){dockRect=value;},setRail(value){railRect=value;},setDockPresent(value){dockPresent=value;},setCssBottom(value){cssBottom=value;},setShown(value){shown=value;},get reads(){return reads;},async unmount(){await act(async()=>root.unmount());unmounted=true;}});}finally{if(!unmounted)await act(async()=>root.unmount());for(const[k,v]of Object.entries(previous)){if(v===undefined)delete globalThis[k];else globalThis[k]=v;}}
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

test('actual focused help avoids both current card and separate information panel without changing original no-drawer flow',()=>fixture(async f=>{
 f.setObstacles([rect(60,640,288,272),rect(64,865,184,44)]);f.sceneElement.current=f.scene;await f.render();assert.equal(f.style.getPropertyValue('left'),'360px');assert.equal(f.style.getPropertyValue('max-width'),'400px');
 f.setObstacles([rect(64,865,184,44)]);await f.mutate();assert.equal(f.style.getPropertyValue('left'),'260px');assert.equal(f.style.getPropertyValue('max-width'),'500px');
 f.setObstacles([]);await f.mutate();assert.equal(f.style.getPropertyValue('left'),'');assert.equal(f.style.getPropertyValue('max-width'),'748px');
 f.setDrawer(rect(1422,125,0,811));await f.resize();assert.equal(f.style.getPropertyValue('left'),'');assert.equal(f.style.getPropertyValue('max-width'),'');
}));
test('card move and information open changes are measured; exact left priority and late mutation cleanup survive retirement',()=>fixture(async f=>{
 f.style.setProperty('left','36px','important');f.setObstacles([rect(60,640,288,272)]);f.sceneElement.current=f.scene;await f.render();assert.equal(f.style.getPropertyValue('left'),'360px');
 f.setObstacles([rect(60,640,400,272),rect(64,600,184,309)]);await f.mutate([{type:'attributes',attributeName:'style',target:f.obstacles[0]},{type:'attributes',attributeName:'open',target:f.obstacles[1]}]);assert.equal(f.style.getPropertyValue('left'),'472px');assert.equal(f.style.getPropertyValue('max-width'),'288px');
 f.window.dispatchEvent(new Event('resize'));const pending=f.oldFrames.at(-1);await f.unmount();assert.equal(f.style.getPropertyValue('left'),'36px');assert.equal(f.style.getPropertyPriority('left'),'important');const count=f.writes.length,reads=f.reads;pending();for(const observer of f.mutations)observer.callback([{type:'childList',target:f.scene}]);await f.flush();assert.equal(f.writes.length,count);assert.equal(f.reads,reads);assert.ok(f.mutations.every(observer=>observer.disconnected));
}));

test('no-drawer help avoids the actual card/information rectangles but restores exact original no-obstacle flow',()=>fixture(async f=>{
 f.setDrawer(rect(1422,125,0,811));f.setObstacles([rect(60,640,288,272),rect(64,865,184,44)]);f.sceneElement.current=f.scene;await f.render();assert.equal(f.style.getPropertyValue('left'),'360px');assert.equal(f.style.getPropertyValue('max-width'),'1068px');f.setObstacles([]);await f.mutate();assert.equal(f.style.getPropertyValue('left'),'');assert.equal(f.style.getPropertyValue('max-width'),'');
}));

test('hint own style mutations do not schedule a self-sustaining placement loop',()=>fixture(async f=>{
 f.setObstacles([rect(60,640,288,272)]);f.sceneElement.current=f.scene;await f.render();await f.flush();const writes=f.writes.length;await f.mutate([{type:'attributes',attributeName:'style',target:f.node}]);assert.equal(f.frames.size,0);assert.equal(f.writes.length,writes);
}));

test('remaining right slot below240 uses readable left slot above actual information box and restores bottom',()=>fixture(async f=>{
 f.setObstacles([rect(286.109375,640,288,272.375),rect(65,865,182.109375,44)]);f.sceneElement.current=f.scene;await f.render();assert.equal(f.style.getPropertyValue('left'),'');assert.equal(f.style.getPropertyValue('max-width'),'262px');assert.equal(f.style.getPropertyValue('bottom'),'99px');const placed=f.node.getBoundingClientRect();assert.ok(placed.right<=274.109375&&placed.bottom<=853&&placed.top>=94);f.setObstacles([]);await f.mutate();assert.equal(f.style.getPropertyValue('bottom'),'');assert.equal(f.style.getPropertyValue('max-width'),'748px');
}));
test('upward free-slot fallback preserves original bottom priority and ignores retired mutation work',()=>fixture(async f=>{
 f.style.setProperty('bottom','17px','important');f.setObstacles([rect(286.109375,640,288,272.375),rect(65,865,182.109375,44)]);f.sceneElement.current=f.scene;await f.render();assert.equal(f.style.getPropertyValue('bottom'),'99px');f.setObstacles([rect(286.109375,640,288,272.375),rect(65,800,182.109375,109)]);await f.mutate([{type:'attributes',attributeName:'open',target:f.obstacles[1]}]);assert.equal(f.style.getPropertyValue('bottom'),'164px');await f.unmount();assert.equal(f.style.getPropertyValue('bottom'),'17px');assert.equal(f.style.getPropertyPriority('bottom'),'important');const writes=f.writes.length;for(const observer of f.mutations)observer.callback([{type:'childList',target:f.scene}]);await f.flush();assert.equal(f.writes.length,writes);
}));

test('no in-scene upward slot keeps prior readable-width behavior instead of hiding or escaping viewport',()=>fixture(async f=>{
 f.setObstacles([rect(286.109375,82,288,870),rect(65,82,182.109375,870)]);f.sceneElement.current=f.scene;await f.render();assert.equal(f.style.getPropertyValue('bottom'),'');assert.equal(f.style.getPropertyValue('max-width'),'748px');assert.equal(f.style.getPropertyValue('left'),'');const box=f.node.getBoundingClientRect();assert.ok(box.top>=94&&box.bottom<=952&&box.width>=240);
}));

 test('visible sibling dock clears focused help using its actual rectangle rather than percentage CSS',()=>fixture(async f=>{
  f.setDrawer(rect(1422,125,0,811));f.setCssBottom(255);f.setDockPresent(true);f.setDock(rect(60,671,1362,244));f.setObstacles([rect(1140,431,288,232)]);f.sceneElement.current=f.scene;await f.render();
  const placed=f.node.getBoundingClientRect();assert.ok(placed.bottom<=659,'help including Reset must end above actual dock with12px gap');assert.ok(placed.top>=94);assert.ok(f.observers.some(observer=>observer.targets.has(f.dock)));
  f.setDock(rect(60,600,1362,315));await f.resize();assert.ok(f.node.getBoundingClientRect().bottom<=588);
  f.setDock(null);f.setCssBottom(12);await f.resize();assert.equal(f.style.getPropertyValue('bottom'),'');assert.equal(f.style.getPropertyValue('left'),'');assert.equal(f.style.getPropertyValue('max-width'),'');
 }));

 test('late sibling dock and direct movement use exact observers; old dock callbacks cannot touch successor placement',()=>fixture(async f=>{
  f.setDrawer(rect(1422,125,0,811));f.setCssBottom(255);f.style.setProperty('bottom','255px','important');f.sceneElement.current=f.scene;await f.render();await f.flush();assert.equal(f.style.getPropertyValue('bottom'),'255px');
  f.setDock(rect(60,671,1362,244));f.setDockPresent(true);await f.render();await f.flush();assert.equal(f.style.getPropertyValue('bottom'),'293px');
  const oldMutation=f.mutations.at(-1),oldResize=f.observers.at(-1);assert.ok(oldMutation.targets.some(entry=>entry.target===f.dock&&entry.options.attributes===true));
  f.setDock(rect(60,620,1362,244));await f.mutate([{type:'attributes',attributeName:'style',target:f.dock}]);assert.equal(f.style.getPropertyValue('bottom'),'344px');
  f.window.dispatchEvent(new Event('resize'));const oldFrame=f.oldFrames.at(-1);f.setDockPresent(false);await f.render();await f.flush();assert.equal(f.style.getPropertyValue('bottom'),'255px');assert.equal(f.style.getPropertyPriority('bottom'),'important');
  const writes=f.writes.length,reads=f.reads;oldFrame();oldResize.callback();oldMutation.callback([{type:'attributes',attributeName:'hidden',target:f.dock}]);await f.flush();assert.equal(f.writes.length,writes);assert.equal(f.reads,reads);
  await f.unmount();assert.equal(f.style.getPropertyValue('bottom'),'255px');assert.equal(f.style.getPropertyPriority('bottom'),'important');
 }));
 test('hidden dock reserves no geometry and impossible upward slot preserves existing readable help',()=>fixture(async f=>{
  f.setDrawer(rect(1422,125,0,811));f.setCssBottom(255);f.setDockPresent(true);f.setDock(null);f.sceneElement.current=f.scene;await f.render();assert.equal(f.style.getPropertyValue('bottom'),'');
  f.setDock(rect(60,90,1362,825));await f.mutate([{type:'attributes',attributeName:'hidden',target:f.dock}]);assert.equal(f.style.getPropertyValue('bottom'),'');const box=f.node.getBoundingClientRect();assert.ok(box.top>=94&&box.width>=240);
 }));

for(const strict of [false,true])test(`passive same-owner reconciliation does not queue a second placement after layout RAF (strict=${strict})`,()=>fixture(async f=>{
 f.sceneElement.current=f.scene;await f.render();await f.flush();f.setDrainLayoutFrames(true);const before=f.reads;await f.render();assert.ok(f.reads>before,'every-App-layout fallback still places actual geometry');const pendingFrames=f.frames.size,reads=f.reads;await f.flush();assert.equal(f.reads,reads,'passive reconciliation must not repeat stable-owner geometry reads');assert.equal(pendingFrames,0,'passive effect must not enqueue another stable-owner placement after the layout frame');
 f.setDrawer(rect(1422,125,0,811));f.setObstacles([rect(12,870,1064,80)]);await f.render();assert.ok(f.node.getBoundingClientRect().left>=1088,'parent-only geometry change still reconciles at next layout without observer notification');assert.equal(f.frames.size,0);
}),{strict});

test('focused help avoids actual left toolrail above the reference Dock and restores on rail removal',()=>fixture(async f=>{
 f.setDrawer(rect(0,0,0,0));f.setCssBottom(350.594);f.setRail(rect(10,129,42,454));f.setDockPresent(true);f.setDock(rect(60,671.40625,1362,243.59375));f.sceneElement.current=f.scene;await f.render();
 const placed=f.node.getBoundingClientRect();assert.ok(placed.left>=64,'full guidance clears actual toolrail by12px');assert.ok(placed.bottom<=659.40625);assert.ok(placed.width>=240);
 f.setRail(null);await f.resize();assert.equal(f.style.getPropertyValue('left'),'');
}));

test('reference Dock plus information and rail permit a combined rightward and upward free slot',()=>fixture(async f=>{
 f.setDrawer(rect(0,0,0,0));f.setCssBottom(255.594);f.setRail(rect(10,129,42,454));f.setDockPresent(true);f.setDock(rect(60,671.40625,1362,243.59375));f.setObstacles([rect(1140,430.40625,288,233),rect(64,613.40625,184.109375,46)]);f.sceneElement.current=f.scene;await f.render();
 const placed=f.node.getBoundingClientRect();assert.ok(placed.left>=64);assert.ok(placed.bottom<=601.40625);assert.ok(placed.top>=94);assert.ok(placed.width>=240);
}));
