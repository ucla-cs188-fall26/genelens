import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {SceneOrdinarySurfaceContext} from '../src/scene-ordinary-surface-context.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser'),source=await readFile(new URL('../src/SceneEvidenceRenderers.jsx',import.meta.url),'utf8');
const target=parse(source,{sourceType:'module',plugins:['jsx']}).program.body.find(node=>node.type==='ExportNamedDeclaration'&&node.declaration?.id?.name==='EvidenceLanes');assert.ok(target);
const moduleSource=`import React,{useRef,useState,useMemo,useCallback,useLayoutEffect,useContext} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
import {useThree,useFrame} from ${JSON.stringify(pathToFileURL(require.resolve('@react-three/fiber')).href)};
import * as THREE from ${JSON.stringify(pathToFileURL(require.resolve('three')).href)};
import {useEvidencePins} from ${JSON.stringify(new URL('../src/evidence-pin-context.js',import.meta.url).href)};
import {SceneOrdinarySurfaceContext} from ${JSON.stringify(new URL('../src/scene-ordinary-surface-context.js',import.meta.url).href)};
import {independentSignalScales} from ${JSON.stringify(new URL('../shared/shared-signal-scale.js',import.meta.url).href)};
import {evidenceLanePage} from ${JSON.stringify(new URL('../shared/evidence-lane-pages.js',import.meta.url).href)};
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from ${JSON.stringify(new URL('../shared/automatic-scene-gate.js',import.meta.url).href)};
const Html='html-boundary',EvidenceLane='lane-boundary',EvidenceLegendDetails='legend-boundary',CollapsedEvidenceOption='option-boundary',CollapsedEvidenceLabel='label-boundary';
${source.slice(target.start,target.end)}
function capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}
export function Mounted(props){globalThis.__shellEvidenceTree=EvidenceLanes(props);return null;}`;
const {code}=await transform(moduleSource,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const nodes=tree=>tree&&typeof tree==='object'?[tree,...(tree.children||[]).flatMap(nodes)]:[];

// The actual EvidenceLanes function/hooks/THREE context execute. Child renderers
// and Html output are bounded capture boundaries, not native portal timing.
test('actual evidence browser retains paging and pins across owned hide/reveal and composes late registration cleanup',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT,oldTree=globalThis.__shellEvidenceTree;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const tracks=Array.from({length:7},(_,i)=>({id:'source-'+i,label:'SIMULATED '+i,kind:'custom',features:[],visibleCount:0})),before=structuredClone(tracks),calls=[],released=[];
 const canvas={width:900,height:700,getBoundingClientRect:()=>({left:0,top:0,width:900,height:700}),closest:()=>null},root=createRoot(canvas);let context={visible:false,ref:node=>{calls.push(node);return()=>released.push(node);}};
 let projectionCurrent=true;
 const render=async()=>act(async()=>root.render(React.createElement(SceneOrdinarySurfaceContext.Provider,{value:context},React.createElement(Mounted,{tracks,isProjectionCurrent:()=>projectionCurrent,min:0,max:100,center:50,span:100}))));
 const panel=()=>nodes(globalThis.__shellEvidenceTree).find(node=>node.props.className==='scene-user scene-evidence-browser'),button=label=>nodes(globalThis.__shellEvidenceTree).find(node=>node.props['aria-label']===label),laneIds=()=>nodes(globalThis.__shellEvidenceTree).filter(node=>node.type==='lane-boundary').map(node=>node.props.track.id);
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:900,height:700,top:0,left:0},frameloop:'never',dpr:1});await render();assert.equal(panel().props.hidden,true);assert.deepEqual(laneIds(),['source-0','source-1','source-2']);
  context={...context,visible:true};await render();assert.equal(panel().props.hidden,false);
  // Explicit late ref delivery after the parent's last commit, no fake frame.
  const node={style:{},offsetWidth:240,offsetHeight:140},cleanup=panel().props.ref(node);assert.equal(calls.at(-1),node);assert.notEqual(node.style.visibility,'hidden');
  await act(async()=>button('Next 3D evidence layers').props.onClick());assert.deepEqual(laneIds(),['source-3','source-4','source-5']);
  context={...context,visible:false};await render();assert.equal(panel().props.hidden,true);context={...context,visible:true};await render();assert.deepEqual(laneIds(),['source-3','source-4','source-5']);
  await act(async()=>button('Expand summarized evidence layer').props.onChange({target:{value:'source-6'}}));assert.equal(laneIds()[0],'source-6');
  context={...context,visible:false};await render();context={...context,visible:true};await render();assert.equal(laneIds()[0],'source-6');
  for(const id of ['source-5','source-4','source-3'])await act(async()=>button('Expand summarized evidence layer').props.onChange({target:{value:id}}));assert.deepEqual(laneIds(),['source-3','source-4','source-5']);const pins=nodes(globalThis.__shellEvidenceTree).find(node=>node.props['aria-label']==='Pinned evidence visibility');assert.ok(pins);const entries=nodes(pins).filter(node=>node.type==='li');assert.equal(entries.length,4,'older explicit pins remain listed beyond the three-lane geometry budget');assert.ok(button('Reveal pinned layer SIMULATED 6'));await act(async()=>button('Reveal pinned layer SIMULATED 6').props.onClick());assert.ok(laneIds().includes('source-6'));assert.ok(laneIds().length<=3);projectionCurrent=false;await render();assert.equal(button('Reveal pinned layer SIMULATED 6'),undefined);await act(async()=>button('Unpin layer SIMULATED 6').props.onClick());assert.equal(nodes(globalThis.__shellEvidenceTree).find(node=>node.props['aria-label']==='Unpin layer SIMULATED 6'),undefined);
  cleanup();assert.deepEqual(released,[node]);assert.deepEqual(tracks,before);
 }finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;if(oldTree===undefined)delete globalThis.__shellEvidenceTree;else globalThis.__shellEvidenceTree=oldTree;}
});
