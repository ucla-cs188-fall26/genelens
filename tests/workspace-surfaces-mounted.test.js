import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useRef,useState,useImperativeHandle} from 'react';
import {createRoot} from '@react-three/fiber';
import {useWorkspaceSurfaces} from '../src/use-workspace-surfaces.js';
import {workspaceCommandSurface} from '../shared/workspace-command-surfaces.js';

function innerScrollHost(parentElement){let offset=0;const listeners=new Set();return {parentElement,reads:0,writes:0,adds:0,removes:0,listeners,addEventListener(type,listener){assert.equal(type,'scroll');this.adds++;listeners.add(listener);},removeEventListener(type,listener){assert.equal(type,'scroll');this.removes++;listeners.delete(listener);},get scrollTop(){this.reads++;return offset;},set scrollTop(value){this.writes++;offset=Math.min(this.maximum??Infinity,value);},peek:()=>offset};}

// Real hook/React lifetimes and bounded controlled scroll hosts, not native DOM
// scroll geometry, device frames, focus restoration or all scientific forms.
async function mounted(run,{initialOpen={},innerScroll=false}={}){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let root,current,props={owner:{},layout:'immersive',modal:null,valid:true,toolKey:'training'},nodes=new Map(),blocked=[];
 const Host=React.forwardRef(function Host({id,hidden},ref){const value=useRef(null);if(!value.current){let offset=0;const listeners=new Set();value.current={id,hidden,reads:0,writes:0,adds:0,removes:0,listeners,addEventListener(type,fn){assert.equal(type,'scroll');this.adds++;listeners.add(fn);},removeEventListener(type,fn){assert.equal(type,'scroll');this.removes++;listeners.delete(fn);},get scrollTop(){this.reads++;return offset;},set scrollTop(v){this.writes++;offset=Math.min(this.maximum??Infinity,v);},peek:()=>offset};if(id==='tool'&&innerScroll){value.current.child=innerScrollHost(value.current);value.current.querySelector=selector=>{assert.equal(selector,':scope > [data-ordinary-scroll-owner]');return value.current.child;};value.current.contains=child=>child===value.current.child;}}const node=value.current;node.hidden=hidden;useImperativeHandle(ref,()=>node,[]);useLayoutEffect(()=>{nodes.set(id,node);return()=>nodes.delete(id);},[]);return null;});
 function View(){const [open,setOpen]=useState({tool:true,collection:false,automatic:false,inspector:false,history:false,...initialOpen}),s=useWorkspaceSurfaces({...props,isCurrent:()=>props.valid,openStates:open,runLocalPresentation:fn=>fn(),onBlocked:reason=>blocked.push(reason)});
  useLayoutEffect(()=>{current={s,open,change:(id,value)=>s.change(id,value,open[id],next=>setOpen(old=>({...old,[id]:next}))),activate:id=>s.activate(workspaceCommandSurface(id))};});
  return React.createElement(React.Fragment,null,...Object.keys(open).map(id=>React.createElement(Host,{key:id,id,hidden:!s.visible(id,open[id]),ref:s.refs[id]})));
 }
 const render=async changes=>{Object.assign(props,changes);await act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(View))));};
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({get current(){return current;},nodes,props,blocked,render,unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

test('declared direct inner scroll owner retains offsets while outer surface remains the visibility owner',()=>mounted(async f=>{
 const outer=f.nodes.get('tool'),inner=outer.child;assert.equal(inner.listeners.size,1);assert.equal(outer.listeners.size,0);
 inner.scrollTop=173;for(const listener of inner.listeners)listener();await act(async()=>f.current.change('collection',true));inner.scrollTop=0;await act(async()=>f.current.change('tool',true));assert.equal(inner.peek(),173);assert.equal(outer.peek(),0);
 await f.render({modal:'scene-controls'});assert.equal(outer.hidden,true);inner.scrollTop=0;await f.render({modal:null});assert.equal(inner.peek(),173);await f.unmount();assert.equal(inner.listeners.size,0);
},{innerScroll:true}));

test('old inner listener and returned ref cleanup cannot detach or overwrite a replacement child',()=>mounted(async f=>{
 const outer=f.nodes.get('tool'),old=outer.child,oldListener=[...old.listeners][0],ref=f.current.s.refs.tool;const oldCleanup=ref(null);assert.equal(oldCleanup,undefined);outer.child=innerScrollHost(outer);const next=outer.child,cleanup=ref(outer);assert.equal(old.listeners.size,0);assert.equal(next.listeners.size,1);
 next.scrollTop=91;for(const listener of next.listeners)listener();const before=old.reads;oldListener();assert.equal(old.reads,before);ref(null);outer.child=innerScrollHost(outer);const last=outer.child,lastCleanup=ref(outer),lastListener=[...last.listeners][0];cleanup();assert.equal(last.listeners.size,1,'old same-outer ref cleanup must not detach the successor scroller');assert.equal(last.peek(),91);
 ref(null);ref(outer);const lastReads=last.reads;lastListener();assert.equal(last.reads,lastReads,'reattaching the identical host/child must not revive its old listener');lastCleanup();assert.equal(last.listeners.size,1,'identical-node ABA still owns a different exact listener');await f.unmount();assert.equal(last.listeners.size,0);oldListener();
},{innerScroll:true}));

test('owner retirement denies old inner reads and a non-direct declared child falls back to legacy outer',()=>mounted(async f=>{
 const outer=f.nodes.get('tool'),inner=outer.child,old=[...inner.listeners][0];await f.render({owner:{}});const reads=inner.reads;old();assert.equal(inner.reads,reads);assert.equal(inner.listeners.size,1);
 const ref=f.current.s.refs.tool;ref(null);outer.child=innerScrollHost({foreign:true});ref(outer);assert.equal(outer.child.listeners.size,0);assert.equal(outer.listeners.size,1);outer.scrollTop=37;for(const listener of outer.listeners)listener();await f.unmount();assert.equal(outer.listeners.size,0);
},{innerScroll:true}));

test('same-batch toggles use current private intent and hidden retained panel reopens without replacing tool key',()=>mounted(async f=>{
 const current=f.current;await act(async()=>{current.change('automatic',value=>!value);current.change('automatic',value=>!value);});assert.equal(f.current.open.automatic,false);assert.equal(f.nodes.get('automatic').hidden,true);
 await act(async()=>f.current.change('automatic',true));assert.equal(f.nodes.get('tool').hidden,true);await act(async()=>f.current.change('tool',value=>!value));assert.equal(f.nodes.get('tool').hidden,false);assert.equal(f.props.toolKey,'training');
}));

test('stable commits do not reattach listeners or read scroll; hide/reveal restores owned position once and persists clamp',()=>mounted(async f=>{
 const node=f.nodes.get('tool');node.scrollTop=173;for(const fn of node.listeners)fn();const counts={reads:node.reads,adds:node.adds,removes:node.removes};await f.render({});await f.render({});assert.deepEqual({reads:node.reads,adds:node.adds,removes:node.removes},counts);
 await act(async()=>f.current.change('collection',true));node.scrollTop=0;await act(async()=>f.current.change('tool',true));assert.equal(node.peek(),173);assert.equal(node.adds,counts.adds);
 await act(async()=>f.current.change('collection',true));node.scrollTop=0;node.maximum=50;await act(async()=>f.current.change('tool',true));assert.equal(node.peek(),50);await act(async()=>f.current.change('collection',true));node.maximum=500;node.scrollTop=0;await act(async()=>f.current.change('tool',true));assert.equal(node.peek(),50,'later growth does not resurrect offset before real clamp');
}));

test('modal suspend/close restores owner and cached scroll without claiming a different surface',()=>mounted(async f=>{
 const node=f.nodes.get('tool');node.scrollTop=91;for(const fn of node.listeners)fn();await f.render({modal:'scene-controls'});assert.equal(node.hidden,true);assert.equal(f.current.s.owned('tool',true),true);node.scrollTop=0;await f.render({modal:null});assert.equal(node.hidden,false);assert.equal(node.peek(),91);
}));

test('replacement/ABA and unmount retire old setters, refs and captured scroll listeners',()=>mounted(async f=>{
 const owner=f.props.owner,old=f.current,node=f.nodes.get('tool'),listener=[...node.listeners][0],oldRef=old.s.refs.tool;await f.render({owner:{}});const replacement=f.current;assert.equal(old.change('automatic',true),false);const foreign={addEventListener(){throw Error('retired ref must not attach');}};oldRef(foreign);listener();assert.equal(f.current,replacement);
 await f.render({owner});assert.equal(old.change('automatic',true),false);const latest=f.current,liveNode=f.nodes.get('tool'),captured=[...liveNode.listeners][0];await f.unmount();assert.equal(latest.change('automatic',true),false);assert.equal(liveNode.listeners.size,0);captured();assert.ok(liveNode.removes>=1);
}));

test('revoked admission cannot publish presentation or cache via retained callbacks',()=>mounted(async f=>{
 const old=f.current,node=f.nodes.get('tool'),read=node.reads;await f.render({valid:false});assert.equal(old.change('automatic',true),false);assert.equal(old.activate('workspace.open'),false);for(const listener of node.listeners)listener();assert.equal(node.reads,read);assert.equal(f.current.open.automatic,false);
}));

test('initial multiple raw flags and layout reentry have one deterministic owner, preserving explicit per-layout intent',()=>mounted(async f=>{
 await f.render({layout:'studio'});await act(async()=>{f.current.change('collection',true);f.current.change('automatic',true);f.current.change('inspector',true);});assert.equal([...f.nodes.values()].filter(node=>!node.hidden).length,4);
 await f.render({layout:'immersive'});assert.equal([...f.nodes.values()].filter(node=>!node.hidden).length,1,'entry must not project four retained raw panels');
 await act(async()=>f.current.change('automatic',true));await f.render({layout:'studio'});assert.equal([...f.nodes.values()].filter(node=>!node.hidden).length,4);
 await f.render({layout:'immersive'});assert.equal(f.nodes.get('automatic').hidden,false,'last private Immersive owner survives layout reentry');assert.equal([...f.nodes.values()].filter(node=>!node.hidden).length,1);
}));

test('first Immersive commit chooses declared priority independent of raw host order, and remembers explicit none',()=>mounted(async f=>{
 assert.deepEqual([...f.nodes.values()].filter(node=>!node.hidden).map(node=>node.id),['history']);assert.equal(f.current.open.collection,true);assert.equal(f.current.open.automatic,true);assert.equal(f.current.open.inspector,true);assert.equal(f.current.open.tool,true);
 await act(async()=>f.current.change('history',false));assert.equal([...f.nodes.values()].filter(node=>!node.hidden).length,0);await f.render({layout:'studio'});assert.equal([...f.nodes.values()].filter(node=>!node.hidden).length,4);await f.render({layout:'immersive'});assert.equal([...f.nodes.values()].filter(node=>!node.hidden).length,0,'explicit none is not replaced by arbitrary retained raw flag');
},{initialOpen:{collection:true,automatic:true,inspector:true,tool:true,history:true}}));

test('Studio default visible task can dismiss before explicit open intent without closing other independent panels',()=>mounted(async f=>{
 await f.render({layout:'studio'});assert.equal(f.nodes.get('tool').hidden,false);await act(async()=>assert.equal(f.current.s.dismiss(),true));assert.equal(f.nodes.get('tool').hidden,true);assert.equal(f.current.open.tool,true,'hide does not replace underlying selected task eligibility');await act(async()=>f.current.activate('models.open'));assert.equal(f.nodes.get('tool').hidden,false);
}));

test('late portal attachment after the last parent commit restores current cached scroll without another render',()=>mounted(async f=>{
 const original=f.nodes.get('tool');original.scrollTop=127;for(const listener of original.listeners)listener();
 const ref=f.current.s.refs.tool;ref(null);
 const listeners=new Set();let offset=0;
 const portal={hidden:false,addEventListener(type,fn){listeners.add(fn);},removeEventListener(type,fn){listeners.delete(fn);},get scrollTop(){return offset;},set scrollTop(value){offset=value;}};
 const cleanup=ref(portal);
 assert.equal(offset,127,'a separately committed Html portal cannot wait for unrelated parent work');
 assert.equal(listeners.size,1);offset=63;for(const listener of listeners)listener();cleanup?.();assert.equal(listeners.size,0);
 const successor={...portal};Object.defineProperty(successor,'scrollTop',{get:()=>offset,set:value=>{offset=value;}});offset=0;ref(successor);assert.equal(offset,63);
 cleanup?.();assert.equal(listeners.size,1,'retained old cleanup cannot detach the current portal');
}));
