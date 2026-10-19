import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url);let source=await readFile(new URL('../src/AnnotationInspection.jsx',import.meta.url),'utf8');
source=source.replace("from 'react'",`from '${pathToFileURL(require.resolve('react')).href}'`).replace('return <div','capture(<div').replace('</div>;','</div>);return null;');
const {code}=await transform('let capture;export function setup(fn){capture=fn;}\n'+source,{loader:'jsx',format:'esm'}),module=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
test('actual annotation inspection panel distinguishes boundary/project actions, historical guard and deleted targets',async()=>{
 const old=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let tree;module.setup(value=>tree=value);
 const canvas={width:20,height:20},root=createRoot(canvas);
 function flatten(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(flatten)];}
 const all=()=>flatten(tree);
 const inspection={status:'active',annotation:{label:'Pin',status:'open'},domain:'project',assembly:'custom',contig:'example',start:0,end:0,boundary:true,boundaryLabel:'Before the first base',localTarget:{absoluteStart:100},referenceReason:'No reference mapping'};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(module.default,{inspection,isLive:true,onShowProject(){}})));
  assert.equal(all().filter(n=>n.type==='a').length,0);assert.equal(all().find(n=>n.type==='button').props.children,'Show in working construct');
  assert.ok(all().some(n=>n.type==='dt'&&n.props.children==='Boundary'));assert.equal(all().some(n=>n.type==='dt'&&n.props.children==='First base'),false);
  await act(async()=>root.render(React.createElement(module.default,{inspection,isLive:false})));assert.equal(all().find(n=>n.type==='button').props.disabled,true);
  await act(async()=>root.render(React.createElement(module.default,{inspection:{status:'deleted',annotation:{label:'Former'},reason:'Deleted annotation'},isLive:true})));assert.equal(all().filter(n=>n.type==='button'||n.type==='a').length,0);
 }finally{await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=old;}
});
