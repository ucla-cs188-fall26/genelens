import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {sequenceGC,useSequenceGC} from '../src/use-sequence-gc.js';

test('GC formatting retains uppercase-only matching, empty and rounding semantics',()=>{
 for(const [sequence,expected] of [['','0'],['gcacgt','0.0'],['GC','100.0'],['GAA','33.3'],['GCAA','50.0'],['NRYgcG','16.7']])assert.equal(sequenceGC(sequence),expected);
});

test('mounted production GC memo scans only changed viewed DNA, not unrelated render context',async()=>{
 const descriptor=Object.getOwnPropertyDescriptor(String.prototype,'match'),priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT;
 let scans=0,value,props={sequence:'ACGT'.repeat(25000)};
 const canvas={width:20,height:20},root=createRoot(canvas);
 function Harness(){value=useSequenceGC(props.sequence);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness)));};
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  Object.defineProperty(String.prototype,'match',{...descriptor,value:function(pattern){if(pattern instanceof RegExp&&pattern.source==='[GC]'&&pattern.flags==='g')scans++;return descriptor.value.call(this,pattern);}});
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await render({});assert.equal(value,'50.0');assert.equal(scans,1);
  for(const patch of [{selection:{start:1,end:2}},{view:{center:300}},{draft:'TTTT'},{owner:'other'},{history:3},{source:'other'}])await render(patch);
  assert.equal(scans,1,'Unchanged primitive DNA reuses the actual hook memo');assert.equal(value,'50.0');
  for(const [patch,expected,count] of [[{sequence:'GAAA'},'25.0',2],[{history:1,sequence:'GGAA'},'50.0',3],[{source:'new',sequence:'GGGA'},'75.0',4],[{sequence:''},'0',4]]){await render(patch);assert.equal(value,expected);assert.equal(scans,count);}
 }finally{await act(async()=>root.unmount());Object.defineProperty(String.prototype,'match',descriptor);if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;}
});
