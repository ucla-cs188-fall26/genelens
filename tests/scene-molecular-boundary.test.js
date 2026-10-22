import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
const require=createRequire(import.meta.url),THREE=require('three');extend(THREE);
const reactURL=JSON.stringify(pathToFileURL(require.resolve('react')).href);
async function compile(source){return 'data:text/javascript;base64,'+Buffer.from((await transform(source,{loader:'jsx',format:'esm'})).code).toString('base64');}
const contextSource=await readFile(new URL('../src/ScenePresentationContext.jsx',import.meta.url),'utf8');
const contextURL=await compile(contextSource.replace("from 'react'",`from ${reactURL}`).replace("import {Html as DreiHtml} from '@react-three/drei';",'const DreiHtml=()=>null;').replace("from '../shared/adaptive-presentation.js'",`from ${JSON.stringify(new URL('../shared/adaptive-presentation.js',import.meta.url).href)}`).replace("from './presentation-budget-context.js'",`from ${JSON.stringify(new URL('../src/presentation-budget-context.js',import.meta.url).href)}`));
const {PresentationBudgetContext}=await import(contextURL),source=await readFile(new URL('../src/SceneMolecularRenderers.jsx',import.meta.url),'utf8');
const presentationURL=await actualJsxCompiler({aliases:new Map([[new URL('../src/ScenePresentationContext.jsx',import.meta.url).href,contextURL]])})(new URL('../src/TranscriptContextPresentation.jsx',import.meta.url));
let isolated=source.replace("from 'react'",`from ${reactURL}`).replace("from '@react-three/fiber'",`from ${JSON.stringify(pathToFileURL(require.resolve('@react-three/fiber')).href)}`).replace("import * as THREE from 'three';",`import THREE from ${JSON.stringify(pathToFileURL(require.resolve('three')).href)};`).replace("from './ScenePresentationContext.jsx'",`from ${JSON.stringify(contextURL)}`).replace("import Line from './StableLine.jsx';",'const Line="test-line";').replace("import {TranscriptParts,GeneSpanMarker} from './SceneTranscriptRenderers.jsx';",'const TranscriptParts="test-transcript",GeneSpanMarker="test-gene-marker";').replace("import {EvidenceLanes} from './SceneEvidenceRenderers.jsx';",'const EvidenceLanes="test-evidence";').replace("import OverflowChoice from './SceneOverflowChoice.jsx';",'const OverflowChoice="test-overflow";').replace(/from ([\'"])(\.\.?\/[^\'"]+)\1/g,(_,quote,path)=>`from ${JSON.stringify(new URL('../src/'+path,import.meta.url).href)}`);
isolated=isolated.replace(JSON.stringify(new URL('../src/TranscriptContextPresentation.jsx',import.meta.url).href),JSON.stringify(presentationURL));
const Presentation=(await import(presentationURL)).default,{Molecule,GeneStructure,BasePairs}=await import(await compile(isolated));
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
async function fixture(){const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:640,height:480},root=createRoot(canvas);let scene;await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:640,height:480,top:0,left:0},frameloop:'never',dpr:1,onCreated:s=>{scene=s.scene;}});return {get scene(){return scene;},async render(Component,props,budget={geometrySamples:180,evidenceBins:160}){await act(async()=>root.render(React.createElement(PresentationBudgetContext.Provider,{value:budget},React.createElement(Component,props))));},async close(){await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}};}

test('mounted production Molecule keeps DNA-only geometry reuse, exact selection props and reduced coarse shape',async()=>{
 const f=await fixture();let tree;function Capture(props){tree=Molecule(props);return null;}let state=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'sequence',start:0,sequence:'ACGT'.repeat(18),tracks:[]}});state={...state,selection:{kind:'interval-set',intervals:[{start:2,end:4}]}};const props={state,view:{...state.view,center:36,span:72,reducedMotion:true},data:{start:0,sequence:state.sequence,tracks:[]},peers:[],strand:'-',selectedRange:{start:1,end:3},onSelect(){},onHover(){},onRange(){}};
 try{await f.render(Capture,props);const first=nodes(tree).find(n=>n.type===BasePairs);assert.equal(first.props.displayedStrand,'-');assert.equal(first.props.interactionMode,'inspect');assert.equal(first.props.selectedIntervals,state.selection.intervals);assert.equal(first.props.points.length,72);assert.equal(first.props.labels,true);await f.render(Capture,{...props,state:{...state,sequence:'T'+state.sequence.slice(1)}});const edited=nodes(tree).find(n=>n.type===BasePairs);assert.equal(edited.props.geometryPoints,first.props.geometryPoints);assert.notEqual(edited.props.points,first.props.points);assert.equal(edited.props.points[0].base,'T');await f.render(Capture,{...props,view:{...props.view,span:10000}});const coarse=nodes(tree).find(n=>n.type===BasePairs);assert.equal(coarse.props.skeleton,true);assert.equal(coarse.props.geometryPoints.length,2);assert.equal(coarse.props.radialScale,.0072);
 }finally{await f.close();}
});

