import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url),source=await readFile(new URL('../src/SceneEvidenceRenderers.jsx',import.meta.url),'utf8');
let isolated=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`).replace("from '@react-three/fiber'",`from ${JSON.stringify(pathToFileURL(require.resolve('@react-three/fiber')).href)}`).replace("import * as THREE from 'three';",`import THREE from ${JSON.stringify(pathToFileURL(require.resolve('three')).href)};`).replace("import {Html} from './ScenePresentationContext.jsx';",'const Html="test-html";').replace("import Line from './StableLine.jsx';",'const Line="test-line";').replace("import OverflowChoice from './SceneOverflowChoice.jsx';",'const OverflowChoice="test-overflow";').replace(/from '(\.\.?\/[^']+)'/g,(_,path)=>`from ${JSON.stringify(new URL('../src/'+path,import.meta.url).href)}`);
const {code}=await transform(isolated,{loader:'jsx',format:'esm'}),{EvidenceLanes}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
async function fixture(){const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:100,height:100},root=createRoot(canvas);let tree;function Capture(props){tree=EvidenceLanes(props);return null;}await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:100,height:100,top:0,left:0},frameloop:'never',dpr:1});return {get tree(){return tree;},async render(props){await act(async()=>root.render(React.createElement(Capture,props)));},async close(){await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}};}
const tracks=()=>Array.from({length:8},(_,i)=>({id:'track-'+i,kind:'custom',label:'Source '+i,features:[{id:'feature-'+i,start:0,end:1}],visibleCount:1}));
const lanes=tree=>nodes(tree).filter(n=>typeof n.type==='function'&&n.type.name==='EvidenceLane');

test('production evidence family keeps whole-source paging, selected priority, stable keys and callback identity',async()=>{
 const f=await fixture(),input=tracks(),before=JSON.stringify(input),onSelect=()=>{},onHover=()=>{},onNavigate=()=>{},props={tracks:input,min:0,max:100,center:50,span:100,baseY:-4,rowSpacing:1,onSelect,onHover,onNavigate};try{await f.render(props);assert.deepEqual(lanes(f.tree).map(n=>n.key),['track-0','track-1','track-2']);for(const [row,lane] of lanes(f.tree).entries()){assert.equal(lane.props.row,row);assert.equal(lane.props.baseY,-4);assert.equal(lane.props.rowSpacing,1);assert.equal(lane.props.onSelect,onSelect);assert.equal(lane.props.onHover,onHover);assert.equal(lane.props.onNavigate,onNavigate);}
 await act(async()=>nodes(f.tree).find(n=>n.props?.['aria-label']==='Next 3D evidence layers').props.onClick());assert.deepEqual(lanes(f.tree).map(n=>n.key),['track-3','track-4','track-5']);await act(async()=>nodes(f.tree).find(n=>n.props?.['aria-label']==='Next 3D evidence layers').props.onClick());assert.deepEqual(lanes(f.tree).map(n=>n.key),['track-6','track-7']);assert.equal(nodes(f.tree).find(n=>n.props?.['aria-label']==='Next 3D evidence layers').props.disabled,true);
 await f.render({...props,selectedFeature:{track:'track-7'}});assert.deepEqual(lanes(f.tree).map(n=>n.key),['track-7','track-0','track-1']);assert.equal(JSON.stringify(input),before);
 }finally{await f.close();}
});

test('production evidence pin/reset preserves ordinary page behavior and screen control event isolation',async()=>{
 const f=await fixture(),props={tracks:tracks(),min:0,max:100,center:50,span:100};try{await f.render(props);let all=nodes(f.tree);const panel=all.find(n=>n.props?.['aria-label']==='3D evidence layer browser');assert.equal(panel.props.style.pointerEvents,'auto');let stopped=0;panel.props.onPointerDown({stopPropagation(){stopped++;}});panel.props.onWheel({stopPropagation(){stopped++;}});assert.equal(stopped,2);await act(async()=>all.find(n=>n.props?.['aria-label']==='Expand summarized evidence layer').props.onChange({target:{value:'track-6'}}));assert.deepEqual(lanes(f.tree).map(n=>n.key),['track-6','track-0','track-1']);all=nodes(f.tree);const reset=all.find(n=>n.type==='button'&&n.props.children==='Reset to three expanded layers');await act(async()=>reset.props.onClick());assert.deepEqual(lanes(f.tree).map(n=>n.key),['track-0','track-1','track-2']);
 }finally{await f.close();}
});

test('scene evidence module retains one canonical context, gate and geometry resource owner without scene cycles',async()=>{
 const scene=(await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8'))+(await readFile(new URL('../src/SceneMolecularRenderers.jsx',import.meta.url),'utf8'));assert.match(scene,/import \{EvidenceLanes\} from '\.\/SceneEvidenceRenderers.jsx'/);assert.doesNotMatch(scene,/function (EvidenceLane|EvidenceLanes|TrackInstances|TrackInstancesContent)\(/);assert.match(source,/from '\.\/ScenePresentationContext.jsx'/);assert.match(source,/from '\.\/SceneOverflowChoice.jsx'/);assert.doesNotMatch(source,/from ['"].*GenomeScene|createContext|<Canvas|dispose=/);assert.match(source,/const MemoTrackInstances=React\.memo\(TrackInstancesContent\)/);assert.match(source,/guardAutomaticRaycast\(gate,THREE\.InstancedMesh\.prototype\.raycast\)/);assert.match(source,/useAutomaticSceneGate\(gate,mesh\)/);assert.match(source,/event\.intersections\.filter\(hit=>hit\.object===event\.object/);assert.match(source,/useLayoutEffect\(updateInstances,\[updateInstances\]\)/);
});
