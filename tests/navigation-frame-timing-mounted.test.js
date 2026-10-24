import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot,useFrame,useThree} from '@react-three/fiber';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';

test('actual Fiber callbacks bracket rendering and retire replaced measurements',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const Component=(await import(await actualJsxCompiler()(new URL('../src/NavigationFrameTiming.jsx',import.meta.url)))).default;
 const canvas={width:20,height:20},root=createRoot(canvas),events=[];let state;
 function Work(){state=useThree();useFrame(()=>events.push('work'));return null;}
 const measure=name=>({isCurrent:()=>true,mark:stage=>{events.push(name+':'+stage);return true;}});
 const first=measure('first'),second=measure('second');
 try{
  await root.configure({gl:{domElement:canvas,render(scene,camera){events.push('render');scene.onAfterRender(this,scene,camera);},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=measurement=>act(async()=>root.render(React.createElement(React.Fragment,null,React.createElement(Component,{measurement}),React.createElement(Work))));
  await render(first);state.advance(1,false);
  assert.deepEqual(events,['first:critical-frame-start','work','render','first:critical-frame-end']);
  events.length=0;state.advance(2,false);assert.deepEqual(events,['work','render']);
  await render(second);events.length=0;state.advance(3,false);
  assert.deepEqual(events,['second:critical-frame-start','work','render','second:critical-frame-end']);
  await render(null);events.length=0;state.advance(4,false);assert.deepEqual(events,['work','render']);
 }finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});
