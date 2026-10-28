import {workspaceLayoutKey,workspaceLayoutRecord} from '../shared/workspace-layout-preferences.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useLayoutPreferences} from '../src/use-layout-preferences.js';
import {initialLayoutPreferences} from '../shared/layout-preferences.js';
async function mounted(run){
 const globals=['window','document','localStorage','requestAnimationFrame','cancelAnimationFrame','IS_REACT_ACT_ENVIRONMENT'],prior=new Map(globals.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)])),storage=new Map(),writes=[],frames=new Map();let frame=0,current,root,denyStorage=false;
 const legacy={center:100,span:72,strand:'-',camera:{position:[0,0,30]},sequence:'SIMULATED unaffected'},before=structuredClone(legacy);let user={id:'A',newSession:false};
 const arrangement={layout:'studio',arrangements:{studio:{dockOpen:true,tracksOpen:true,dockHeight:44,panelWidths:{tools:650}},immersive:{dockOpen:true,tracksOpen:true,dockHeight:36,pinnedCards:['record-A'],theme:'light',shelfDensity:'compact'}}};storage.set(workspaceLayoutKey('A','layout-fixture'),JSON.stringify(workspaceLayoutRecord('A','layout-fixture',arrangement)));
 Object.assign(globalThis,{window:new EventTarget(),document:{activeElement:null,getElementById:()=>null,querySelectorAll:()=>[]},localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>{if(denyStorage)throw Error('SIMULATED quota');writes.push({key,value});storage.set(key,value);}},requestAnimationFrame:callback=>{const id=++frame;frames.set(id,callback);return id;},cancelAnimationFrame:id=>frames.delete(id),IS_REACT_ACT_ENVIRONMENT:true});
 function Host(){current=useLayoutPreferences(user,legacy,'layout-fixture');return null;}
 const render=async next=>{if(next!==undefined)user=next;await act(async()=>root.render(React.createElement(Host)));};
 const emit=async(type,patch={})=>act(async()=>{const event=new Event(type);for(const [key,value]of Object.entries(patch))Object.defineProperty(event,key,{value});window.dispatchEvent(event);});
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();
  await run({get current(){return current;},storage,writes,frames,render,emit,deny:()=>{denyStorage=true;},unmount:async()=>{await act(async()=>root.unmount());root=null;}});assert.deepEqual(legacy,before,'reset cannot mutate source/scientific/camera inputs');
 }finally{if(root)await act(async()=>root.unmount());for(const [key,descriptor]of prior){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}
}
test('named reset changes only the requested local arrangement without switching layout or shared view',()=>mounted(async f=>{
 const before=JSON.parse(f.storage.get(workspaceLayoutKey("A",'layout-fixture')));await act(async()=>assert.equal(f.current.resetArrangement('immersive'),true));const after=JSON.parse(f.storage.get(workspaceLayoutKey("A",'layout-fixture')));
 assert.equal(f.current.layout,'studio');assert.deepEqual(after.arrangements.studio,before.arrangements.studio);assert.deepEqual(after.arrangements.immersive,initialLayoutPreferences(null).arrangements.immersive);assert.equal(f.writes.at(-1).key,workspaceLayoutKey('A','layout-fixture'));assert.equal(f.frames.size,0);
 const count=f.writes.length;await act(async()=>assert.equal(f.current.resetArrangement('unknown'),false));assert.equal(f.writes.length,count);
}));
test('gesture composition and pending layout prevent reset without losing requested arrangements',()=>mounted(async f=>{
 const reset=f.current.resetArrangement,original=f.storage.get(workspaceLayoutKey("A",'layout-fixture'));await f.emit('pointerdown',{pointerId:1,buttons:1});assert.throws(()=>reset('immersive'),/Finish the active gesture/);assert.equal(f.storage.get(workspaceLayoutKey("A",'layout-fixture')),original);
 await f.emit('pointerup',{pointerId:1,buttons:0});await f.emit('compositionstart');assert.throws(()=>reset('immersive'),/composition/);await f.emit('compositionend');
 await f.emit('pointerdown',{pointerId:2,buttons:1});await act(async()=>f.current.requestLayout('immersive'));assert.equal(f.current.pending,'immersive');assert.throws(()=>reset('studio'),/Finish/);assert.equal(f.storage.get(workspaceLayoutKey("A",'layout-fixture')),original);
}));
test('actor ABA and unmount retire captured reset commands while current owner remains able to reset',()=>mounted(async f=>{
 const old=f.current.resetArrangement;await f.render({id:'B',newSession:false});const b=f.storage.get(workspaceLayoutKey("B",'layout-fixture'));await act(async()=>assert.equal(old('immersive'),false));assert.equal(f.storage.get(workspaceLayoutKey("B",'layout-fixture')),b);
 await f.render({id:'A',newSession:false});const a=f.storage.get(workspaceLayoutKey("A",'layout-fixture'));await act(async()=>assert.equal(old('immersive'),false));assert.equal(f.storage.get(workspaceLayoutKey("A",'layout-fixture')),a);await act(async()=>assert.equal(f.current.resetArrangement('immersive'),true));const current=f.current.resetArrangement;await f.unmount();const count=f.writes.length;assert.equal(current('studio'),false);assert.equal(f.writes.length,count);
}));
test('storage failure keeps reset local in memory and reports inability to persist',()=>mounted(async f=>{
 await act(async()=>f.current.requestLayout('immersive'));const original=f.storage.get(workspaceLayoutKey("A",'layout-fixture'));f.deny();await act(async()=>assert.equal(f.current.resetArrangement('immersive'),true));assert.deepEqual(f.current.presentation,initialLayoutPreferences(null).arrangements.immersive);assert.equal(f.storage.get(workspaceLayoutKey("A",'layout-fixture')),original);assert.match(f.current.storageError,/cannot be saved/);
}));

test('local presentation identity is a copied event-current snapshot before React layout commit',()=>mounted(async f=>{
 const read=f.current.readLocalPresentationIdentity;assert.equal(typeof read,'function','layout currentness needs the existing event-owned identity, not a render snapshot');
 assert.deepEqual(read(),{actorKey:'biolens:layout:A',workspaceId:'layout-fixture',storageKey:workspaceLayoutKey('A','layout-fixture'),layout:'studio',pending:false});const copy=read();copy.layout='foreign';assert.equal(read().layout,'studio');
 await act(async()=>{f.current.requestLayout('immersive');assert.deepEqual(read(),{actorKey:'biolens:layout:A',workspaceId:'layout-fixture',storageKey:workspaceLayoutKey('A','layout-fixture'),layout:'immersive',pending:false},'accepted layout intent is visible before React commits');});
 assert.ok(f.current.readLocalPresentationIdentity===read,'reader identity is stable across render');
 await f.emit('pointerdown',{pointerId:31,buttons:1});await act(async()=>{f.current.requestLayout('studio');assert.deepEqual(read(),{actorKey:'biolens:layout:A',workspaceId:'layout-fixture',storageKey:workspaceLayoutKey('A','layout-fixture'),layout:'immersive',pending:true},'held physical gesture retains current layout but exposes pending intent');});
 await f.render({id:'B',newSession:false});assert.deepEqual(read(),{actorKey:'biolens:layout:B',workspaceId:'layout-fixture',storageKey:workspaceLayoutKey('B','layout-fixture'),layout:'studio',pending:false});assert.equal(f.current.readLocalPresentationIdentity,read);
}));
