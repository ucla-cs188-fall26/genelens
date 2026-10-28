import {workspaceLayoutKey,workspaceLayoutRecord} from '../shared/workspace-layout-preferences.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useLayoutPreferences} from '../src/use-layout-preferences.js';

test('tutorial local setup reads actual pointer/composition barriers before any presentation mutation',async()=>{
  const names=['window','document','localStorage','requestAnimationFrame','cancelAnimationFrame','IS_REACT_ACT_ENVIRONMENT'];
  const previous=Object.fromEntries(names.map(name=>[name,globalThis[name]]));
  const listeners=new Map(),values=new Map(),frames=new Map();let serial=0,current;
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  globalThis.window={addEventListener:(name,callback)=>listeners.set(name,callback),removeEventListener:(name,callback)=>{if(listeners.get(name)===callback)listeners.delete(name);}};
  globalThis.document={activeElement:null,getElementById:()=>null,querySelectorAll:()=>[]};
  globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value))};
  globalThis.requestAnimationFrame=callback=>{frames.set(++serial,callback);return serial;};
  globalThis.cancelAnimationFrame=id=>frames.delete(id);
  const canvas={width:10,height:10},root=createRoot(canvas),user={id:'tutorial-barrier',newSession:false},legacy={dockOpen:false};
  function Harness(){current=useLayoutPreferences(user,legacy,'layout-fixture');return null;}
  let applied=0;
  const setup=()=>current.runLocalPresentation(()=>{applied++;current.setPresentationForLayout('studio',{dockOpen:true,menuOpen:true});});
  const saved=()=>values.get(workspaceLayoutKey("tutorial-barrier",'layout-fixture'));
  const event=(type,detail={})=>listeners.get(type)({type,...detail});
  try{
    await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
    await act(async()=>root.render(React.createElement(Harness)));
    const initial=saved();
    event('pointerdown',{pointerId:1,buttons:1});
    assert.throws(setup,/apply setup again/);assert.equal(applied,0);assert.equal(saved(),initial);
    event('pointerup',{pointerId:1,buttons:0});
    event('compositionstart');assert.throws(setup,/apply setup again/);assert.equal(applied,0);assert.equal(saved(),initial);
    event('compositionend');
    // A requested switch also blocks setup until the owning pointer releases.
    event('pointerdown',{pointerId:2,buttons:1});
    await act(async()=>current.requestLayout('immersive'));
    event('pointerup',{pointerId:2,buttons:0});
    assert.throws(setup,/apply setup again/);assert.equal(applied,0);
    await act(async()=>{for(const [id,callback] of [...frames]){frames.delete(id);callback();}});
    assert.equal(current.layout,'immersive');
    await act(async()=>setup());
    assert.equal(applied,1);assert.equal(current.layout,'immersive');assert.equal(current.presentation.dockOpen,false);
    const stored=JSON.parse(saved());assert.equal(stored.arrangements.studio.dockOpen,true);assert.equal(stored.arrangements.studio.menuOpen,true);
  }finally{
    await act(async()=>root.unmount());
    for(const [name,value] of Object.entries(previous)){if(value===undefined)delete globalThis[name];else globalThis[name]=value;}
  }
});
