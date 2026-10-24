import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
const module=await import('../src/use-immersive-panel-clearance.js');
test('actual Immersive panel clearance hook is available',()=>assert.equal(typeof module.useImmersivePanelClearance,'function'));
function geometry(){
 const values=new Map([['top','10px'],['max-height','']]),priorities=new Map(),writes=[],rect={top:0,left:0,right:1440,bottom:1000,width:1440,height:1000};
 const style={getPropertyValue:key=>values.get(key)||'',getPropertyPriority:key=>priorities.get(key)||'',setProperty(key,value,priority=''){writes.push({key,value,priority});values.set(key,value);priorities.set(key,priority);},removeProperty:key=>values.delete(key)};
 const primary={getBoundingClientRect:()=>({left:8,right:459,top:8,bottom:52,width:451,height:44}),getClientRects:()=>[{}]},statusRect={left:8,right:440,top:58,bottom:99.6,width:432,height:41.6},status={getBoundingClientRect:()=>statusRect,getClientRects:()=>[{}]};
 const root={getBoundingClientRect:()=>rect,getAttribute:()=>root.layout,layout:'immersive',contains:()=>true,querySelector:selector=>selector==='.immersive-topbar'?primary:selector==='.workspace-quiet-status'?root.status:null,status};
 const node={style,isConnected:true,offsetParent:{getBoundingClientRect:()=>rect,clientTop:0,scrollTop:0},closest:()=>root,getBoundingClientRect(){const top=parseFloat(style.getPropertyValue('top'))||10,max=parseFloat(style.getPropertyValue('max-height')),auto=rect.bottom-12-top,height=Number.isFinite(max)?Math.min(auto,max):auto;return {left:52,right:337,top,bottom:top+height,width:285,height};}};
 return {node,root,statusRect,rect,values,priorities,writes};
}
async function mounted(run){
 const oldWindow=globalThis.window,oldObserver=globalThis.ResizeObserver,oldMutation=globalThis.MutationObserver,prior=globalThis.IS_REACT_ACT_ENVIRONMENT,observers=[],mutations=[],listeners=new Map(),f=geometry(),forward=[],cleanups=[];
 const view={innerHeight:1000,addEventListener:(key,fn)=>listeners.set(key,fn),removeEventListener:(key,fn)=>{if(listeners.get(key)===fn)listeners.delete(key);},getComputedStyle:node=>({top:node.style.getPropertyValue('top')||'10px',bottom:'12px'})};globalThis.window=view;globalThis.IS_REACT_ACT_ENVIRONMENT=true;f.node.ownerDocument={defaultView:view};
 globalThis.ResizeObserver=class{constructor(fn){this.fn=fn;this.targets=new Set();observers.push(this);}observe(node){this.targets.add(node);}disconnect(){this.closed=true;this.targets.clear();}};
 globalThis.MutationObserver=class{constructor(fn){this.fn=fn;mutations.push(this);}observe(target,options){this.target=target;this.options=options;}disconnect(){this.closed=true;}};
 let props={enabled:true,forwardedRef:node=>{forward.push(node);return()=>cleanups.push(node);},node:f.node},root;
 function Child({callback,node}){useLayoutEffect(()=>callback(node),[callback,node]);return null;}
 function View(){const callback=module.useImmersivePanelClearance(props.forwardedRef,{enabled:props.enabled});return React.createElement(Child,{callback,node:props.node});}
 try{const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(View)));};await render({});await run({...f,view,forward,cleanups,observers,mutations,listeners,render,unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;if(oldObserver===undefined)delete globalThis.ResizeObserver;else globalThis.ResizeObserver=oldObserver;if(oldMutation===undefined)delete globalThis.MutationObserver;else globalThis.MutationObserver=oldMutation;if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
const scoped=(name,run)=>test(name,()=>mounted(run));
scoped('actual measured primary/status clearance updates for wrapping and bounds available height',async f=>{
 assert.equal(f.values.get('top'),'107.6px');assert.equal(f.node.getBoundingClientRect().bottom,988);f.statusRect.bottom=190;f.statusRect.height=132;await act(async()=>f.observers.at(-1).fn());assert.equal(f.values.get('top'),'198px');assert.equal(f.node.getBoundingClientRect().bottom,988);f.view.innerHeight=844;f.rect.bottom=844;f.rect.height=844;await act(async()=>f.listeners.get('resize')());assert.equal(f.node.getBoundingClientRect().bottom,832);
});
scoped('Studio and disabled surfaces are unchanged; status replacement reconciles without global observation',async f=>{
 await f.render({enabled:false});assert.equal(f.values.get('top'),'10px');assert.equal(f.values.get('max-height')??'','');assert.equal(f.listeners.size,0);f.root.status=null;await f.render({enabled:true});assert.equal(f.values.get('top'),'60px');
});
scoped('React19 forwarded ref cleanup occurs exactly once without extra null and stale observers cannot write',async f=>{
 const old=f.observers.at(-1);assert.ok(f.forward[0]===f.node);await f.unmount();assert.equal(f.cleanups.length,1);assert.ok(f.cleanups[0]===f.node);assert.equal(f.forward.length,1);assert.equal(old.closed,true);assert.equal(f.listeners.size,0);const top=f.values.get('top');f.statusRect.bottom=240;old.fn();assert.equal(f.values.get('top'),top);
});
scoped('cleanup preserves external newer placement rather than restoring a stale inline value',async f=>{
 f.node.style.setProperty('top','222px');f.node.style.setProperty('max-height','321px');await f.render({enabled:false});assert.equal(f.values.get('top'),'222px');assert.equal(f.values.get('max-height'),'321px');
});
scoped('direct-root status insertion without parent render is discovered, then wrapping and removal rebind current observers',async f=>{
 const status=f.root.status;f.root.status=null;await f.render({});assert.equal(f.values.get('top'),'60px');f.root.status=status;
 for(const observer of f.mutations.filter(value=>!value.closed))observer.fn([{type:'childList',target:f.root}]);assert.equal(f.values.get('top'),'107.6px','newly mounted absolute status must be discovered without a parent render');
 const active=f.mutations.findLast(value=>!value.closed);assert.ok(active.target===f.root);assert.deepEqual(active.options,{childList:true});f.statusRect.bottom=180;f.statusRect.height=122;f.observers.at(-1).fn();assert.equal(f.values.get('top'),'188px');f.root.status=null;active.fn([{type:'childList',target:f.root}]);assert.equal(f.values.get('top'),'60px');await f.unmount();assert.equal(f.mutations.every(value=>value.closed),true);
});
scoped('unrelated root changes do not write and actual Studio layout cannot acquire an inset',async f=>{
 const active=f.mutations.at(-1),before=f.writes.length;active.fn([{type:'childList',target:{}}]);active.fn([{type:'childList',target:f.root}]);assert.equal(f.writes.length,before);f.root.layout='studio';f.statusRect.bottom=250;f.observers.at(-1).fn();assert.equal(f.writes.length,before);await f.render({});assert.equal(f.values.get('top'),'10px');assert.equal(f.listeners.size,0);
});
scoped('ref replacement restores only old panel and forwards React19 cleanup once per literal node',async f=>{
 const old=f.observers.at(-1),replacement=geometry();replacement.node.ownerDocument={defaultView:f.view};await f.render({node:replacement.node});assert.equal(f.values.get('top'),'10px');assert.equal(replacement.values.get('top'),'107.6px');assert.equal(f.cleanups.length,1);assert.ok(f.forward[1]===replacement.node);const before=replacement.writes.length;old.fn();assert.equal(replacement.writes.length,before);await f.unmount();assert.equal(f.cleanups.length,2);assert.equal(f.forward.length,2);
});
