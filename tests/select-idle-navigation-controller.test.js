// Actual SceneInteraction hooks/listeners + three-stdlib OrbitControls. The
// small event bridge models DOM capture/document ordering; native parity is in
// v4-cross-geometry-selection. ALL UNRUN by author.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {act} from 'react';
import {OrbitControls} from 'three-stdlib';
import {PINCH_CONTROL_CLEANUP} from '../shared/genomic-pinch.js';
import {mountedHighlight} from './helpers/highlight-controller.js';
const scene=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8');
const endSource=scene.match(/onEnd=\{([\s\S]*?)\}\s*enabled=\{/)[1],enabledSource=scene.match(/enabled=\{(\[[^\n]+includes\(props.interactionMode\))\}/)[1];
async function realControls(f,run){
 const doc=new EventTarget();f.canvas.ownerDocument=doc;
 const controls=new OrbitControls(f.camera,f.canvas);f.controls.current=controls;
 controls.enabled=Function('props',`return ${enabledSource};`)({interactionMode:'select'});controls.enableDamping=false;controls.enableZoom=false;
 const cameraGesture={current:false},poses=[];
 const onEnd=Function('cameraGesture','controls','props','PINCH_CONTROL_CLEANUP',`return (${endSource});`)(cameraGesture,f.controls,{interactionMode:'select',onCameraChange:pose=>poses.push(pose)},PINCH_CONTROL_CLEANUP);
 controls.addEventListener('start',()=>{cameraGesture.current=true;});controls.addEventListener('end',onEnd);
 const event=async(type,x,y,fields={})=>act(async()=>{
  const e=new PointerEvent(type,{...f.clientPoint(x,y),...fields});
  if(type==='pointerup'||type==='pointermove')window.dispatchEvent(new PointerEvent(type,{...f.clientPoint(x,y),...fields}));
  f.canvas.dispatchEvent(e);if(!e.defaultPrevented&&(type==='pointermove'||type==='pointerup'))doc.dispatchEvent(new PointerEvent(type,{...f.clientPoint(x,y),...fields}));
 });
 try{await run({controls,event,poses,cameraGesture});}finally{controls.dispose();}
}
test('select mode delegates blank drag to real controls but exact DNA owns its full drag and release',()=>mountedHighlight(async f=>realControls(f,async c=>{
 const original=f.camera.position.toArray();assert.equal(c.controls.enabled,true);
 await c.event('pointerdown',0,0);assert.equal(c.controls.enabled,false);assert.equal(c.cameraGesture.current,false);await c.event('pointermove',3,4);await c.event('pointerup',3,4,{buttons:0});assert.equal(c.controls.enabled,true);assert.deepEqual(f.camera.position.toArray(),original);assert.deepEqual(c.poses,[]);
 await c.event('pointerdown',0,5);assert.equal(c.cameraGesture.current,true);await c.event('pointermove',3,5);await c.event('pointerup',3,5,{buttons:0});assert.notDeepEqual(f.camera.position.toArray(),original);assert.equal(c.poses.length,1);assert.deepEqual(c.poses[0].position,f.camera.position.toArray());assert.equal(c.cameraGesture.current,false);
}),{level:'sequence',interactionMode:'select'}));
test('delegated select contacts retire on blur, source ownership change and pointer cancellation without publishing completed pose',async()=>{
 for(const ending of ['blur','workspace','pointercancel','lostpointercapture'])await mountedHighlight(async f=>realControls(f,async c=>{
  await c.event('pointerdown',0,5);await c.event('pointermove',2,5);assert.equal(c.cameraGesture.current,true);
  if(ending==='blur')await act(async()=>window.dispatchEvent(new Event('blur')));
  else if(ending==='workspace')await f.transition({workspaceId:'other'});
  else await c.event(ending,2,5,{buttons:0});
  assert.equal(c.cameraGesture.current,false,ending);assert.equal(c.controls.enabled,true,ending);assert.deepEqual(c.poses,[],ending);
  const cancelled=f.camera.position.toArray();await c.event('pointermove',4,5);assert.deepEqual(f.camera.position.toArray(),cancelled,'Retired original contact has no controls listener');
  await c.event('pointerdown',0,5,{pointerId:2});await c.event('pointermove',2,5,{pointerId:2});await c.event('pointerup',2,5,{pointerId:2,buttons:0});assert.equal(c.poses.length,1,'A fresh completed navigation remains available');
 }),{level:'sequence',interactionMode:'select'});
});
