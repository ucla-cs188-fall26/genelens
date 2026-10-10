import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url),THREE=require('three');
extend(THREE);
const url=new URL('../src/StableLine.jsx',import.meta.url);
const lineSource=(await readFile(url,'utf8')).replace(/from\s+(['"])([^'"]+)\1/g,
  (_,quote,specifier)=>`from ${quote}${specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href}${quote}`);
const lineCode=await transform(lineSource,{loader:'jsx',format:'esm'});
const lineUrl='data:text/javascript;base64,'+Buffer.from(lineCode.code).toString('base64');
const source=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8');
const start=source.indexOf('function StudioGrid('),end=source.indexOf('export default function GenomeScene(',start);
assert.ok(start>=0&&end>start);
const component=`import React,{useMemo,useLayoutEffect} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
import THREE from ${JSON.stringify(pathToFileURL(require.resolve('three')).href)};
import Line from ${JSON.stringify(lineUrl)};
${source.slice(start,end)}
export default StudioGrid;`;
const {code}=await transform(component,{loader:'jsx',format:'esm'});
const {default:StudioGrid}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));

test('actual grid retains axis GPU resources across scene rerenders and theme/viewport changes',async()=>{
  const oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  const canvas={width:640,height:480},root=createRoot(canvas);let scene;
  const render=async light=>act(async()=>root.render(React.createElement(StudioGrid,{light})));
  try{
    await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:640,height:480,top:0,left:0},frameloop:'never',dpr:1,onCreated:state=>{scene=state.scene;}});
    await render(false);
    const [grid,...axes]=scene.children[0].children;
    const geometry=axes.map(axis=>axis.geometry),materials=axes.map(axis=>axis.material);
    const disposals=[0,0];geometry.forEach((g,i)=>g.addEventListener('dispose',()=>disposals[i]++));
    const versions=geometry.map(g=>g.getAttribute('instanceStart').data.version);
    for(let i=0;i<20;i++)await render(false);
    await render(true);
    assert.equal(grid.material.color.getHex(),0x8d9cab);assert.equal(grid.material.opacity,.24);
    await act(async()=>root.configure({size:{width:800,height:600,top:0,left:0},frameloop:'never'}));
    await render(false);
    assert.equal(grid.material.color.getHex(),0x3f474f);assert.equal(grid.material.opacity,.2);
    for(const [i,axis]of axes.entries()){
      assert.equal(axis.geometry,geometry[i]);assert.equal(axis.material,materials[i]);
      assert.equal(axis.geometry.getAttribute('instanceStart').data.version,versions[i]);
      assert.deepEqual(axis.material.resolution.toArray(),[800,600]);
      assert.equal(axis.userData.diagnosticRole,'decorative-grid');
      assert.equal(axis.material.linewidth,1);assert.equal(axis.material.opacity,.35);
    }
    assert.deepEqual(disposals,[0,0]);
    await act(async()=>root.render(null));assert.deepEqual(disposals,[1,1]);
  }finally{await act(async()=>root.unmount());if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
});
