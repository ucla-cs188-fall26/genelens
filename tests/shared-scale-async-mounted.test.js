import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';

const require=createRequire(import.meta.url),url=new URL('../src/EvidenceStatus.jsx',import.meta.url);
const production=await readFile(url,'utf8'),start=production.indexOf('export function SharedScaleControl'),end=production.indexOf('  return <fieldset>',start);
let source=production.slice(0,production.indexOf('export function ScaleControl'))+production.slice(start,end)+' inspection={selected,setSelected,minimum,setMinimum,maximum,setMaximum,error,pending,apply};return null;\n}\nexport let inspection;';
source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
const {code}=await transform(source,{loader:'jsx',format:'esm'});
const component=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));

test('shared-scale production callbacks block duplicate batches, retain rejected drafts, and isolate late owner responses',async()=>{
  const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  const canvas={width:10,height:10},root=createRoot(canvas),group={units:'reads',tracks:[{id:'a',units:'reads'},{id:'b',units:'reads'}]},calls=[];
  let rejectFirst,first,second;
  const render=async(key,onSharedScale)=>act(async()=>root.render(React.createElement(component.SharedScaleControl,{key,group,onSharedScale})));
  const choose=async()=>act(async()=>{component.inspection.setSelected(['a','b']);});
  try{
    await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
    await render('owner-a',(tracks,scale)=>{calls.push({tracks,scale});return new Promise((_,reject)=>{rejectFirst=reject;});});
    await choose();await act(async()=>{component.inspection.setMinimum('-4');component.inspection.setMaximum('8');});
    const requested=[-4,8];await act(async()=>{first=component.inspection.apply(requested);});
    assert.equal(component.inspection.pending,true);assert.equal(calls.length,1);
    requested[1]=99;assert.deepEqual(calls[0].scale,[-4,8]);assert.notEqual(calls[0].tracks[0],group.tracks[0]);
    await act(async()=>{await component.inspection.apply(null);await component.inspection.apply([-1,1]);});assert.equal(calls.length,1);
    await act(async()=>{rejectFirst(new Error('Source write failed'));await first;});
    assert.equal(component.inspection.error,'Source write failed');assert.equal(component.inspection.pending,false);
    assert.equal(component.inspection.minimum,'-4');assert.equal(component.inspection.maximum,'8');assert.deepEqual(component.inspection.selected,['a','b']);
    let rejectOld;await render('owner-a',()=>new Promise((_,reject)=>{rejectOld=reject;}));
    await act(async()=>{second=component.inspection.apply([-4,8]);});assert.equal(component.inspection.pending,true);
    await render('owner-b',()=>Promise.resolve());await choose();
    assert.equal(component.inspection.pending,false);assert.equal(component.inspection.error,'');
    await act(async()=>{rejectOld(new Error('Old owner failed'));await second;});
    assert.equal(component.inspection.error,'');assert.equal(component.inspection.pending,false);
    await act(async()=>component.inspection.apply([-2,2]));assert.equal(component.inspection.error,'');
    await render('owner-b',undefined);await act(async()=>component.inspection.apply(null));assert.equal(component.inspection.error,'');
  }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});

test('shared-scale DOM disables selection, numeric fields, and both actions while saving',()=>{
  const body=production.slice(start,production.indexOf('export default function EvidenceStatus',start));
  assert.equal((body.match(/disabled=\{pending\}/g)||[]).length,3);
  assert.equal((body.match(/disabled=\{pending\|\|chosen.length/g)||[]).length,2);
  assert.match(body,/role="status">Saving shared signal scales/);
});
