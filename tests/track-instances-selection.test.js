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
const source=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8');
const start=source.indexOf('function TrackInstances('),end=source.indexOf('function TranscriptInstances(',start);assert.ok(start>=0&&end>start);
const component=`import React,{useRef,useLayoutEffect,useMemo} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
import THREE from ${JSON.stringify(pathToFileURL(require.resolve('three')).href)};
import {normalizedSignal} from ${JSON.stringify(new URL('../src/track-projection.js',import.meta.url).href)};
import {primerPresentationColor} from ${JSON.stringify(new URL('../shared/primer-pair-selection.js',import.meta.url).href)};
import {useCommittedEvent} from ${JSON.stringify(new URL('../src/use-committed-event.js',import.meta.url).href)};
import {useAutomaticSceneGate} from ${JSON.stringify(new URL('../src/use-automatic-scene-gate.js',import.meta.url).href)};
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent,guardAutomaticRaycast} from ${JSON.stringify(new URL('../shared/automatic-scene-gate.js',import.meta.url).href)};
const colors={custom:'#64cbb7'};function Line(){return null;}
${source.slice(start,end)}
export default TrackInstances;`;
const {code}=await transform(component,{loader:'jsx',format:'esm'});
const {default:TrackInstances}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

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
