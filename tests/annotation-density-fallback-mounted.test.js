import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {transform} from 'esbuild';
import {createRequire} from 'node:module';
import {useAnnotationDensityReport} from '../src/use-annotation-density-report.js';

// Actual App fallback JSX and production ownership hook, not a full App mount.
// Existing annotation-manager behavior is covered by its own mounted tests.
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),scene=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8');
const {parse}=createRequire(import.meta.url)('@babel/parser'),fallbacks=[];
function findFallback(node){
 if(!node||typeof node!=='object')return;
 if(node.type==='LogicalExpression'&&node.operator==='&&'&&node.left?.type==='MemberExpression'&&node.left.object?.name==='annotationDensity'&&node.left.property?.name==='report'&&node.right?.type==='JSXElement'&&node.right.openingElement.name?.name==='aside')fallbacks.push(node);
 for(const [key,value]of Object.entries(node))if(key!=='loc'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(findFallback):findFallback(value);
}
findFallback(parse(app,{sourceType:'module',plugins:['jsx']}));
assert.equal(fallbacks.length,1,'Compile exactly the actual annotation fallback expression, not neighboring JSX');
const {start,end}=fallbacks[0];assert.ok(start>0&&end>start);assert.ok(start<app.indexOf('<div className="app-body">'),'fallback is in conventional document flow outside3D scene');
assert.match(app,/onAnnotationDensityReport=\{annotationDensity\.publish\}/);assert.match(scene,/<SceneAnnotations \{\.\.\.props\}/,'actual GenomeScene forwards report through the existing presenter props');assert.match(app,/AnnotationManagerDialog[^\n]+state=\{inspectionDocument\}/,'existing manager retains original document records');
const expression=app.slice(start,end),previous=globalThis.__densityFallbackBindings;let Slot;
try{
 globalThis.__densityFallbackBindings={React,useAnnotationDensityReport};
 const {code}=await transform(`const {React,useAnnotationDensityReport}=globalThis.__densityFallbackBindings;function capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}
 export function Slot({identity}){const annotationDensity=useAnnotationDensityReport(identity),[modal,setModal]=React.useState(null);globalThis.__densityFallbackState={...annotationDensity,modal,tree:(${expression})};React.useLayoutEffect(()=>{globalThis.__densityFallbackCommits++;});return null;}`,{loader:'jsx',format:'esm',jsxFactory:'capture'});
 ({Slot}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')));
}finally{if(previous===undefined)delete globalThis.__densityFallbackBindings;else globalThis.__densityFallbackBindings=previous;}
const nodes=node=>node&&typeof node==='object'?[node,...(node.children||[]).flatMap(nodes)]:[];
const text=node=>Array.isArray(node)?node.map(text).join(''):node&&typeof node==='object'?text(node.children):node==null?'':String(node);
const report={external:true,eligible:51,markers:50,labels:0,collapsed:51};
async function fixture(run){
 const prior={act:globalThis.IS_REACT_ACT_ENVIRONMENT,state:globalThis.__densityFallbackState,commits:globalThis.__densityFallbackCommits};globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.__densityFallbackCommits=0;
 const canvas={width:20,height:20},root=createRoot(canvas);let identity=['actor','workspace','live'];
 const render=async next=>{identity=next||identity;await act(async()=>root.render(React.createElement(Slot,{identity})));};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();await run({render,current:()=>globalThis.__densityFallbackState,commits:()=>globalThis.__densityFallbackCommits});}
 finally{await act(async()=>root.unmount());for(const[key,value]of Object.entries({IS_REACT_ACT_ENVIRONMENT:prior.act,__densityFallbackState:prior.state,__densityFallbackCommits:prior.commits})){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
}
test('actual outside-scene App fallback keeps truthful counts and opens only the existing annotation manager deliberately',()=>fixture(async f=>{
 await act(async()=>f.current().publish(report));assert.equal(f.current().modal,null,'report arrival does not open a dialog or steal focus');const tree=f.current().tree;assert.equal(tree.props['data-annotation-layout-fallback'],'external');assert.match(text(tree),/51 locus annotations in view.*50 markers.*0 labels.*51 labels collapsed/);assert.match(text(tree),/No clear space/);
 const button=nodes(tree).find(node=>node.type==='button');assert.ok(button);assert.equal(text(button),'Open all locus annotations');await act(async()=>button.props.onClick());assert.equal(f.current().modal,'annotations','actual App semantic callback, not a second modal/store');
}));
test('retired actor/workspace/replay ABA reports cannot replace current counts and equal reports do not commit-loop',()=>fixture(async f=>{
 const original=f.current().publish;await f.render(['other','workspace','live']);await act(async()=>original(report));assert.equal(f.current().report,null);await f.render(['actor','workspace','live']);await act(async()=>original(report));assert.equal(f.current().report,null,'returning primitive identity never revives retired callback');
 await act(async()=>f.current().publish(report));const commits=f.commits();await act(async()=>f.current().publish({...report}));assert.equal(f.commits(),commits,'unchanged bounded report does not create App/Canvas feedback loop');await f.render(['actor','workspace','replay']);assert.equal(f.current().report,null);assert.equal(f.current().modal,null);
}));
test('invalid counts are rejected and current clear report removes external fallback without action',()=>fixture(async f=>{
 for(const invalid of [{...report,markers:51},{...report,collapsed:50},{...report,labels:NaN},{...report,external:false}])await act(async()=>f.current().publish(invalid));assert.equal(f.current().report,null);
 await act(async()=>f.current().publish(report));await act(async()=>f.current().publish(null));assert.equal(f.current().report,null);assert.equal(f.current().tree,null);assert.equal(f.current().modal,null);
}));
