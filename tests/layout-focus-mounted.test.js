import {workspaceLayoutKey,workspaceLayoutRecord} from '../shared/workspace-layout-preferences.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useLayoutPreferences} from '../src/use-layout-preferences.js';

// Actual production hook + installed React renderer. DOM focus notifications
// and RAF delivery are controlled to prove ownership ordering; this is not a
// claim about native browser accessibility or the original parity failure.
async function mounted(run){
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const keys=['window','document','localStorage','requestAnimationFrame','cancelAnimationFrame'],originals=new Map(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 const listeners=new Map(),frames=new Map(),storage=new Map(),nodes=[];let counter=0,current,renders=0;
 const document={activeElement:null,getElementById:id=>nodes.find(node=>node.id===id),querySelectorAll:()=>nodes.filter(node=>node.label)};
 const window={addEventListener:(name,fn)=>{if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);},removeEventListener:(name,fn)=>listeners.get(name)?.delete(fn)};
 const emit=(name,event)=>{for(const listener of listeners.get(name)||[])listener(event);};
 const node=(id='',label=null,layout=false)=>{const value={id,label,tagName:'BUTTON',disabled:false,isContentEditable:false,getAttribute:key=>key==='aria-label'?label:null,closest:selector=>selector==='[aria-label="Workspace layout"]'&&layout?{}:null,getClientRects:()=>[{}],focus(){document.activeElement=value;emit('focusin',{target:value});}};nodes.push(value);return value;};
 const saved=node('saved-design'),toggle=node('',null,true),action=node();
 storage.set(workspaceLayoutKey('owner','layout-fixture'),JSON.stringify(workspaceLayoutRecord('owner','layout-fixture',{layout:'studio',arrangements:{studio:{lastFocus:{kind:'id',value:'saved-design'}},immersive:{lastFocus:{kind:'id',value:'saved-design'}}}})));
 Object.assign(globalThis,{window,document,localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},requestAnimationFrame:fn=>{const id=++counter;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id)});
 const canvas={width:20,height:20},root=createRoot(canvas),legacy={};let user={id:'owner'};
 function Harness(){renders++;current=useLayoutPreferences(user,legacy,'layout-fixture');return null;}
 const flush=async()=>{const pending=[...frames.values()];frames.clear();await act(async()=>{for(const callback of pending)callback(0);});};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Harness)));await flush();
  await run({get current(){return current;},get renders(){return renders;},rerender:()=>act(async()=>root.render(React.createElement(Harness,{probe:renders}))),switchUser:next=>act(async()=>{user=next;root.render(React.createElement(Harness));}),storage,node,document,saved,toggle,action,emit,flush,frames});
 }finally{await act(async()=>root.unmount());assert.equal(frames.size,0,'unmount cancels deferred layout and focus frames');for(const [key,descriptor]of originals){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}
}
test('mounted layout restore cannot steal newer unlabeled action focus after RAF scheduled',()=>mounted(async f=>{
 await act(async()=>{f.toggle.focus();f.current.requestLayout('immersive');});assert.ok(f.frames.size);
 await act(async()=>f.action.focus());await f.flush();assert.equal(f.document.activeElement,f.action);
}));
test('mounted layout restore cannot steal focus acquired before layout effect schedules RAF',()=>mounted(async f=>{
 await act(async()=>{f.toggle.focus();f.current.requestLayout('immersive');f.action.focus();});await f.flush();assert.equal(f.document.activeElement,f.action);
}));
test('mounted layout toggle focus still restores the saved destination control',()=>mounted(async f=>{
 await act(async()=>{f.toggle.focus();f.current.requestLayout('immersive');});await f.flush();assert.equal(f.document.activeElement,f.saved);
}));
test('mounted pointer-delayed switch retains later focus intent and latest layout request',()=>mounted(async f=>{
 await act(async()=>{f.toggle.focus();f.emit('pointerdown',{pointerId:1,buttons:1});f.current.requestLayout('immersive');});assert.equal(f.current.layout,'studio');
 await act(async()=>f.action.focus());await act(async()=>f.emit('pointerup',{pointerId:1,buttons:0}));assert.equal(f.current.layout,'studio','capture listener and its microtasks must not switch before target release');await f.flush();assert.equal(f.current.layout,'immersive');await f.flush();assert.equal(f.document.activeElement,f.action);
 await act(async()=>{f.toggle.focus();f.current.requestLayout('studio');});const obsolete=[...f.frames.values()];
 await act(async()=>f.current.requestLayout('immersive'));await act(async()=>{for(const callback of obsolete)callback(0);});assert.equal(f.document.activeElement,f.toggle);await f.flush();assert.equal(f.document.activeElement,f.saved);
}));

test('deferred layout rechecks newer gesture ownership and applies only latest request',()=>mounted(async f=>{
 await act(async()=>{f.emit('pointerdown',{pointerId:1,buttons:1});f.current.requestLayout('immersive');f.emit('pointerup',{pointerId:1,buttons:0});});
 assert.equal(f.current.layout,'studio');
 await act(async()=>f.emit('pointerdown',{pointerId:2,buttons:1}));await f.flush();assert.equal(f.current.layout,'studio');
 await act(async()=>{f.current.requestLayout('studio');f.current.requestLayout('immersive');f.emit('pointerup',{pointerId:2,buttons:0});});
 assert.equal(f.current.layout,'studio');await f.flush();assert.equal(f.current.layout,'immersive');
}));

