import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useNativeEditorViewport,nativeViewportOffset} from '../src/use-native-editor-viewport.js';

test('viewport target is global displayed canonical offset, independent of200context and camera orientation',()=>{
 assert.equal(nativeViewportOffset({center:50100,start:100,length:100000,strand:'+'}),50000);
 assert.equal(nativeViewportOffset({center:50100,start:100,length:100000,strand:'-'}),50000);
 assert.equal(nativeViewportOffset({center:200,start:100,length:100000,strand:'-'}),99900);
 assert.equal(nativeViewportOffset({center:-10,start:100,length:100000,strand:'+'}),0);
 assert.equal(nativeViewportOffset({center:Infinity,start:100,length:100000,strand:'+'}),null);
});

test('modal obstruction defers changed camera targets without replaying unchanged or user-cancelled targets',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot({width:20,height:20}),node=Object.assign(new EventTarget(),{value:'A'.repeat(100000),isConnected:true}),inputRef={current:node},owner={},calls=[];
 let target=50000,obstructed=false;
 function View(){useNativeEditorViewport({owner,inputRef,target,obstructed,enabled:true,value:node.value,readCurrent:()=>true,reveal:(node,target,options)=>{calls.push({target,...options});return Promise.resolve({revealed:true});}});return null;}
 const render=()=>act(async()=>root.render(React.createElement(View)));
 try{
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();assert.equal(calls.length,1);
  obstructed=true;await render();obstructed=false;await render();assert.equal(calls.length,1,'mere modal arrival/close does not replay camera');
  obstructed=true;await render();target=60000;await render();assert.equal(calls.length,1,'obscured native geometry is not queried or consumed');
  target=50000;await render();assert.equal(calls.length,1);obstructed=false;await render();assert.equal(calls.length,2,'latest deliberate camera intent survives modal and return to prior coordinates');
  node.dispatchEvent(new Event('wheel'));obstructed=true;await render();obstructed=false;await render();assert.equal(calls.length,2,'modal cannot override newer user scroll at unchanged target');
 }finally{await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});

test('actual presentation-return barrier delays native capture and obsolete or user-cancelled waits cannot reveal',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot({width:20,height:20}),node=Object.assign(new EventTarget(),{value:'A'.repeat(100),isConnected:true}),inputRef={current:node},owner={},waits=[],calls=[];
 let target=10;
 function View(){useNativeEditorViewport({owner,inputRef,target,enabled:true,value:node.value,readCurrent:()=>true,
  waitUntilReady:({signal})=>new Promise(resolve=>waits.push({resolve,signal})),
  reveal:(node,target)=>{calls.push(target);return Promise.resolve({revealed:true});}});return null;}
 const render=()=>act(async()=>root.render(React.createElement(View)));
 try{
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();assert.equal(waits.length,1);assert.deepEqual(calls,[]);
  node.dispatchEvent(new Event('wheel'));assert.equal(waits[0].signal.aborted,true);await act(async()=>waits[0].resolve());assert.deepEqual(calls,[]);
  target=20;await render();target=30;await render();assert.equal(waits[1].signal.aborted,true);
  await act(async()=>waits[1].resolve());assert.deepEqual(calls,[]);
  await act(async()=>waits[2].resolve());assert.deepEqual(calls,[30]);
 }finally{await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});

test('actual hook admits only enabled committed current owner, cancels superseded requests and never replays consumed same target',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const root=createRoot({width:20,height:20}),node=Object.assign(new EventTarget(),{value:'A'.repeat(100000),isConnected:true}),inputRef={current:node};
 let owner={},target=50000,enabled=false,current=true,commands;const calls=[],results=[];
 function reveal(node,target,options){let finish;const promise=new Promise(resolve=>{finish=resolve;});calls.push({node,target,...options,finish});return promise;}
 function View(){commands=useNativeEditorViewport({owner,inputRef,target,enabled,value:node.value,readCurrent:()=>current,reveal,onResult:result=>results.push(result)});return null;}
 const render=()=>act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(View))));
 try{
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();assert.equal(calls.length,0);
  enabled=true;await render();assert.equal(calls.length,1);const first=calls[0];assert.equal(first.node,node);assert.equal(first.target,50000);assert.equal(first.isCurrent(),true);
  target=60000;await render();assert.equal(first.signal.aborted,true);assert.equal(first.isCurrent(),false);assert.equal(calls.length,2);
  first.finish({revealed:true,target:50000});await act(async()=>Promise.resolve());assert.deepEqual(results,[]);
  commands.cancel();assert.equal(calls[1].signal.aborted,true);enabled=false;await render();enabled=true;await render();assert.equal(calls.length,2,'user cancellation does not replay consumed camera target');
  const retiredCommands=commands;owner={};await render();assert.equal(calls.length,3);const old=calls[2];retiredCommands.cancel();assert.equal(old.signal.aborted,false,'literal retired cancel cannot control new owner');current=false;await render();assert.equal(old.isCurrent(),false);assert.equal(old.signal.aborted,true);
  await act(async()=>root.unmount());assert.equal(old.signal.aborted,true);old.finish({revealed:true,target:60000});await Promise.resolve();assert.deepEqual(results,[]);
 }finally{try{await act(async()=>root.unmount());}catch{}globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});

test('StrictMode remount rehearsal retires every prior request before fresh current admission',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const node=Object.assign(new EventTarget(),{value:'AAAA',isConnected:true}),inputRef={current:node},owner={},calls=[];
 const root=createRoot({width:20,height:20});
 function View(){useNativeEditorViewport({owner,inputRef,target:2,enabled:true,value:node.value,readCurrent:()=>true,reveal:(node,target,options)=>{calls.push(options);return new Promise(()=>{});}});return null;}
 try{
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(View))));
  assert.equal(calls.length,1,'initial renderer setup produces one request');
  await act(async()=>root.render(null));assert.equal(calls[0].signal.aborted,true);
  await act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(View))));
  assert.equal(calls.length,3,'remounted StrictMode performs cleanup/rehearsal');
  for(const old of calls.slice(0,-1)){assert.equal(old.signal.aborted,true);assert.equal(old.isCurrent(),false);}
  assert.equal(calls.at(-1).isCurrent(),true);
  await act(async()=>root.unmount());assert.equal(calls.at(-1).signal.aborted,true);
 }finally{try{await act(async()=>root.unmount());}catch{}globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});

test('real node focus/pointer/key/nativeinput/composition/wheel events cancel pending owner work without replay',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const node=Object.assign(new EventTarget(),{value:'AAAAAAAA',isConnected:true}),inputRef={current:node},owner={},calls=[];
 const root=createRoot({width:20,height:20});let target=0;
 function View(){useNativeEditorViewport({owner,inputRef,target,enabled:true,value:node.value,readCurrent:()=>true,reveal:(node,target,options)=>{calls.push(options);return new Promise(()=>{});}});return null;}
 const render=()=>act(async()=>root.render(React.createElement(View)));
 try{
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  for(const event of ['focus','pointerdown','keydown','beforeinput','compositionstart','wheel']){
   target++;await render();const pending=calls.at(-1);assert.equal(pending.signal.aborted,false);
   node.dispatchEvent(new Event(event));assert.equal(pending.signal.aborted,true,event);
   const count=calls.length;await render();assert.equal(calls.length,count,'same target cannot replay after user intent');
  }
  await act(async()=>root.unmount());const count=calls.length;node.dispatchEvent(new Event('wheel'));assert.equal(calls.length,count);
 }finally{try{await act(async()=>root.unmount());}catch{}globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});
