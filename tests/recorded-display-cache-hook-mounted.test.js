import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useOwnedRecordedDisplayCache} from '../src/use-owned-recorded-display-cache.js';

test('actual cold Main cache hook stays absent before publisher prewarm completes',async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:20,height:20},root=createRoot(canvas),owner={};let observed='not rendered';
 function Host({publisher}){observed=useOwnedRecordedDisplayCache({publisher,owner,readFrame:()=>null});return null;}
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  for(const publisher of [undefined,null,undefined]){
   await act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(Host,{publisher}))));
   assert.equal(observed,null);
  }
 }finally{await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
