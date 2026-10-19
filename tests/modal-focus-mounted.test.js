import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {useModalFocus} from '../src/use-modal-focus.js';
import {fixture} from './helpers/modal-focus-fixture.js';
test('actual mounted modal focus hook owns lifecycle, current close callback and child handoff',async()=>{
 const f=fixture(),priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,priorRAF=globalThis.requestAnimationFrame,tasks=[];let events,closed=0;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.requestAnimationFrame=fn=>{tasks.push(fn);return tasks.length;};
 const canvas={width:20,height:20},root=createRoot(canvas);
 function Harness({onClose}){const dialog=useRef(f.element),close=useRef(f.close);events=useModalFocus(dialog,close,onClose,f.doc);return null;}
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Harness,{onClose:()=>closed++})));assert.equal(f.doc.activeElement,f.close);
  await act(async()=>root.render(React.createElement(Harness,{onClose:()=>closed+=10})));events.onKeyDown(f.key('Escape'));assert.equal(closed,10);
  events.onClickCapture();f.fallback.focus();assert.equal(f.doc.activeElement,f.fallback);
  await act(async()=>root.unmount());f.element.isConnected=false;for(const child of f.element.children)child.isConnected=false;
  while(tasks.length)tasks.shift()();assert.equal(f.doc.activeElement,f.fallback);assert.equal(f.listeners.size,0);
 }finally{await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;if(priorRAF===undefined)delete globalThis.requestAnimationFrame;else globalThis.requestAnimationFrame=priorRAF;}
});