test('composition completion waits for target handlers and respects a newer composition',()=>mounted(async f=>{
 await act(async()=>{f.emit('compositionstart',{});f.current.requestLayout('immersive');f.emit('compositionend',{});});
 assert.equal(f.current.layout,'studio');
 await act(async()=>f.emit('compositionstart',{}));await f.flush();assert.equal(f.current.layout,'studio');
 await act(async()=>f.emit('compositionend',{}));assert.equal(f.current.layout,'studio');await f.flush();assert.equal(f.current.layout,'immersive');
}));

test('unmount cancels a queued gesture-release layout frame',()=>mounted(async f=>{
 await act(async()=>{f.emit('pointerdown',{pointerId:3,buttons:1});f.current.requestLayout('immersive');f.emit('pointerup',{pointerId:3,buttons:0});});
 assert.equal(f.current.layout,'studio');assert.ok(f.frames.size,'release frame is pending before unmount');
}));

test('focus history persists without presentation render and survives unrelated renders and layout roundtrip',()=>mounted(async f=>{
 const target=f.node('new-focus'),before=f.renders;
 await act(async()=>target.focus());assert.equal(f.renders,before,'focus metadata alone cannot render the App owner');
 assert.deepEqual(JSON.parse(f.storage.get(workspaceLayoutKey("owner",'layout-fixture'))).arrangements.studio.lastFocus,{kind:'id',value:'new-focus'});
 await f.rerender();await act(async()=>f.current.setPresentation({dockHeight:40}));
 assert.deepEqual(JSON.parse(f.storage.get(workspaceLayoutKey("owner",'layout-fixture'))).arrangements.studio.lastFocus,{kind:'id',value:'new-focus'});
 await act(async()=>{f.toggle.focus();f.current.requestLayout('immersive');});await f.flush();
 await act(async()=>{f.toggle.focus();f.current.requestLayout('studio');});await f.flush();assert.equal(f.document.activeElement,target);
}));

test('focus persistence still reports storage failure and clears it on a successful write',()=>mounted(async f=>{
 const write=localStorage.setItem;localStorage.setItem=()=>{throw Error('quota');};
 await act(async()=>f.node('failed-focus').focus());assert.match(f.current.storageError,/cannot be saved/);
 localStorage.setItem=write;await act(async()=>f.node('recovered-focus').focus());assert.equal(f.current.storageError,'');
 assert.equal(JSON.parse(f.storage.get(workspaceLayoutKey("owner",'layout-fixture'))).arrangements.studio.lastFocus.value,'recovered-focus');
}));

for(const barrier of ['pointer','composition'])test(`retired account's ${barrier}-deferred layout cannot replace incoming saved preference`,()=>mounted(async f=>{
 f.storage.set('biolens:layout:other',JSON.stringify({layout:'studio'}));
 await act(async()=>{if(barrier==='pointer')f.emit('pointerdown',{pointerId:9,buttons:1});else f.emit('compositionstart',{});f.current.requestLayout('immersive');});
 assert.equal(f.current.pending,'immersive');
 await f.switchUser({id:'other'});
 await act(async()=>{if(barrier==='pointer')f.emit('pointerup',{pointerId:9,buttons:0});else f.emit('compositionend',{});});
 await f.flush();await f.flush();
 assert.equal(f.current.layout,'studio');assert.equal(f.current.pending,null);
 assert.equal(JSON.parse(f.storage.get(workspaceLayoutKey("other",'layout-fixture'))).layout,'studio');
 assert.equal(JSON.parse(f.storage.get(workspaceLayoutKey("owner",'layout-fixture'))).layout,'studio');
}));

test('incoming account requests still wait for the real outstanding gesture release',()=>mounted(async f=>{
 f.storage.set('biolens:layout:other',JSON.stringify({layout:'studio'}));
 const staleRequest=f.current.requestLayout;
 await act(async()=>{f.emit('pointerdown',{pointerId:10,buttons:1});f.current.requestLayout('immersive');});
 await f.switchUser({id:'other'});
 await act(async()=>staleRequest('immersive'));assert.equal(f.current.pending,null,'retired callback cannot queue for another account');
 await act(async()=>f.current.requestLayout('immersive'));
 assert.equal(f.current.layout,'studio');assert.equal(f.current.pending,'immersive');
 await act(async()=>f.emit('pointerup',{pointerId:10,buttons:0}));await f.flush();
 assert.equal(f.current.layout,'immersive');assert.equal(JSON.parse(f.storage.get(workspaceLayoutKey("other",'layout-fixture'))).layout,'immersive');
 assert.equal(JSON.parse(f.storage.get(workspaceLayoutKey("owner",'layout-fixture'))).layout,'studio');
}));

test('logout retires pending requests and already queued layout focus restoration',()=>mounted(async f=>{
 await act(async()=>{f.toggle.focus();f.current.requestLayout('immersive');});
 const obsolete=[...f.frames.values()];
 await f.switchUser(null);await act(async()=>f.action.focus());
 await act(async()=>{for(const callback of obsolete)callback(0);});assert.equal(f.document.activeElement,f.action);
 await f.switchUser({id:'other'});await f.flush();
 assert.equal(f.current.pending,null);
}));
