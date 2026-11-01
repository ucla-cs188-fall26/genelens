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
test('mounted scene recovers when the browser has retired the final pinch capture',async()=>{
 const saved={window:globalThis.window,pointer:globalThis.PointerEvent,act:globalThis.IS_REACT_ACT_ENVIRONMENT};globalThis.window=new EventTarget();globalThis.PointerEvent=Pointer;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas=new EventTarget(),captured=new Set(),views=[];let retired=false;
 Object.assign(canvas,{width:1000,height:800,style:{},dataset:{},getBoundingClientRect:()=>({left:0,top:0,width:1000,height:800}),setPointerCapture:id=>captured.add(id),hasPointerCapture:id=>captured.has(id),releasePointerCapture:id=>{captured.delete(id);if(retired){retired=false;throw new DOMException('Pointer already retired','NotFoundError');}}});
 const root=createRoot(canvas),controls={current:{enabled:true,target:new THREE.Vector3()}},send=(type,id,x)=>act(async()=>canvas.dispatchEvent(new Pointer(type,{pointerId:id,clientX:x,clientY:400})));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},camera:{position:[0,0,28]},size:{width:1000,height:800,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(SceneInteraction,{state:{genome:'custom',chrom:'fixture',start:0,sequence:'A'.repeat(1000)},view:{center:500,span:200},workspaceId:'owner',controls,onPinchView:view=>views.push(view),Html:()=>null})));
  await send('pointerdown',1,470);await send('pointerdown',2,530);await send('pointerup',2,530);retired=true;await send('pointerup',1,470);
  assert.equal(controls.current.enabled,true);assert.equal(captured.size,0);
  await send('pointerdown',3,470);await send('pointerdown',4,530);await send('pointermove',4,570);assert.ok(views.length);await send('pointerup',3,470);await send('pointerup',4,570);assert.equal(controls.current.enabled,true);
 }finally{await act(async()=>root.unmount());for(const [key,value]of [['window',saved.window],['PointerEvent',saved.pointer],['IS_REACT_ACT_ENVIRONMENT',saved.act]]){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
});