test('actual Molecule and BasePairs do not turn absent reference sequence into an N base selection',async()=>{
 const previousDocument=globalThis.document;globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillText(){}})})};
 const f=await fixture();let tree;function Capture(props){tree=Molecule(props);return null;}
 const state={...initialState(),genome:'hg38',chrom:'chr1',start:100,sequence:'ACGT',annotations:[]},view={...state.view,center:2,span:4,reducedMotion:true},calls=[],props={state,view,data:{genome:'hg38',chrom:'chr1',start:0,end:4,tracks:[]},peers:[],strand:'-',onSelect:record=>calls.push(record),onHover(){},onRange(){}};
 try{
  await f.render(Capture,props);const pair=nodes(tree).find(node=>node.type===BasePairs);assert.ok(pair);assert.equal(pair.props.points.filter(point=>point.base!=null).length,0,'missing transport must not manufacture ambiguity letters');
  await f.render(BasePairs,pair.props);let mesh;f.scene.traverse(node=>{if(node.isInstancedMesh&&node.__r3f?.handlers?.onClick)mesh=node;});assert.ok(mesh);mesh.__r3f.handlers.onClick({instanceId:0,stopPropagation(){}});assert.deepEqual(calls,[],'coordinate scaffold is not an exact base pair');
  await f.render(Capture,{...props,data:{...props.data,sequence:'NRYA'}});const ready=nodes(tree).find(node=>node.type===BasePairs);assert.equal(ready.props.points[0].base,'N');assert.equal(ready.props.geometryPoints,pair.props.geometryPoints,'sequence arrival does not reset geometry/view');
 }finally{await f.close();if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;}
});

test('mounted production GeneStructure retains source-aware overflow, selection and canonical evidence budget',async()=>{
 const f=await fixture();let tree;function Capture(props){tree=GeneStructure(props);return null;}const genes=Array.from({length:3},(_,i)=>({id:'g'+i,name:'G'+i,start:5+i*10,end:15+i*10,strand:'+'})),state={...initialState(),genome:'hg38',chrom:'chr1',annotations:[]},data={tracks:[{id:'source',kind:'genes',source:'UCSC',sourceVersion:'v1',features:genes}]},calls=[],props={state,data,view:{center:25,span:50},workspaceId:'w',onSelect:record=>calls.push(record),onHover(){},onNavigate(){}};
 try{await f.render(Capture,props,{geometrySamples:20,evidenceBins:2});const all=nodes(tree),parts=all.filter(n=>n.type==='test-transcript'),presentation=all.find(n=>n.type===Presentation);assert.equal(parts.length,2);assert.ok(presentation);assert.equal(presentation.props.models.length,3);assert.equal(presentation.props.displayed.length,2);assert.equal(presentation.props.models[0].transcriptSource.sourceVersion,'v1');assert.equal(parts[0].props.onSelect,props.onSelect);assert.equal(presentation.props.onSelect,props.onSelect);assert.equal(presentation.props.geneView,true);assert.equal(parts.every(part=>part.props.showControls===false),true);assert.equal(all.filter(n=>n.type==='test-evidence').length,1);
 }finally{await f.close();}
});

test('mounted production BasePairs retains owned atlas resources across renders and disposes on unmount',async()=>{
 const previous=globalThis.document;globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillText(){}})})};const f=await fixture(),props={points:[{coord:0,x:0,a:[0,1,0],b:[0,-1,0],base:'A'}],detailed:true,skeleton:false,labels:true,radialScale:1,chrom:'sequence',onSelect(){},onHover(){},editableStart:0,editableLength:1};let resources,disposed;
 try{await f.render(BasePairs,props);let letters;f.scene.traverse(node=>{if(node.isInstancedMesh&&node.material.isShaderMaterial)letters=node;});resources=[letters.geometry,letters.material,letters.material.uniforms.atlas.value];disposed=resources.map(()=>0);resources.forEach((r,i)=>r.addEventListener('dispose',()=>disposed[i]++));await f.render(BasePairs,{...props,selectedRange:{start:0,end:1}});assert.equal(letters.geometry,resources[0]);assert.equal(letters.material,resources[1]);assert.equal(letters.material.uniforms.atlas.value,resources[2]);
 }finally{await f.close();if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}assert.ok(disposed.every(count=>count>=1),'all explicitly owned atlas resources receive disposal');
});

test('molecular module keeps canonical contexts and renderer assembly outside the resource family',async()=>{
 const scene=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8');assert.match(scene,/import \{GeneStructure,Molecule\} from '\.\/SceneMolecularRenderers.jsx'/);assert.doesNotMatch(scene,/function (GeneStructure|Molecule|BasePairs)\(/);assert.match(source,/import \{Html,HtmlPortalContext,PresentationBudgetContext\} from '\.\/ScenePresentationContext.jsx'/);assert.doesNotMatch(source,/createContext|<Canvas|dispose=|from ['"].*GenomeScene/);assert.match(source,/atlas\.dispose\(\);labelGeometry\.dispose\(\);labelMaterial\.dispose\(\)/);assert.equal((scene.match(/<PresentationBudgetContext\.Provider/g)||[]).length,1);assert.match(source,/visible=\{interactionMode==="select"&&detailed\} raycast=\{visibleInstanceRaycast\}/);
});
