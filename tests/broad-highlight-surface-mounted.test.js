import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import * as THREE from 'three';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url),file=new URL('../src/SceneChromosomeRenderers.jsx',import.meta.url),source=await readFile(file,'utf8'),start=source.indexOf('function ReferenceHighlightSurface('),end=source.indexOf('export function Chromosomes(',start);assert.ok(start>=0&&end>start);
const original=source.slice(start,end),captured=original.replace('return <group position={position}>','capture(<group position={position}>').replace(/<\/group>;\s*}\s*$/,'</group>);return null;\n}\n').replaceAll('window.','surfaceWindow.');assert.notEqual(captured,original);assert.ok(captured.includes('return null;'));
let isolated=source.slice(0,start)+captured+source.slice(end);
isolated=isolated.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`).replace("from '@react-three/fiber'",`from ${JSON.stringify(pathToFileURL(require.resolve('@react-three/fiber')).href)}`).replace("import * as THREE from 'three';",`import THREE from ${JSON.stringify(pathToFileURL(require.resolve('three')).href)};`).replace("import {Html} from './ScenePresentationContext.jsx';",'const Html="test-html";').replace("import Line from './StableLine.jsx';",'const Line="test-line";').replace("import AtlasGeneBands from './AtlasGeneBands.jsx';",'const AtlasGeneBands="test-atlas";').replace("import {useAtlasGenes} from './use-atlas-genes.js';",'const useAtlasGenes=()=>({});').replace(/from '(\.\.?\/[^']+)'/g,(_,relative)=>`from ${JSON.stringify(new URL(relative,file).href)}`);
const {code}=await transform('let capture,surfaceWindow;export function setup(fn,browser){capture=fn;surfaceWindow=browser;}\n'+isolated+'\nexport {ReferenceHighlightSurface};',{loader:'jsx',format:'esm'}),module=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
async function mounted(run){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let tree,capturedPointer=false,releases=0;const published=[],listeners=new Map(),canvas={width:20,height:20,addEventListener(){},removeEventListener(){}},root=createRoot(canvas),browser={addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);}};
 module.setup(value=>{tree=value;},browser);
 const find=predicate=>{function visit(node){if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of [node.props?.children].flat(Infinity)){const result=visit(child);if(result)return result;}return null;}return visit(tree);};
 const target={setPointerCapture(){capturedPointer=true;},hasPointerCapture:()=>capturedPointer,releasePointerCapture(){capturedPointer=false;releases++;}},event=x=>({button:0,ctrlKey:false,pointerId:1,target,ray:new THREE.Ray(new THREE.Vector3(x,0,5),new THREE.Vector3(0,0,-1)),stopPropagation(){}});
 let props={workspaceId:'w',state:{genome:'custom',chrom:'local',start:100,sequence:'A'.repeat(20),sequenceRevision:{id:'r1',segments:[]}},genome:'custom',chrom:'local',size:20,length:22,onReferenceHighlight:payload=>published.push(payload)};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(module.ReferenceHighlightSurface,props)));find(n=>n.type==='mesh'&&n.props.onPointerDown).props.ref.current={matrixWorld:new THREE.Matrix4()};};
 const invoke=async(name,x)=>act(async()=>find(n=>n.type==='mesh'&&n.props.onPointerDown).props[name](event(x)));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({render,invoke,published,listeners,get props(){return props;},get releases(){return releases;}});}finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}

test('mounted broad surface retains snapped project gesture across ordinary rerender and emits captured source context',()=>mounted(async f=>{
 await f.invoke('onPointerDown',-5);await f.render({cameraPresentationOnly:'changed'});await f.invoke('onPointerMove',3);await f.invoke('onPointerUp',3);assert.equal(f.published.length,1);assert.deepEqual([f.published[0].start,f.published[0].end],[5,13]);assert.equal(f.published[0].context.domain,'project');assert.equal(f.published[0].context.start,100);assert.equal(f.published[0].context.workspaceId,'w');assert.equal(f.releases,1);
}));

test('mounted broad surface cancels owner/source changes and Escape without saving old coordinate gesture',()=>mounted(async f=>{
 await f.invoke('onPointerDown',-5);await f.render({state:{...f.props.state,sequenceRevision:{id:'r2',segments:[]}}});await f.invoke('onPointerUp',3);assert.deepEqual(f.published,[]);assert.equal(f.releases,1);
 await f.invoke('onPointerDown',-5);await f.render({workspaceId:'different'});await f.invoke('onPointerUp',3);assert.deepEqual(f.published,[]);assert.equal(f.releases,2);
 await f.invoke('onPointerDown',-5);await act(async()=>f.listeners.get('keydown')({key:'Escape'}));await f.invoke('onPointerUp',3);assert.deepEqual(f.published,[]);assert.equal(f.releases,3);
}));
