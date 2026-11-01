import {createRequire} from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React,{act,useState,useLayoutEffect,Suspense,startTransition} from 'react';
import {jsx} from 'react/jsx-runtime';
import {createRoot,extend} from '@react-three/fiber';
import {Mesh} from 'three';
extend({Mesh});

// Test-only experiment. No production scene or event manager is replaced.
const installed=fs.readFileSync(createRequire(import.meta.url).resolve('@react-three/fiber/dist/react-three-fiber.esm.js'),'utf8');
const prefix='  useIsomorphicLayoutEffect(() => {',start=installed.indexOf(prefix),end=installed.indexOf('\n  });',start);
assert.ok(start>=0&&end>start,'Installed Canvas layout bridge extraction must remain exact');
assert.equal(installed.indexOf(prefix,start+prefix.length),-1,'Review changed Canvas before using this fixture');
const body=installed.slice(start+prefix.length,end);
assert.match(body,/root\.current\.render/);
const canvasEffect=new Function('environment',`const {canvasRef,containerRect,root,createRoot,gl,scene,events,shadows,linear,flat,legacy,orthographic,frameloop,dpr,performance,raycaster,camera,pointerMissed,rootState,eventTarget,eventPrefix,onCreated,setError,setBlock,Bridge,ErrorBoundary,React,Block,children,waitFor,jsx}=environment;${body}`);
async function mountedRoot(){const canvas={width:10,height:10},root=createRoot(canvas),gl={domElement:canvas,render(){},setSize(){},setPixelRatio(){}};await root.configure({gl,size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});return {root,canvas,gl};}

test('installed Canvas forwarding effect calls real root.render for each unrelated outer commit; stable children avoid those forwards',async()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 for(const mode of ['installed-effect','stable-scene']){
  const scene=await mountedRoot(),outer=await mountedRoot();let refresh,publish,forwards=0,sceneBodies=0;
  function Scene(){const [snapshot,setSnapshot]=useState('initial');publish=setSnapshot;sceneBodies++;return null;}
  const children=jsx(Scene,{}),rootRef={current:{configure:options=>scene.root.configure(options),get ready(){return scene.root.ready;},render(element){forwards++;return scene.root.render(element);}}};
  const environment={canvasRef:{current:scene.canvas},containerRect:{width:10,height:10,top:0,left:0},root:rootRef,createRoot,gl:scene.gl,frameloop:'never',dpr:1,rootState:{current:null},eventTarget:()=>null,pointerMissed:()=>{},setError:error=>{throw error;},Bridge:React.Fragment,ErrorBoundary:({children})=>children,React,Block:()=>null,children,waitFor:()=>{throw Error('Unexpected pending renderer');},jsx};
  function Outer(){const [,tick]=useState(0);refresh=()=>tick(x=>x+1);useLayoutEffect(()=>{if(mode==='installed-effect')canvasEffect(environment);else if(!forwards)rootRef.current.render(children);});return null;}
  try{await act(async()=>outer.root.render(jsx(Outer,{})));assert.equal(forwards,1);const before=sceneBodies;
   for(let i=0;i<6;i++)await act(async()=>refresh());
   assert.equal(forwards,mode==='installed-effect'?7:1);
   // Exact same children may bail out even while the root forwarding still runs.
   assert.ok(sceneBodies>=before);
   await act(async()=>publish('required-new-source'));assert.ok(sceneBodies>before);assert.equal(forwards,mode==='installed-effect'?7:1);
  }finally{await act(async()=>{outer.root.unmount();scene.root.unmount();});}
 }
});

test('actual Fiber state transition suspended on optional ready data cannot overwrite a newer urgent source/selection',async()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;const scene=await mountedRoot();let publish,committed=null,resolve,blocked=true,store,lastHit;const wait=new Promise(r=>resolve=r);
 function Visible({snapshot}){if(snapshot.ready==='old-ready'&&blocked)throw wait;useLayoutEffect(()=>{committed=snapshot;},[snapshot]);return jsx('mesh',{name:'target',userData:{owner:snapshot.owner,sequence:snapshot.sequence,revision:snapshot.revision,selection:snapshot.selection},onClick:()=>{lastHit=snapshot;}});}
 function Scene(){const [snapshot,setSnapshot]=useState({owner:'A',sequence:'ACGT',revision:'a',selection:[0,1],ready:null});publish=setSnapshot;return jsx(Suspense,{fallback:null,children:jsx(Visible,{snapshot})});}
 try{await act(async()=>{store=scene.root.render(jsx(Scene,{}));});const a=committed;
  await act(async()=>startTransition(()=>publish({...a,ready:'old-ready'})));assert.equal(committed,a);
  const urgent={owner:'B',sequence:'TGCA',revision:'b',selection:[2,3],ready:null};await act(async()=>publish(urgent));assert.equal(committed,urgent);
  const target=store.getState().scene.getObjectByName('target');assert.deepEqual(target.userData,{owner:'B',sequence:'TGCA',revision:'b',selection:[2,3]});target.__r3f.handlers.onClick({});assert.equal(lastHit,urgent,'actual host handler binds the urgent source after commit');
  blocked=false;await act(async()=>resolve());assert.equal(committed,urgent,'older deferred source cannot reappear after urgent replacement');target.__r3f.handlers.onClick({});assert.equal(lastHit,urgent);
  const ready={...urgent,ready:'new-ready'};await act(async()=>startTransition(()=>publish(ready)));assert.equal(committed,ready);
 }finally{await act(async()=>scene.root.unmount());}
});
