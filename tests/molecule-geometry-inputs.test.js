import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';

const require=createRequire(import.meta.url);
const source=await readFile(new URL('../src/SceneMolecularRenderers.jsx',import.meta.url),'utf8');
const start=source.indexOf('  const span = view.span,',source.indexOf('function Molecule('));
const end=source.indexOf('  const guideComplexes=',start);
assert.ok(start>=0&&end>start);
// Execute the actual production memo derivation in React, not a copied formula.
const module=`import {useMemo} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
import THREE from ${JSON.stringify(pathToFileURL(require.resolve('three')).href)};
import {createSequenceBaseLookup} from ${JSON.stringify(new URL('../shared/sequence-navigation.js',import.meta.url).href)};
import {useReferenceMolecularControl} from ${JSON.stringify(new URL('../src/use-reference-molecular-control.js',import.meta.url).href)};
export function useInputs({view,state,data,detail,transition,budget,userId,referenceSourceReceipt}){
${source.slice(start,end)}
return {geometryPoints,points,lines};}`;
const {useInputs}=await import('data:text/javascript;base64,'+Buffer.from(module).toString('base64'));

test('actual Molecule derivation retains geometry but refreshes DNA and reference ownership',async()=>{
  const oldAct=globalThis.IS_REACT_ACT_ENVIRONMENT;
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  const canvas={width:20,height:20},root=createRoot(canvas);
  let result,props={view:{center:102,span:4},state:{genome:'hg38',chrom:'chr1',start:100,sequence:'ACGT'},data:{genome:'hg38',chrom:'chr1',start:100,end:106,sequence:'NNNNNN'},
    detail:{detailed:true,labels:true,skeleton:false},transition:{from:'straight',to:'straight',t:1},budget:{geometrySamples:180}};
  function Harness(){result=useInputs(props);return null;}
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness)));};
  try{
    await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
    await render({});const initial=result;
    assert.equal(result.points.map(p=>p.base).join(''),'ACGT');
    await render({state:{...props.state,sequence:'TCGT'}});
    assert.equal(result.geometryPoints,initial.geometryPoints);assert.equal(result.lines,initial.lines);
    assert.equal(result.points.map(p=>p.base).join(''),'TCGT');assert.notEqual(result.points,initial.points);
    await render({state:{...props.state,start:101,sequence:'G'}});
    assert.equal(result.geometryPoints,initial.geometryPoints);assert.equal(result.lines,initial.lines);
    assert.equal(result.points.map(p=>p.base).join(''),'NGNN');assert.equal(result.points[0].index,-1);
    await render({data:{...props.data,start:100,end:104,sequence:'ATCC'}});
    assert.equal(result.points.map(p=>p.base).join(''),'AGCC');assert.equal(result.lines,initial.lines);
    await render({view:{...props.view,center:103}});
    assert.notEqual(result.geometryPoints,initial.geometryPoints);assert.notEqual(result.lines,initial.lines);
    assert.equal(result.points[0].coord,101.5);
    const moved=result;
    await render({transition:{from:'straight',to:'helix',t:.5}});
    assert.notEqual(result.geometryPoints,moved.geometryPoints);assert.notDeepEqual(result.lines,moved.lines);
  }finally{await act(async()=>root.unmount());if(oldAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=oldAct;}
});
