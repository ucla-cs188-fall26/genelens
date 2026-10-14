import test from 'node:test';import assert from 'node:assert/strict';import React,{act} from 'react';import {createRoot} from '@react-three/fiber';import {readFile} from 'node:fs/promises';import {transform} from 'esbuild';
test('mounted production historical correspondence renders and exports stored snapshot without network or recomputation',async()=>{
 const source=await readFile(new URL('../src/AlphaFoldPanel.jsx',import.meta.url),'utf8'),component=source.slice(source.indexOf('function HistoricalStructure('),source.indexOf('function StructureMapping(')),downloads=[];
 globalThis.__historicalDownload=(...args)=>downloads.push(args);
 const moduleSource='const download=(...args)=>globalThis.__historicalDownload(...args);'+component+'\nfunction capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};} export function Mounted(props){globalThis.__historicalTree=HistoricalStructure(props);return null;}';
 const {code}=await transform(moduleSource,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const evidence={record:{entryId:'entry'},recordedAt:'2026-01-01',origin:{revision:0},content:'parsed-coordinate-map-bundled'},correspondence={queryOrigin:{revision:0},mapping:{status:'exact-sequence',reason:'Stored A',mapped:[{codon:'AAA'}],unavailable:[{start:2,end:3,reason:'coordinates absent'}]},queryContext:{protein:'MK'},validationScope:{transcript:'Declared annotation context',referenceFlanks:'No external flanks'}};
 const canvas={width:20,height:20},root=createRoot(canvas),previousFetch=globalThis.fetch,previousAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.fetch=()=>{throw Error('Historical component must not make network requests');};
 const walk=(node,predicate)=>{if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of node.children||[]){const found=walk(child,predicate);if(found)return found;}return null;};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Mounted,{evidence,correspondence})));
  assert.ok(walk(globalThis.__historicalTree,node=>node.props?.['aria-label']==='Stored structure correspondence'));
  const button=walk(globalThis.__historicalTree,node=>node.type==='button'&&node.children.includes('Export stored structure correspondence'));await act(async()=>button.props.onClick());assert.deepEqual(JSON.parse(downloads[0][1]),correspondence);
  await act(async()=>root.render(React.createElement(Mounted,{evidence,correspondence:null})));assert.equal(walk(globalThis.__historicalTree,node=>node.props?.['aria-label']==='Stored structure correspondence'),null);
 }finally{await act(async()=>root.unmount());globalThis.fetch=previousFetch;globalThis.IS_REACT_ACT_ENVIRONMENT=previousAct;delete globalThis.__historicalTree;delete globalThis.__historicalDownload;}
});
