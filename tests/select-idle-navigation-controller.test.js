// Actual SceneInteraction hooks/listeners + three-stdlib OrbitControls. The
// small event bridge models DOM capture/document ordering; native parity is in
// v4-cross-geometry-selection. ALL UNRUN by author.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {act} from 'react';
import {OrbitControls} from 'three-stdlib';
import {Mesh,BoxGeometry,MeshBasicMaterial} from 'three';
import {PINCH_CONTROL_CLEANUP} from '../shared/genomic-pinch.js';
import {cameraGesturePose,sameCameraGesturePose} from '../shared/camera-gesture-pose.js';
import {mountedHighlight} from './helpers/highlight-controller.js';
const scene=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8');
const interaction=await readFile(new URL('../src/SceneInteraction.jsx',import.meta.url),'utf8');
const geometryGate=interaction.match(/if\((!captured&&\["orbit","inspect","select",undefined\]\.includes\(data\.interactionMode\)&&!geometryHit)\)return null;/)?.[1];assert.ok(geometryGate,'Actual initial-pick geometry gate');
test('actual geometry gate restricts idle initial picks, not captured selection or explicit annotation placement',()=>{
 const rejects=Function('captured','data','geometryHit',`return ${geometryGate};`);
 for(const mode of ['orbit','inspect','select',undefined]){assert.equal(rejects(false,{interactionMode:mode},null),true);assert.equal(rejects(false,{interactionMode:mode},{object:{}}),false);assert.equal(rejects(true,{interactionMode:mode},null),false);}
 for(const mode of ['highlight','pin','text','draw'])assert.equal(rejects(false,{interactionMode:mode},null),false);
});
const startSource=scene.match(/onStart=\{([\s\S]*?)\}\s*onChange=\{/)[1],endSource=scene.match(/onEnd=\{([\s\S]*?)\}\s*enabled=\{/)[1],enabledSource=scene.match(/enabled=\{(\[[^\n]+includes\(props.interactionMode\))\}/)[1];
function visibleDNA(f){const mesh=new Mesh(new BoxGeometry(1,.5,.5),new MeshBasicMaterial());mesh.userData.genomicTarget='sequence';f.scene.add(mesh);return mesh;}
async function realControls(f,run,mode='select'){
 const doc=new EventTarget();f.canvas.ownerDocument=doc;
 Object.defineProperties(f.canvas,{clientWidth:{configurable:true,get:()=>f.canvas.getBoundingClientRect().width},clientHeight:{configurable:true,get:()=>f.canvas.getBoundingClientRect().height}});
 const controls=new OrbitControls(f.camera,f.canvas);f.controls.current=controls;
 controls.enabled=Function('props',`return ${enabledSource};`)({interactionMode:mode});controls.enableDamping=false;controls.enableZoom=false;
 const cameraGesture={current:false},cameraGestureOrigin={current:null},poses=[],props={interactionMode:mode,onCameraChange:pose=>poses.push(pose)};
 const actualHandler=source=>Function('cameraGesture','cameraGestureOrigin','controls','props','PINCH_CONTROL_CLEANUP','cameraGesturePose','sameCameraGesturePose',`return (${source});`)(cameraGesture,cameraGestureOrigin,f.controls,props,PINCH_CONTROL_CLEANUP,cameraGesturePose,sameCameraGesturePose);
 controls.addEventListener('start',actualHandler(startSource));controls.addEventListener('end',actualHandler(endSource));
 const event=async(type,x,y,fields={})=>act(async()=>{
  const e=new PointerEvent(type,{...f.clientPoint(x,y),...fields});
  if(type==='pointerup'||type==='pointermove')window.dispatchEvent(new PointerEvent(type,{...f.clientPoint(x,y),...fields}));
  f.canvas.dispatchEvent(e);if(!e.defaultPrevented&&(type==='pointermove'||type==='pointerup'))doc.dispatchEvent(new PointerEvent(type,{...f.clientPoint(x,y),...fields}));
 });
 try{await run({controls,event,poses,cameraGesture});assert.ok(poses.every(pose=>[pose.position,pose.target].every(vector=>vector.length===3&&vector.every(Number.isFinite))),'real controls must publish finite physical poses');}finally{controls.dispose();}
}
test('select mode delegates blank drag to real controls but exact DNA owns its full drag and release',()=>mountedHighlight(async f=>realControls(f,async c=>{
 visibleDNA(f);
 const original=f.camera.position.toArray();assert.equal(c.controls.enabled,true);
 await c.event('pointerdown',0,0);assert.equal(c.controls.enabled,false);assert.equal(c.cameraGesture.current,false);await c.event('pointermove',3,4);await c.event('pointerup',3,4,{buttons:0});assert.equal(c.controls.enabled,true);assert.deepEqual(f.camera.position.toArray(),original);assert.deepEqual(c.poses,[]);
 await c.event('pointerdown',0,5);assert.equal(c.cameraGesture.current,true);await c.event('pointermove',3,5);await c.event('pointerup',3,5,{buttons:0});assert.notDeepEqual(f.camera.position.toArray(),original);assert.equal(c.poses.length,1);assert.deepEqual(c.poses[0].position,f.camera.position.toArray());assert.equal(c.cameraGesture.current,false);
}),{level:'sequence',interactionMode:'select'}));

test('ordinary modes delegate near-band empty space but visible DNA captures and continues outside geometry',async()=>{
 for(const mode of ['orbit','inspect','select',undefined]){
  const ranges=[];
  await mountedHighlight(async f=>realControls(f,async c=>{
   const original=f.camera.position.toArray();
   // This blank ray is inside the former mathematical |y|<=2.1 band.
   await c.event('pointerdown',0,1);assert.equal(c.controls.enabled,true);assert.equal(c.cameraGesture.current,true);assert.equal(f.captured,0);assert.deepEqual(ranges,[]);
   await c.event('pointermove',2,1);await c.event('pointerup',2,1,{buttons:0});assert.notDeepEqual(f.camera.position.toArray(),original);assert.equal(c.poses.length,1);assert.deepEqual(ranges,[]);
   // Restore the real camera for independent geometry hit testing, not a fake hit.
   f.camera.position.fromArray(original);f.camera.lookAt(0,0,0);c.controls.target.set(0,0,0);c.controls.update();
   const mesh=visibleDNA(f);mesh.visible=false;
   await c.event('pointerdown',0,0);assert.equal(c.controls.enabled,true);assert.equal(f.captured,0);await c.event('pointerup',0,0,{buttons:0});
   mesh.visible=true;const pose=f.camera.position.toArray(),before=c.poses.length;
   await c.event('pointerdown',0,0);assert.equal(c.controls.enabled,false);assert.equal(f.captured,1);assert.ok(ranges.length>0);
   await c.event('pointermove',4,1);await c.event('pointerup',4,1,{buttons:0});assert.equal(c.controls.enabled,true);assert.equal(f.captured,0);assert.deepEqual(f.camera.position.toArray(),pose);assert.equal(c.poses.length,before);
   assert.equal(ranges.at(-1).final,true);assert.ok(ranges.at(-1).range.end-ranges.at(-1).range.start>1,'Captured selection extends beyond the one-unit visible mesh');
  },mode),{level:'sequence',interactionMode:mode,defaultInteraction:mode===undefined,actionFactory:()=>({onRange:(range,final)=>ranges.push({range,final})})});
 }
});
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
