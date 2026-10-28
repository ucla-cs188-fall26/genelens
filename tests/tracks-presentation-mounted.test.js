import {workspaceLayoutKey,workspaceLayoutRecord} from '../shared/workspace-layout-preferences.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useLayoutPreferences} from '../src/use-layout-preferences.js';
import {dockVisibility} from '../shared/layout-preferences.js';
test('actual layout hook persists independent tracks flags without changing the other layout or legacy view',async()=>{
 const previous=Object.fromEntries(['window','document','localStorage','requestAnimationFrame','cancelAnimationFrame','IS_REACT_ACT_ENVIRONMENT'].map(key=>[key,globalThis[key]]));
 const values=new Map(),listeners=new Map(),user={id:'tracks-hook'},legacy={dockOpen:false,sequence2d:true},before=structuredClone(legacy);let current;
 values.set(workspaceLayoutKey('tracks-hook','layout-fixture'),JSON.stringify(workspaceLayoutRecord('tracks-hook','layout-fixture',{layout:'studio',arrangements:{studio:{dockOpen:true},immersive:{dockOpen:false}}})));
 Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true,window:{addEventListener(name,fn){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);},removeEventListener(name,fn){listeners.get(name)?.delete(fn);}},document:{activeElement:null,getElementById(){return null;},querySelectorAll(){return [];}},localStorage:{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)},requestAnimationFrame:()=>1,cancelAnimationFrame(){}});
 const canvas={width:20,height:20},root=createRoot(canvas);
 function Harness(){current=useLayoutPreferences(user,legacy,'layout-fixture');return null;}
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));
  assert.deepEqual(dockVisibility(current.presentation),{editorOpen:true,tracksVisible:true,containerOpen:true});
  await act(async()=>current.setPresentation(old=>({tracksOpen:!old.tracksOpen})));
  assert.deepEqual(dockVisibility(current.presentation),{editorOpen:true,tracksVisible:false,containerOpen:true});
  await act(async()=>current.setPresentationForLayout('immersive',{tracksOpen:true}));
  const saved=JSON.parse(values.get(workspaceLayoutKey("tracks-hook",'layout-fixture')));assert.equal(saved.arrangements.studio.dockOpen,true);assert.equal(saved.arrangements.studio.tracksOpen,false);assert.equal(saved.arrangements.immersive.dockOpen,false);assert.equal(saved.arrangements.immersive.tracksOpen,true);assert.deepEqual(legacy,before);
 }finally{await act(async()=>root.unmount());for(const [key,value]of Object.entries(previous)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
});
