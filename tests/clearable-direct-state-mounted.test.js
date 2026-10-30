import test from 'node:test';
import assert from 'node:assert/strict';
import React,{Suspense,startTransition,useLayoutEffect} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {Group} from 'three';
import {useClearableDirectState} from '../src/use-clearable-direct-state.js';
extend({Group});

test('actual StrictMode keeps a non-null initial value through repeated initializer and effect setup',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:10,height:10},root=createRoot(canvas),commits=[];let setDirect,releases=0,renders=0;
 function Consumer(){renders++;const [value,set]=useClearableDirectState({tag:'non-null seed'});setDirect=set;useLayoutEffect(()=>{commits.push(value?.tag);},[value]);return React.createElement('group',{name:value?.tag??'empty'});}
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  await React.act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(Consumer))));
  assert.ok(renders>=2,'real StrictMode repeated render occurred');assert.equal(commits.at(-1),'non-null seed');
  await React.act(async()=>setDirect({tag:'next'},()=>releases++));assert.equal(commits.at(-1),'next');assert.equal(releases,0);
 }finally{await React.act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
 assert.equal(releases,1);
});

test('actual React suspended direct B and urgent C retain cell-only updates and exact final C',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:10,height:10},root=createRoot(canvas),released=[],commits=[];
 let setDirect,unblock,suspendB=true;
 const gate=new Promise(resolve=>{unblock=resolve;});
 function Consumer(){
  const [value,set]=useClearableDirectState({tag:'initial'});setDirect=set;
  useLayoutEffect(()=>{commits.push(value?.tag);},[value]);
  if(value?.tag==='B'&&suspendB)throw gate;
  return React.createElement('group',{name:value?.tag??'empty'});
 }
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  await React.act(async()=>root.render(React.createElement(Suspense,{fallback:null},React.createElement(Consumer))));
  await React.act(async()=>setDirect({tag:'A',unknown:{keep:'A'}},()=>released.push('A')));
  await React.act(async()=>startTransition(()=>setDirect({tag:'B',unknown:{keep:'B'}},()=>released.push('B'))));
  assert.equal(commits.at(-1),'A');assert.deepEqual(released,[]);
  await React.act(async()=>setDirect({tag:'C',unknown:{keep:'C'}},()=>released.push('C')));
  assert.equal(commits.at(-1),'C');assert.deepEqual(released,['B','A']);
  await React.act(async()=>{suspendB=false;unblock();});
  assert.equal(commits.at(-1),'C','replayed older B cannot replace direct C');
  assert.deepEqual(released,['B','A']);
  assert.throws(()=>setDirect(old=>old),/Direct state value/);
 }finally{
  await React.act(async()=>root.unmount());
  if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;
 }
 assert.deepEqual(released,['B','A','C']);
});
