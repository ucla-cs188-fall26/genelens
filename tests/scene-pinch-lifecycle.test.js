import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url),THREE=require('three');extend(THREE);
let source=await readFile(new URL('../src/SceneInteraction.jsx',import.meta.url),'utf8');
source=source.replace(/^import .* from ['"](.+)['"];$/gm,(line,spec)=>spec.includes('StableLine')?'const Line=()=>null;':line.replace(spec,spec.startsWith('.')?new URL('../src/'+spec,import.meta.url).href:pathToFileURL(require.resolve(spec)).href));
const {code}=await transform(source,{loader:'jsx',format:'esm'});
const {default:SceneInteraction}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
class Pointer extends Event{constructor(type,data={}){const {bubbles=true,cancelable=true,...fields}=data;super(type,{cancelable,bubbles});Object.assign(this,{pointerType:'touch',button:0,buttons:type==='pointerup'?0:1,...fields});}}
test('mounted production pinch cancels unfinished selection, drains contacts and recovers after source/blur without annotations',async()=>{
 const oldWindow=globalThis.window,oldPointer=globalThis.PointerEvent,oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.window=new EventTarget();globalThis.PointerEvent=Pointer;
 const canvas=new EventTarget(),captured=new Set();Object.assign(canvas,{width:1000,height:800,style:{},dataset:{},getBoundingClientRect:()=>({left:0,top:0,width:1000,height:800}),setPointerCapture:id=>captured.add(id),hasPointerCapture:id=>captured.has(id),releasePointerCapture:id=>captured.delete(id)});
 const root=createRoot(canvas),ranges=[],views=[],barriers=[],annotations=[],controls={current:{enabled:true,target:new THREE.Vector3()}},cancelled=[];
 canvas.addEventListener('pointercancel',e=>{if(e.biolensControlCleanup)cancelled.push(e.pointerId);});
 let state={genome:'custom',chrom:'a',start:0,sequence:'A'.repeat(1000),sequenceRevision:{id:'one'}};
 const render=()=>act(async()=>root.render(React.createElement(React.Fragment,null,React.createElement('mesh',{userData:{genomicTarget:'sequence'}},React.createElement('planeGeometry',{args:[22,.6]}),React.createElement('meshBasicMaterial',{side:THREE.DoubleSide})),React.createElement(SceneInteraction,{state,view:{center:500,span:200},workspaceId:'owner',layout:'studio',sceneLevel:'sequence',controls,selectedRange:{start:10,end:12},onRange:(...args)=>ranges.push(args),onPinchView:v=>views.push(v),onGestureState:v=>barriers.push(v),onPinPlace:v=>annotations.push(v),onSketchCreate:v=>annotations.push(v),Html:()=>null}))));
 const send=(type,id,x,y=400)=>act(async()=>canvas.dispatchEvent(new Pointer(type,{pointerId:id,clientX:x,clientY:y})));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},camera:{position:[0,0,28]},size:{width:1000,height:800,top:0,left:0},frameloop:'never',dpr:1});await render();
  await send('pointerdown',1,470);await send('pointerdown',2,530);assert.equal(controls.current.enabled,false);assert.deepEqual(ranges.at(-1),[{start:10,end:12},false]);
  await send('pointermove',2,560);assert.ok(views.length);assert.ok(views.at(-1).span<200);
  await send('pointerup',2,560);const count=views.length;await send('pointermove',1,450);assert.equal(views.length,count);await send('pointerup',1,450);assert.equal(controls.current.enabled,true);assert.equal(captured.size,0);assert.deepEqual(annotations,[]);
  for(const ending of ['source','blur']){
   await send('pointerdown',3,470);await send('pointerdown',4,530);
   if(ending==='source'){state={...state,chrom:'b'};await render();}else await act(async()=>window.dispatchEvent(new Event('blur')));
   assert.equal(controls.current.enabled,true);assert.equal(captured.size,0);
   const before=views.length;await send('pointermove',3,400);await send('pointerup',3,400);await send('pointerup',4,530);assert.equal(views.length,before);
  }
  await send('pointerdown',3,470);await send('pointerdown',4,530);await send('pointermove',4,590);assert.ok(views.at(-1).span<200);await send('pointerup',3,470);await send('pointerup',4,590);
  assert.deepEqual(annotations,[]);assert.ok(cancelled.includes(1)&&cancelled.includes(2));assert.equal(barriers.filter(v=>v==='pinch').length,4);
  await act(async()=>window.dispatchEvent(new Pointer('pointerdown',{pointerId:3,clientX:1200,clientY:10})));
  const freshClick=new Pointer('click',{pointerId:3,clientX:1200,clientY:10});window.dispatchEvent(freshClick);assert.equal(freshClick.defaultPrevented,false,'reused touch ID outside canvas is not an old-contact tombstone');
 }finally{await act(async()=>root.unmount());if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;if(oldPointer===undefined)delete globalThis.PointerEvent;else globalThis.PointerEvent=oldPointer;if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
});

