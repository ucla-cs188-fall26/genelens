import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url),THREE=require('three');extend(THREE);
let source=await readFile(new URL('../src/SceneEvidenceRenderers.jsx',import.meta.url),'utf8');source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`).replace("from '@react-three/fiber'",`from ${JSON.stringify(pathToFileURL(require.resolve('@react-three/fiber')).href)}`).replace("import * as THREE from 'three';",`import THREE from ${JSON.stringify(pathToFileURL(require.resolve('three')).href)};`).replace("import {Html} from './ScenePresentationContext.jsx';",'const Html=()=>null;').replace("import Line from './StableLine.jsx';",'const Line=()=>null;').replace("import OverflowChoice from './SceneOverflowChoice.jsx';",'const OverflowChoice=()=>null;').replace("import {useEvidencePins} from './evidence-pin-context.js';",'const useEvidencePins=()=>({pinned:[],setPinned:()=>{}});').replace(/from ([\'"])(\.\.?\/[^\'"]+)\1/g,(_,quote,path)=>`from ${JSON.stringify(new URL('../src/'+path,import.meta.url).href)}`);
const {code}=await transform(source,{loader:'jsx',format:'esm'}),{EvidenceLanes}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
// Real R3F/native Object3D lifecycle and production consumer. Source manager
// ports are observed only; genuine paid-source tests live in their own suite.
test('visible original sources alone demand observations, deny stale actions, and ACK after actual host detach',async()=>{
 const root=createRoot({width:100,height:100});let scene;await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:100,height:100,top:0,left:0},frameloop:'never',dpr:1,onCreated:state=>scene=state.scene});
 const tracks=Array.from({length:4},(_,index)=>({id:'track-'+index,kind:'conservation',signal:true,maximum:1000,scaleLock:[-1000,1000],observation:'observed-updating',features:[{id:'record-'+index,start:0,end:20,value:index%2?-500:500}]})),tokens=new Map(tracks.map(track=>[track,{}])),requests=[],cleanups=[],acks=[],groups=new Map(),actions=[];let alive=true;const listeners=new Set(),visualGate={isCurrent:()=>alive,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}},denied={isCurrent:()=>false,subscribe:()=>()=>{}};
 const props={tracks,min:0,max:20,center:10,span:20,onSelect:()=>actions.push('select'),onHover:()=>actions.push('hover'),projectionGateFor:()=>denied,visualGateFor:track=>{assert.ok(tokens.has(track),'scaled clone maps back to exact original source');return visualGate;},observationOwnerFor:track=>{assert.ok(tokens.has(track));return tokens.get(track);},requestObservation:token=>{requests.push(token);return()=>cleanups.push(token);},acknowledgeObservation:token=>{acks.push(token);assert.equal(groups.get(token)?.parent,null,'physical host must detach before its owner is ACKed');}};
 const render=async value=>act(async()=>root.render(React.createElement(EvidenceLanes,value))),meshes=()=>{const result=[];scene.traverse(object=>{if(object.isInstancedMesh&&object.userData.trackId)result.push(object);});return result;};
 try{await render(props);assert.equal(requests.length,3);assert.equal(meshes().length,3);for(const mesh of meshes()){const track=tracks.find(track=>track.id===mesh.userData.trackId);groups.set(tokens.get(track),mesh.parent.parent);assert.equal(mesh.visible,true);mesh.__r3f.handlers.onClick({stopPropagation(){}});mesh.__r3f.handlers.onPointerOver({stopPropagation(){}});}assert.deepEqual(actions,[]);
 await render({...props,tracks:tracks.slice(1)});await new Promise(resolve=>queueMicrotask(resolve));assert.equal(requests.length,4);assert.deepEqual(cleanups,[tokens.get(tracks[0])]);assert.deepEqual(acks,[tokens.get(tracks[0])]);for(const mesh of meshes()){const track=tracks.find(track=>track.id===mesh.userData.trackId);groups.set(tokens.get(track),mesh.parent.parent);}
 await act(async()=>{alive=false;for(const notify of listeners)notify();});assert.ok(meshes().every(mesh=>!mesh.visible));assert.deepEqual(actions,[]);
 }finally{await act(async()=>root.unmount());await new Promise(resolve=>queueMicrotask(resolve));}
 assert.equal(cleanups.length,4);assert.equal(acks.length,4);assert.equal(new Set(acks).size,4);
});
