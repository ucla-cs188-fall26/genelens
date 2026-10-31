import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {PerspectiveCamera} from 'three';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
import {useViewerKeyboard} from '../src/use-viewer-keyboard.js';

test('actual committed hook and R3F reader retire old callbacks through owner ABA and unmount',async()=>{
 const previous={act:globalThis.IS_REACT_ACT_ENVIRONMENT,raf:globalThis.requestAnimationFrame,caf:globalThis.cancelAnimationFrame};
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const frames=new Map(),listeners=new Map(),applied=[],providers=[];let next=0,root;
 globalThis.requestAnimationFrame=fn=>{frames.set(++next,fn);return next;};
 globalThis.cancelAnimationFrame=id=>frames.delete(id);
 const element={ownerDocument:{},closest:()=>null,addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:(type,fn)=>{if(listeners.get(type)===fn)listeners.delete(type);}};
 element.ownerDocument.activeElement=element;const elementRef={current:element};
 const compile=actualJsxCompiler();
 const {default:Projection}=await import(await compile(new URL('../src/ViewerProjection.jsx',import.meta.url)));
 let currentProvider=null;
 const register=(read,owner)=>{currentProvider=read;providers.push({read,owner});return()=>{if(currentProvider===read)currentProvider=null;};};
 const applyView=view=>applied.push(view),ownerA={},ownerB={};
 const contextA={owner:ownerA,enabled:true,view:{center:500,span:200},readProjection:()=>currentProvider?.()};
 function Consumer({context}){
  useViewerKeyboard({elementRef,context,applyView});
  return React.createElement(Projection,{register,owner:context.owner,view:context.view,strand:'+',level:'sequence'});
 }
 const key=()=>listeners.get('keydown')({key:'ArrowRight',repeat:true,target:element,composedPath:()=>[element],preventDefault(){}});
 try{
  const camera=new PerspectiveCamera(36,1,.1,1000);camera.position.set(0,0,30);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  root=createRoot({width:20,height:20});
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},camera,size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(Consumer,{context:contextA}))));
  assert.ok(currentProvider());const originalReader=currentProvider;
  key();const retired=[...frames.values()].at(-1);
  await act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(Consumer,{context:{...contextA,owner:ownerB}}))));
  assert.equal(originalReader(),null);retired();assert.equal(applied.length,0);
  await act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(Consumer,{context:contextA}))));
  retired();assert.equal(applied.length,0);assert.notEqual(currentProvider,originalReader);
  key();const accepted=[...frames.values()].at(-1);accepted();assert.equal(applied.at(-1).center,520);
  key();const modalRetired=[...frames.values()].at(-1);
  await act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(Consumer,{context:{...contextA,modal:true}}))));
  modalRetired();assert.equal(applied.length,1);
  const finalReader=currentProvider;await act(async()=>root.unmount());root=null;
  assert.equal(finalReader(),null);assert.equal(currentProvider,null);assert.equal(listeners.size,0);
  assert.ok(providers.every(item=>item.read()===null));
 }finally{
  if(root)await act(async()=>root.unmount());
  for(const [key,value]of Object.entries({IS_REACT_ACT_ENVIRONMENT:previous.act,requestAnimationFrame:previous.raf,cancelAnimationFrame:previous.caf})){
   if(value===undefined)delete globalThis[key];else globalThis[key]=value;
  }
 }
});