test('mounted custom chromosome pinch emits absolute source anchor despite stale metadata',async()=>{
 const oldWindow=globalThis.window,oldPointer=globalThis.PointerEvent,oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.window=new EventTarget();globalThis.PointerEvent=Pointer;const canvas=new EventTarget();Object.assign(canvas,{width:1000,height:800,style:{},dataset:{},getBoundingClientRect:()=>({left:0,top:0,width:1000,height:800}),setPointerCapture(){},hasPointerCapture:()=>false});const root=createRoot(canvas),views=[],controls={current:{enabled:true,target:new THREE.Vector3()}};
 const send=(type,id,x)=>act(async()=>canvas.dispatchEvent(new Pointer(type,{pointerId:id,clientX:x,clientY:400})));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},camera:{position:[0,0,28]},size:{width:1000,height:800,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(SceneInteraction,{state:{genome:'custom',chrom:'local',start:1000,sequence:'A'.repeat(200)},chromosomes:[{name:'local',size:99999}],view:{center:1100,span:200},workspaceId:'owner',sceneLevel:'chromosome',controls,onPinchView:value=>views.push(value),Html:()=>null})));
 await send('pointerdown',1,470);await send('pointerdown',2,530);await send('pointermove',1,440);await send('pointermove',2,560);assert.ok(views.length);assert.ok(Math.abs(views.at(-1).center-1100)<1e-6);assert.ok(Math.abs(views.at(-1).span-100)<1e-6);await send('pointerup',1,440);await send('pointerup',2,560);
 }finally{await act(async()=>root.unmount());if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;if(oldPointer===undefined)delete globalThis.PointerEvent;else globalThis.PointerEvent=oldPointer;if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
});

test('mounted locus strokes retain start style across color changes and later strokes reuse the new color',async()=>{
 const oldWindow=globalThis.window,oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.window=new EventTarget();
 const canvas=new EventTarget();Object.assign(canvas,{width:1000,height:800,style:{},dataset:{},getBoundingClientRect:()=>({left:0,top:0,width:1000,height:800}),setPointerCapture(){},hasPointerCapture:()=>false});
 const root=createRoot(canvas),annotations=[],controls={current:{enabled:true,target:new THREE.Vector3()}};
 let color='#123456',layout='studio',workspaceId='one';
 const render=()=>act(async()=>root.render(React.createElement(SceneInteraction,{state:{genome:'custom',chrom:'a',start:0,sequence:'A'.repeat(1000)},view:{center:500,span:200},workspaceId,layout,sceneLevel:'sequence',interactionMode:'draw',annotationColor:color,controls,selectedRange:{start:490,end:510},onSketchCreate:v=>annotations.push(v),Html:()=>null})));
 const send=(type,x)=>act(async()=>canvas.dispatchEvent(new Pointer(type,{pointerType:'mouse',pointerId:1,clientX:x,clientY:400})));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},camera:{position:[0,0,28]},size:{width:1000,height:800,top:0,left:0},frameloop:'never',dpr:1});await render();
  await send('pointerdown',480);await send('pointermove',500);color='#abcdef';await render();await send('pointermove',520);await send('pointerup',520);
  assert.deepEqual(annotations.map(a=>a.style),[{color:'#123456',width:2}]);
  layout='immersive';workspaceId='two';await render();await send('pointerdown',480);await send('pointermove',520);await send('pointerup',520);
  assert.deepEqual(annotations.map(a=>a.style),[{color:'#123456',width:2},{color:'#abcdef',width:2}]);
  await send('pointerdown',480);await send('pointermove',520);workspaceId='three';await render();await send('pointerup',520);assert.equal(annotations.length,2,'owner switch cancels unfinished stroke');
 }finally{await act(async()=>root.unmount());if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
});
