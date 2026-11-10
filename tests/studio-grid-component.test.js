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

const interactionSource=await readFile(new URL('../src/SceneInteraction.jsx',import.meta.url),'utf8');
const selectionStart=interactionSource.indexOf('function SelectionLine('),selectionEnd=interactionSource.indexOf('/** A single DOM',selectionStart);
assert.ok(selectionStart>=0&&selectionEnd>selectionStart);
const selectionCode=await transform(`import React,{useMemo} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
import THREE from ${JSON.stringify(pathToFileURL(require.resolve('three')).href)};
import Line from ${JSON.stringify(lineUrl)};
${interactionSource.slice(selectionStart,selectionEnd)}
export {SelectionBand};export default SelectionLine;`,{loader:'jsx',format:'esm'});
const {default:SelectionLine,SelectionBand}=await import('data:text/javascript;base64,'+Buffer.from(selectionCode.code).toString('base64'));

test('actual selection lines retain unchanged geometry and immediately update every projected endpoint',async()=>{
  const oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  const canvas={width:640,height:480},root=createRoot(canvas);let scene;
  const render=async props=>act(async()=>root.render(React.createElement(SelectionLine,props)));
  const point=(line,name)=>{const a=line.geometry.getAttribute(name);return [a.getX(0),a.getY(0),a.getZ(0)];};
  const close=(actual,expected)=>actual.forEach((x,i)=>assert.ok(Math.abs(x-expected[i])<1e-6));
  try{
    await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:640,height:480,top:0,left:0},frameloop:'never',dpr:1,onCreated:state=>{scene=state.scene;}});
    let props={start:-3,end:4};await render(props);
    const line=scene.children[0],initial=line.geometry,material=line.material;let disposals=0;
    initial.addEventListener('dispose',()=>disposals++);
    for(let i=0;i<20;i++)await render({...props});
    assert.equal(line.geometry,initial);assert.equal(disposals,0);
    close(point(line,'instanceStart'),[-3,-1.9,.03]);close(point(line,'instanceEnd'),[4,-1.9,.03]);
    await render({...props,lineWidth:4});assert.equal(line.geometry,initial);assert.equal(material.linewidth,4);
    // Separate changes exercise both horizontal endpoints and both vertical bounds.
    for(const patch of [{start:-2},{end:5},{bottom:-2.1},{top:2},{start:5,end:5},{start:-5,end:-5}]){
      const previous=line.geometry;props={...props,...patch};await render(props);
      assert.notEqual(line.geometry,previous);assert.equal(line.material,material);
      close(point(line,'instanceStart'),[props.start,props.bottom??-1.9,.03]);
      close(point(line,'instanceEnd'),[props.end,props.top??props.bottom??-1.9,.03]);
      const updated=line.geometry;await render({...props});assert.equal(line.geometry,updated);
    }
    assert.equal(disposals,1);assert.equal(material.color.getHex(),0x63d9ff);
    let finalDisposals=0;line.geometry.addEventListener('dispose',()=>finalDisposals++);
    await act(async()=>root.render(null));assert.equal(finalDisposals,1);
  }finally{await act(async()=>root.unmount());if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
});

test('selection band uses a faint committed overlay and a brighter active replacement preview',async()=>{
  const oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  const canvas={width:640,height:480},root=createRoot(canvas);let scene;
  try{
    await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:640,height:480,top:0,left:0},frameloop:'never',dpr:1,onCreated:state=>{scene=state.scene;}});
    await act(async()=>root.render(React.createElement(SelectionBand,{start:-3,end:4})));let band=scene.children[0].children.find(node=>node.isMesh);assert.equal(band.material.color.getHex(),0x789cff);assert.equal(band.material.opacity,.09);assert.deepEqual(band.scale.toArray(),[7,4.15,1]);
    await act(async()=>root.render(React.createElement(SelectionBand,{start:-1,end:2,active:true})));band=scene.children[0].children.find(node=>node.isMesh);assert.equal(band.material.color.getHex(),0x35e1ff);assert.equal(band.material.opacity,.18);assert.deepEqual(band.scale.toArray(),[3,4.15,1]);
  }finally{await act(async()=>root.unmount());if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
});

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
