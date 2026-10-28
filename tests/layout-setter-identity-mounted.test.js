import {workspaceLayoutKey,workspaceLayoutRecord} from '../shared/workspace-layout-preferences.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useLayoutPreferences} from '../src/use-layout-preferences.js';

test('actual layout setters stay stable across unrelated renders while reading latest scoped arrangements and focus metadata',async()=>{
 const prior={window:globalThis.window,document:globalThis.document,localStorage:globalThis.localStorage,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 const listeners=new Map(),frames=new Map(),values=new Map();let nextFrame=0,current,storageWrites=0;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.window={addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:(name,fn)=>{if(listeners.get(name)===fn)listeners.delete(name);}};
 globalThis.document={activeElement:null,getElementById:()=>null,querySelectorAll:()=>[]};
 globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>{storageWrites++;values.set(key,String(value));}};
 globalThis.requestAnimationFrame=fn=>{const id=++nextFrame;frames.set(id,fn);return id;};globalThis.cancelAnimationFrame=id=>frames.delete(id);
 const canvas={width:20,height:20},root=createRoot(canvas),user={id:'layout-user',newSession:false},legacyView={dockOpen:true};
 function Harness({unrelated=0}){void unrelated;current=useLayoutPreferences(user,legacyView,'layout-fixture');return null;}
 const render=async unrelated=>act(async()=>root.render(React.createElement(Harness,{unrelated})));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render(0);
  const scoped=current.setPresentationForLayout,active=current.setPresentation;
  const beforeAbort=storageWrites,unchanged=current.presentation;
  await act(async()=>active(()=>null));
  assert.equal(storageWrites,beforeAbort,'A denied functional presentation update must not persist');
  assert.ok(current.presentation===unchanged,'A denied functional update must preserve literal presentation');
  for(let index=1;index<=5;index++){await render(index);assert.equal(current.setPresentationForLayout,scoped);assert.equal(current.setPresentation,active);}
  await act(async()=>scoped('studio',{windowSizes:{history:{width:500,height:400}}}));
  await act(async()=>scoped('studio',old=>({windowSizes:{...old.windowSizes,tools:{width:650,height:450}}})));
  assert.deepEqual(current.presentation.windowSizes,{history:{width:500,height:400},tools:{width:650,height:450}});
  const oldStudioCallback=size=>scoped('studio',old=>({windowSizes:{...old.windowSizes,history:size}}));
  await act(async()=>current.requestLayout('immersive'));assert.equal(current.layout,'immersive');assert.equal(current.setPresentationForLayout,scoped);assert.equal(current.setPresentation,active);
  await act(async()=>active({windowSizes:{history:{width:700,height:550}}}));
  await act(async()=>oldStudioCallback({width:520,height:420}));assert.deepEqual(current.presentation.windowSizes,{history:{width:700,height:550}},'Old-layout completion cannot write the active immersive window');
  const stored=JSON.parse(values.get(workspaceLayoutKey("layout-user",'layout-fixture')));assert.deepEqual(stored.arrangements.studio.windowSizes,{history:{width:520,height:420},tools:{width:650,height:450}});assert.deepEqual(stored.arrangements.immersive.windowSizes,{history:{width:700,height:550}});
  // Focus persistence writes metadata without a visible render. Stable setters
  // must read latest.current, not an older captured presentation snapshot.
  await act(async()=>listeners.get('focusin')({target:{id:'retained-focus',getAttribute:()=>null,closest:()=>null}}));
  await act(async()=>active(old=>{assert.deepEqual(old.lastFocus,{kind:'id',value:'retained-focus'});return {shelfDensity:'compact'};}));assert.equal(current.presentation.shelfDensity,'compact');assert.deepEqual(current.presentation.lastFocus,{kind:'id',value:'retained-focus'});
  await act(async()=>current.requestLayout('studio'));assert.equal(current.presentation.windowSizes.history.height,420);assert.equal(current.presentation.windowSizes.tools.height,450);assert.equal(current.setPresentationForLayout,scoped);assert.equal(current.setPresentation,active);
 }finally{
  await act(async()=>root.unmount());
  for(const [key,value] of Object.entries(prior)){if(key==='act'){globalThis.IS_REACT_ACT_ENVIRONMENT=value;continue;}if(value===undefined)delete globalThis[key];else globalThis[key]=value;}
 }
});
