import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState,useLayoutEffect,useSyncExternalStore} from 'react';
import {createRoot} from '@react-three/fiber';
import {createLensAnchorStore,lensAnchorStyle,refreshLensProjectionRecipient} from '../shared/lens-anchor-store.js';

test('scope rejects stale callbacks, copies no science and subscriptions are bounded by cleanup',()=>{
 const store=createLensAnchorStore(),a={},b={};store.activate(a);const first={x:40,y:90,visible:true};
 let calls=0;for(let i=0;i<100;i++){const off=store.subscribe(()=>calls++);off();}
 store.publish(a,first);assert.equal(calls,0);assert.equal(store.snapshot(a),first);
 const off=store.subscribe(()=>calls++);store.activate(b);assert.equal(calls,1);assert.equal(store.snapshot(a),null);assert.equal(store.snapshot(b),null);
 assert.equal(store.publish(a,{x:900}),false);assert.equal(calls,1);store.publish(b,first);assert.equal(calls,2);off();store.publish(b,null);assert.equal(calls,2);
});
test('original placement clamps and fallback remain exact',()=>{
 assert.deepEqual(lensAnchorStyle(null,0,0),{left:64,top:180});
 assert.deepEqual(lensAnchorStyle({visible:true,x:500,y:220},1000,700),{left:280,top:268});
 assert.deepEqual(lensAnchorStyle({visible:true,x:-500,y:999},300,200),{left:60,top:150});
});
test('resized lens placement follows its actual dimensions and fits available scene bounds',()=>{
 for(const [width,height,size] of [[1000,700,{width:700,height:400}],[600,300,{width:500,height:240}],[320,240,{width:304,height:224}]]){
  for(const anchor of [null,{visible:true,x:-100,y:-100},{visible:true,x:9000,y:9000},{visible:true,x:width/2,y:height/2}]){
   const position=lensAnchorStyle(anchor,width,height,size);assert.ok(position.left>=8);assert.ok(position.top>=8);assert.ok(position.left+size.width<=width-8);assert.ok(position.top+size.height<=height-8);
  }
 }
 assert.deepEqual(lensAnchorStyle({visible:true,x:500,y:220},1000,700,{width:600,height:200}),{left:200,top:268});
 assert.deepEqual(lensAnchorStyle({visible:true,x:500,y:220},1000,700,{width:800,height:500}),{left:100,top:192});
});
test('frame recipient changes force unchanged projected coordinates and hidden/null to republish once',()=>{
 for(const key of ['hidden','{"x":5,"y":6}']){
  let oldCalls=0,newCalls=0;const old=()=>oldCalls++,next=()=>newCalls++,projected={current:key},publisher={current:old};
  const frame=callback=>{refreshLensProjectionRecipient(projected,publisher,callback);if(projected.current!==key){projected.current=key;callback(key==='hidden'?null:{x:5,y:6});}};
  frame(old);assert.equal(oldCalls,0);frame(next);assert.equal(newCalls,1);frame(next);assert.equal(newCalls,1);
 }
 const projected={current:''},publisher={current:null};assert.equal(refreshLensProjectionRecipient(projected,publisher,undefined),true);assert.equal(projected.current,null);
});
test('mounted consumer isolates hidden frame updates and opens latest before layout; scope changes never show stale coordinates',async()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:20,height:20},root=createRoot(canvas),store=createLensAnchorStore(),a={},b={};
 let control,parentBodies=0,childBodies=0,editorBodies=0,shown='unset';
 function Editor(){editorBodies++;return null;}
 function Lens({scope,children}){childBodies++;const anchor=useSyncExternalStore(store.subscribe,()=>store.snapshot(scope));useLayoutEffect(()=>{shown=anchor;});return children;}
 function Parent(){parentBodies++;const [open,setOpen]=useState(false),[scope,setScope]=useState(a);control={setOpen,setScope};useLayoutEffect(()=>store.activate(scope),[scope]);return open?React.createElement(Lens,{scope},React.createElement(Editor)):null;}
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Parent)));
  const baseline=parentBodies;let latest;await act(async()=>{for(let i=0;i<30;i++)store.publish(a,latest={x:i,y:i,visible:true});});assert.equal(parentBodies,baseline);assert.equal(childBodies,0);
  await act(async()=>control.setOpen(true));assert.equal(shown,latest);
  const visibleParent=parentBodies,visibleEditor=editorBodies;await act(async()=>store.publish(a,latest={x:70,y:80,visible:true}));assert.equal(shown,latest);assert.equal(parentBodies,visibleParent);assert.equal(editorBodies,visibleEditor,'same children element does not rerender editor on anchor movement');
  await act(async()=>control.setScope(b));assert.equal(shown,null);await act(async()=>store.publish(a,{x:999}));assert.equal(shown,null);
  await act(async()=>store.publish(b,latest={x:3,y:4,visible:true}));assert.equal(shown,latest);
  await act(async()=>control.setOpen(false));const closed=parentBodies;await act(async()=>store.publish(b,latest={x:5,y:6,visible:true}));assert.equal(parentBodies,closed);
  await act(async()=>control.setOpen(true));assert.equal(shown,latest);
 }finally{await act(async()=>root.unmount());}
});
