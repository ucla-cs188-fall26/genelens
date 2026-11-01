import {test} from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useInsertionEffect,useLayoutEffect,useRef,useState} from 'react';
import {createRoot,useThree} from '@react-three/fiber';
import {useTrackNavigation} from '../src/use-track-navigation.js';
import {NavigationPreferencesContext,NavigationViewAdmissionContext} from '../src/navigation-preferences.js';
import {Vector3} from 'three';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
import {createWorkspaceViewCommands} from '../src/workspace-view-commands.js';
import {useWorkspaceViewerNavigation} from '../src/use-workspace-viewer-navigation.js';
import {useViewportWheel} from '../src/use-viewport-wheel.js';
import {createWheelGestureSession} from '../shared/navigation-wheel.js';
const projectionURL=await actualJsxCompiler()(new URL('../src/ViewerProjection.jsx',import.meta.url));
const {default:ViewerProjection}=await import(projectionURL);
async function fixture(run,{tracks=false}={}){
 const old={raf:globalThis.requestAnimationFrame,caf:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT},frames=new Map();let serial=0,observed,props={owner:{},enabled:true,blocked:false};
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.requestAnimationFrame=fn=>{frames.set(++serial,fn);return serial;};globalThis.cancelAnimationFrame=id=>frames.delete(id);
 const canvas=new EventTarget();Object.assign(canvas,{width:1000,height:800,style:{},getBoundingClientRect:()=>({left:0,top:0,width:1000,height:800})});
 const element=new EventTarget(),svg={getBoundingClientRect:()=>({left:0,top:0,width:1000,height:800}),contains:()=>true};Object.assign(element,{clientWidth:1000,clientHeight:800,closest:()=>null,getBoundingClientRect:()=>({left:0,top:0,width:1000,height:800}),querySelector:()=>svg});
 const state={genome:'custom',chrom:'working',start:0,end:1000,sequence:'A'.repeat(1000),reference:'A'.repeat(1000),view:{center:500,span:100,rotation:0,sceneLevel:'sequence'}},work={id:'work',owner:'actor',state,revision:0,events:[]},workRef={current:work},statusIdentity={current:{userId:'actor'}},loadGeneration={current:0},viewRef={current:state.view},viewFrame={current:null},viewTimer={current:null},viewDirty={current:false},samples={current:[]},elementRef={current:element},controls={current:{target:new Vector3()}},actions=[];
 const preferences={owner:{},profile:'mouse',direction:'system',session:createWheelGestureSession(),current:()=>true},physical={};
 const root=createRoot(canvas);
 function CanvasWheel({bridge}){useViewportWheel({sceneElement:elementRef,viewTimer,viewFrame,zoomHandler:{current:null},bridge});return null;}
 function TrackProbe({owner,isCurrent,view,commands}){useTrackNavigation({elementRef,owner,isCurrent,view,state,range:null,onNavigateView:commands.pinchView});return null;}
 function Harness(p){
  const {camera}=useThree();
  const [view,setView]=useState(state.view),committed=useRef(null);useInsertionEffect(()=>{committed.current=p.owner;return()=>{if(committed.current===p.owner)committed.current=null;};},[p.owner]);
  const commands=createWorkspaceViewCommands({work,user:{id:'actor'},workRef,statusIdentity,loadGeneration,readCommittedDraftAcceptance:()=>({historyIndex:null}),historyIndex:null,readOnlyProject:false,state,shownView:view,range:null,selected:null,chromosomes:[],viewRef,viewFrame,viewTimer,viewDirty,gestureSamples:samples,navigationPreviewRef:{current:null},setPresentation(){},setView,setReplayView(){},action:async(...args)=>actions.push(args),navigate(){},fail:assert.fail});
  const bridge=useWorkspaceViewerNavigation({owner:p.owner,wheelSessionOwner:physical,elementRef,pointerRef:{current:null},isCurrent:()=>committed.current===p.owner,enabled:p.enabled,blocked:p.blocked,view,state,range:null,selected:null,chromosomes:[],level:'sequence',runLocalPresentation:()=>{throw Error('Wheel must not use pointer gesture barrier');},preferences,applyView:commands.pinchView,applyPanView:(next,options)=>commands.pinchView(next,{...options,preserveSceneLevel:true}),resetView(){}});
  useLayoutEffect(()=>{observed={view,bridge,camera,commands};});
  const input=tracks?React.createElement(NavigationPreferencesContext.Provider,{value:preferences},React.createElement(NavigationViewAdmissionContext.Provider,{value:bridge.wheelContext},React.createElement(TrackProbe,{owner:p.owner,isCurrent:()=>committed.current===p.owner,view,commands}))):React.createElement(CanvasWheel,{bridge});
  return React.createElement(React.Fragment,null,React.createElement(ViewerProjection,{register:bridge.registerProjection,owner:p.owner,view,state,strand:'+',level:'sequence',chromosomes:[],controls}),input);
 }
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness,props)));};
 const wheel=(time,delta=-20)=>{const event=new Event('wheel',{cancelable:true});for(const[key,value]of Object.entries({deltaX:0,deltaY:delta,deltaMode:0,timeStamp:time,clientX:500,clientY:400}))Object.defineProperty(event,key,{value});element.dispatchEvent(event);return event;};
 const flush=async()=>{const queued=[...frames.values()];frames.clear();await act(async()=>queued.forEach(fn=>fn()));};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},camera:{position:[0,0,28]},size:{width:1000,height:800,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({wheel,flush,render,frames,viewFrame,actions,canvas,get observed(){return observed;}});}
 finally{clearTimeout(viewTimer.current);if(viewFrame.current)frames.delete(viewFrame.current);await act(async()=>root.unmount());for(const[key,value]of [['requestAnimationFrame',old.raf],['cancelAnimationFrame',old.caf],['IS_REACT_ACT_ENVIRONMENT',old.act]]){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}
test('actual viewer bridge and original App view commands publish each wheel RAF without another App RAF',()=>fixture(async f=>{
 const canvas=f.canvas;assert.equal(f.wheel(1).defaultPrevented,true);await f.flush();assert.equal(f.frames.size,0,'wheel RAF already coalesced; original App must not queue a second one');assert.equal(f.viewFrame.current,null);assert.ok(f.observed.view.span<100);
 const previous=f.observed.view.span;f.wheel(2);await f.flush();assert.equal(f.frames.size,0);assert.ok(f.observed.view.span<previous);assert.equal(f.canvas,canvas);assert.equal(f.actions.length,0);
}));
test('actual bridge retires queued old wheel owner and keeps modal block despite available current projection',()=>fixture(async f=>{
 f.wheel(1);await f.render({owner:{}});await f.flush();assert.equal(f.observed.view.span,100);await f.render({blocked:true});f.wheel(2);await f.flush();assert.equal(f.observed.view.span,100);
}));

test('actual tracks adapter and original App view commands do not add an App RAF after their wheel RAF',()=>fixture(async f=>{
 f.wheel(1);await f.flush();assert.equal(f.frames.size,0);assert.equal(f.viewFrame.current,null);assert.ok(f.observed.view.span<100);assert.equal(f.actions.length,0);
},{tracks:true}));
test('actual camera projection changes still retire old queued wheel work',()=>fixture(async f=>{
 f.wheel(1);f.observed.camera.position.x+=1;f.observed.camera.updateMatrixWorld();await f.flush();assert.equal(f.observed.view.span,100);
}));
test('an independent current window command still retires the queued wheel',()=>fixture(async f=>{
 f.wheel(1);await act(async()=>f.observed.commands.updateView({center:600},{frameCoalesced:true}));await f.flush();assert.equal(f.observed.view.center,600);assert.equal(f.observed.view.span,100);
}));
