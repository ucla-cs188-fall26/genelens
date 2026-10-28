import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {prepareVariantRequest} from '../shared/variant-consequences.js';
test('mounted consequence preparation gates latest sample/owner and does not decode disabled sources',async()=>{
 const url=new URL('../src/use-compact-variant-request.js',import.meta.url);let source=await readFile(url,'utf8');
 globalThis.__compactVariantReact=React;
 source=source.replace("import {useEffect,useState,useMemo} from 'react';","const {useEffect,useState,useMemo}=globalThis.__compactVariantReact;").replace("import {vcfSourceWork} from './vcf-source-worker.js';","const vcfSourceWork=(...args)=>globalThis.__compactVariantWork(...args);").replace("'../shared/variant-consequences.js'",JSON.stringify(new URL('../shared/variant-consequences.js',url).href));
 const {useCompactVariantRequest}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const pending=[];globalThis.__compactVariantWork=(_operation,payload)=>new Promise(resolve=>pending.push({payload,resolve}));
 let observed;function Mounted(props){observed=useCompactVariantRequest(props.tracks,{},props.state,props.sample,props.owner);return null;}
 const canvas={width:20,height:20},root=createRoot(canvas),prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let props={tracks:[{id:'source',sourceVersion:'hash',vcfDataset:{sourceSha256:'hash',parserVersion:'2',context:{}}}],state:{genome:'hg19',chrom:'chr1',start:0,reference:'AAAA'},sample:'A',owner:'ownerA'};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Mounted,props)));};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});assert.match(observed.reason,/loading/);
  await render({sample:'B',owner:'ownerB'});assert.equal(pending.length,2);assert.equal(observed.scope.sample,'B');assert.match(observed.reason,/loading/);
  const latest=prepareVariantRequest(props.state,[],'B');await act(async()=>pending[1].resolve(latest));assert.deepEqual(observed,latest);
  await act(async()=>pending[0].resolve(prepareVariantRequest(props.state,[],'A')));assert.deepEqual(observed,latest);
  await render({state:{...props.state,reference:'CCCC'}});assert.equal(pending.length,3);assert.match(observed.reason,/loading/);
  await render({state:{...props.state,reference:'GGGG'}});assert.equal(pending.length,4);assert.match(observed.reason,/loading/);
  await act(async()=>pending[2].resolve(latest));assert.match(observed.reason,/loading/);
  await act(async()=>pending[3].resolve(latest));assert.deepEqual(observed,latest);
  await render({tracks:[{...props.tracks[0],enabled:false}]});assert.equal(observed,null);assert.equal(pending.length,4);
  await render({tracks:[{...props.tracks[0],enabled:true}],owner:'history-owner'});assert.equal(pending.length,5);assert.match(observed.reason,/loading/);
  await act(async()=>root.unmount());await act(async()=>pending[4].resolve(latest));
 }finally{await act(async()=>root.unmount());delete globalThis.__compactVariantWork;delete globalThis.__compactVariantReact;globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
