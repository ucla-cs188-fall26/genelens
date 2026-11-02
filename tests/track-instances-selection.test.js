import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {transform} from 'esbuild';
import {createEvidenceSelectionReader} from '../src/evidence-projection-cache.js';
const require=createRequire(import.meta.url),THREE=require('three');extend(THREE);
const source=await readFile(new URL('../src/SceneEvidenceRenderers.jsx',import.meta.url),'utf8');
const start=source.indexOf('function TrackInstances('),end=source.length;assert.ok(start>=0&&end>start);
const component=`import React,{useRef,useLayoutEffect,useMemo,useCallback} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
import {useThree,useFrame} from ${JSON.stringify(pathToFileURL(require.resolve('@react-three/fiber')).href)};
import THREE from ${JSON.stringify(pathToFileURL(require.resolve('three')).href)};
import {normalizedSignal} from ${JSON.stringify(new URL('../src/track-projection.js',import.meta.url).href)};
import {primerPresentationColor} from ${JSON.stringify(new URL('../shared/primer-pair-selection.js',import.meta.url).href)};
import {automaticMotifPresentationColor} from ${JSON.stringify(new URL('../shared/automatic-motif-presentation.js',import.meta.url).href)};
import {useCommittedEvent} from ${JSON.stringify(new URL('../src/use-committed-event.js',import.meta.url).href)};
import {useAutomaticSceneGate} from ${JSON.stringify(new URL('../src/use-automatic-scene-gate.js',import.meta.url).href)};
import {combinedPresentationGate,sourceVisibilityGate} from ${JSON.stringify(new URL('../shared/combined-presentation-gate.js',import.meta.url).href)};
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent,guardAutomaticRaycast} from ${JSON.stringify(new URL('../shared/automatic-scene-gate.js',import.meta.url).href)};
const colors={custom:'#64cbb7'};function Line(){return null;}
${source.slice(start,end)}
export default TrackInstances;`;
const {code}=await transform(component,{loader:'jsx',format:'esm'});
const {default:TrackInstances}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

test('observed zero and small signals remain readable while missing measurements stay absent',async()=>{
 const canvas={width:1200,height:900},root=createRoot(canvas);let scene,camera;
 const track={id:'observed',kind:'signal',signal:true,maximum:10,features:[{id:'zero',start:0,end:2,value:0},{id:'small',start:3,end:5,value:.001},{id:'missing',start:6,end:8,value:null}]};
 const props={track,row:0,min:0,max:10,center:5,span:10,onSelect(){},onHover(){}};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},camera:{position:[0,0,20],fov:36},size:{width:1200,height:900,top:0,left:0},frameloop:'never',dpr:1,onCreated:state=>{scene=state.scene;camera=state.camera;}});
  await act(async()=>root.render(React.createElement(TrackInstances,props)));
  const mesh=scene.children[0].children.find(node=>node.isInstancedMesh),matrix=new THREE.Matrix4();
  for(const index of [0,1]){
   mesh.getMatrixAt(index,matrix);
   const a=new THREE.Vector3(0,-.2,0).applyMatrix4(matrix).project(camera),b=new THREE.Vector3(0,.2,0).applyMatrix4(matrix).project(camera);
   assert.ok(Math.abs(b.y-a.y)*900/2>=1.99,'observed marker covers at least two pixels');
   if(index===0)assert.equal(matrix.elements[13],-3,'true zero remains centered on baseline');
   else assert.ok(Math.abs(matrix.elements[13]-matrix.elements[5]*.2+3)<1e-6,'small positive marker starts at baseline');
  }
  mesh.getMatrixAt(2,matrix);assert.equal(matrix.elements[5],0);assert.equal(matrix.elements[10],0);
  assert.deepEqual(track.features.map(record=>record.value),[0,.001,null],'rendering never rewrites measurements');
 }finally{await act(async()=>root.unmount());}
});

test('mounted actual TrackInstances skips unchanged evidence effects, updates selection and source/scale immediately',async()=>{
 const canvas={width:100,height:100},root=createRoot(canvas);let scene;
 const records=[{id:'a',start:0,end:2,value:-8},{id:'b',start:3,end:5,value:0},{id:'c',start:6,end:8,value:5}];
 let projection=[{track:{id:'track',kind:'signal',sourceVersion:'one',scaleLock:[-5,10]},visible:records,projected:records,signal:true,maximum:10}];
 const read=createEvidenceSelectionReader();let selected=null,row=0;
 const props=()=>({track:read(projection,selected,2)[0],row,min:0,max:10,center:5,span:10,onSelect(){},onHover(){}});
 const render=async()=>act(async()=>root.render(React.createElement(TrackInstances,props())));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:100,height:100,top:0,left:0},frameloop:'never',dpr:1,onCreated:state=>{scene=state.scene;}});
  await render();const mesh=scene.children[0].children.find(node=>node.isInstancedMesh);assert.equal(mesh.count,2);
  const calls={matrices:0,bounds:0};for(const [name,key]of [['setMatrixAt','matrices'],['computeBoundingSphere','bounds']]){const method=mesh[name];mesh[name]=function(...args){calls[key]++;return method.apply(this,args);};}
  const matrices=()=>Array.from(mesh.instanceMatrix.array.slice(0,mesh.count*16)),original=matrices();
  for(let i=0;i<20;i++){selected={kind:'Selection',name:'Selected DNA',start:i,end:i+1};await render();}
  assert.deepEqual(calls,{matrices:0,bounds:0});assert.deepEqual(matrices(),original);
  selected={id:'c'};await render();assert.deepEqual(calls,{matrices:2,bounds:1});assert.notDeepEqual(matrices(),original);
  selected=null;await render();assert.deepEqual(matrices(),original);
  const before={...calls};projection=projection.map(value=>({...value,track:{...value.track,sourceVersion:'two',scaleLock:[-10,10]}}));await render();
  assert.equal(calls.matrices,before.matrices+2);assert.equal(calls.bounds,before.bounds+1);assert.notDeepEqual(matrices(),original,'negative signal scale change is not hidden');
  const previous=matrices();row=1;await render();assert.notDeepEqual(matrices(),previous,'lane reordering remains immediate');
  const changed=[{...records[0],value:-2},...records.slice(1)];projection=projection.map(value=>({...value,visible:changed,projected:changed,maximum:20}));const n=calls.bounds;await render();assert.equal(calls.bounds,n+1);
 }finally{await act(async()=>root.unmount());}
});
