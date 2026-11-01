import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useInsertionEffect,useRef,useMemo} from 'react';
import {readFile} from 'node:fs/promises';
import {createRoot} from '@react-three/fiber';
import {useWorkspaceViewerNavigation} from '../src/use-workspace-viewer-navigation.js';
import {useViewportWheel} from '../src/use-viewport-wheel.js';
import {createWheelGestureSession} from '../shared/navigation-wheel.js';

async function fixture(run){
 const saved={raf:globalThis.requestAnimationFrame,caf:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 const frames=new Map(),applied=[],session=createWheelGestureSession();let serial=0,bridge,props={owner:{},wheelSessionOwner:{},canvas:{},level:'genome',view:{center:500,span:100}};
 const element=new EventTarget();Object.assign(element,{clientWidth:1000,clientHeight:800,closest:()=>null,ownerDocument:{activeElement:null}});
 const preferences={owner:{},profile:'mouse',direction:'system',session,current:()=>true};
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.requestAnimationFrame=fn=>{frames.set(++serial,fn);return serial;};globalThis.cancelAnimationFrame=id=>frames.delete(id);
 const root=createRoot({width:20,height:20}),elementRef={current:element};
 function Harness(p){
  const current=useRef(null);useInsertionEffect(()=>{current.current=p.owner;return()=>{if(current.current===p.owner)current.current=null;};},[p.owner]);
  bridge=useWorkspaceViewerNavigation({...p,elementRef,pointerRef:{current:null},isCurrent:()=>current.current===p.owner,enabled:true,blocked:false,state:{genome:'custom',chrom:'fixture',start:0,sequence:'A'.repeat(10000)},range:null,selected:null,chromosomes:[],preferences,runLocalPresentation:fn=>fn(),applyView:next=>applied.push(next),resetView(){}});
  useLayoutEffect(()=>bridge.registerProjection(()=>[{coordinate:450,x:-1},{coordinate:550,x:1}],p.owner,()=>500,{center:p.view.center,span:p.view.span,level:p.level},null,null,p.canvas),[bridge.registerProjection,p.owner,p.canvas,p.view,p.level]);
  useViewportWheel({workspaceId:'workspace',sceneElement:elementRef,zoomHandler:{current:null},zoom(){},viewTimer:{current:null},viewFrame:{current:null},bridge});return null;
 }
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness,props)));};
 const wheel=time=>{const e=new Event('wheel',{cancelable:true});for(const [key,value]of Object.entries({deltaX:0,deltaY:-20,deltaMode:0,timeStamp:time}))Object.defineProperty(e,key,{value});element.dispatchEvent(e);return e;};
 const flush=async()=>{const work=[...frames.values()];frames.clear();await act(async()=>work.forEach(fn=>fn()));};
 try{await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({render,wheel,flush,applied,frames,preferences,session,get bridge(){return bridge;},get props(){return props;}});}
 finally{await act(async()=>root.unmount());for(const [key,value]of [['requestAnimationFrame',saved.raf],['cancelAnimationFrame',saved.caf],['IS_REACT_ACT_ENVIRONMENT',saved.act]]){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}

test('same actual canvas wheel transaction survives atlas to chromosome semantic owner change without an idle gap',()=>fixture(async f=>{
 f.wheel(1);await f.flush();assert.equal(f.applied.length,1);const originalSession=f.bridge.wheelContext.sessionOwner;
 await f.render({owner:{},level:'chromosome'});
 for(let time=51;time<=2001;time+=50){f.wheel(time);await f.flush();}
 assert.equal(f.applied.length,41,'all40 continuous chromosome events must remain usable');
 assert.equal(f.bridge.wheelContext.sessionOwner,originalSession);
}));

test('semantic owner change still cancels queued old view even while physical wheel owner survives',()=>fixture(async f=>{
 f.wheel(1);assert.equal(f.frames.size,1);await f.render({owner:{},level:'chromosome'});await f.flush();assert.equal(f.applied.length,0);
 f.wheel(51);await f.flush();assert.equal(f.applied.length,1);
}));

test('different physical canvas or actor workspace history scope keeps original momentum quarantine including ABA',()=>fixture(async f=>{
 f.wheel(1);await f.flush();const oldScope=f.props.wheelSessionOwner,oldCanvas=f.props.canvas,first=f.bridge.wheelContext.sessionOwner;
 for(const patch of [{canvas:{}},{canvas:oldCanvas},{wheelSessionOwner:{}},{wheelSessionOwner:oldScope}]){
  await f.render({...patch,owner:{}});assert.notEqual(f.bridge.wheelContext.sessionOwner,first);
  const before=f.applied.length;f.wheel(51);await f.flush();assert.equal(f.applied.length,before,'a retired physical owner cannot resume by ABA');
 }
 f.wheel(300);await f.flush();assert.equal(f.applied.length,2,'new physical scope resumes after original idle');
}));

test('native panel momentum and changed preferences remain shielded through dense wheel events',()=>fixture(async f=>{
 f.session.noteNative({deltaX:0,deltaY:20,timeStamp:1},f.preferences,{});
 for(let time=51;time<=2001;time+=50){assert.equal(f.wheel(time).defaultPrevented,true);await f.flush();}
 assert.equal(f.applied.length,0);f.wheel(2200);await f.flush();assert.equal(f.applied.length,1);
 f.preferences.owner={};f.wheel(2250);await f.flush();assert.equal(f.applied.length,1);f.wheel(2450);await f.flush();assert.equal(f.applied.length,2);
}));

// Execute the actual App memo expression, rather than duplicating its key list.
test('actual App wheel scope preserves semantic source transitions but retires actor workspace authentication and history',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),match=source.match(/const viewerWheelSessionOwner=(useMemo\(.*?\));/);assert.ok(match);
 const read=new Function('useMemo','values',`const {commandActor,commandWorkspace,commandSession,authPhase,historyIndex,commandGeneration,state}=values;return ${match[1]};`);
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot({width:20,height:20});let token,values={commandActor:'A',commandWorkspace:'workspace',commandSession:{},authPhase:'verified',historyIndex:null,commandGeneration:1,state:{chrom:'chr1',sequence:'A'}};
 function Probe(){token=read(useMemo,values);return null;}
 const render=async patch=>{values={...values,...patch};await act(async()=>root.render(React.createElement(Probe)));};
 try{await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});const original=token;
  await render({commandGeneration:2,state:{chrom:'chr11',sequence:'C'}});assert.equal(token,original);
  for(const patch of [{commandActor:'B'},{commandActor:'A'},{commandWorkspace:'other'},{commandWorkspace:'workspace'},{commandSession:{}},{authPhase:'pending'},{authPhase:'verified'},{historyIndex:2},{historyIndex:null}]){const old=token;await render(patch);assert.notEqual(token,old);assert.notEqual(token,original);}
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
