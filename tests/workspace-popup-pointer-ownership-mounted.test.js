import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useWorkspaceKeyboard} from '../src/use-workspace-keyboard.js';

// Actual registered hook callback; controlled ownership/geometry hosts only.
// Native failed Close evidence is retained separately, not simulated acceptance.
async function mounted(run,{legacy=false}={}){
 const old={window:globalThis.window,document:globalThis.document,act:globalThis.IS_REACT_ACT_ENVIRONMENT},listeners=new Map(),writes=[],queries=[];let root;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.window={addEventListener(type,fn){listeners.set(type,fn);},removeEventListener(type,fn){if(listeners.get(type)===fn)listeners.delete(type);}};
 const modal={contains:node=>[close,menu,content].includes(node)},content={closest:selector=>selector==='[data-workspace-modal]'?modal:null};
 let opened=true;const menu={get open(){return opened;},set open(value){if(opened!==value)writes.push(['menu',value]);opened=value;},contains:()=>false,closest:selector=>selector==='.workspace-menu-content'?content:selector==='[data-workspace-modal]'?modal:null};
 const close={closest:selector=>selector==='[data-workspace-modal]'?modal:null},inline={open:true,contains:()=>false,closest:()=>null},foreign={open:true,contains:()=>false,closest:()=>null};
 const workspace={isConnected:true,contains:node=>[close,menu,content,inline].includes(node),querySelectorAll:selector=>{queries.push(['root',selector]);return [menu,inline];}},rootRef={current:workspace};
 globalThis.document={querySelectorAll:selector=>{queries.push(['document',selector]);return [menu,inline,foreign];}};
 function View(){useWorkspaceKeyboard({work:{id:'w'},user:{id:'a'},state:{genome:'custom',chrom:'SIMULATED',sequence:'ACGT'},range:{start:0,end:0},modal:'workspace-menu',authIdentity:{current:{phase:'verified'}},setContextMenu:value=>writes.push(['context',value]),...(legacy?{}:{rootRef})});return null;}
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(View)));await run({menu,inline,foreign,close,workspace,rootRef,writes,queries,down:target=>listeners.get('pointerdown')({target}),captured:()=>listeners.get('pointerdown'),unmount:async()=>{await act(async()=>root.unmount());root=null;}});}finally{if(root)await act(async()=>root.unmount());if(old.window===undefined)delete globalThis.window;else globalThis.window=old.window;if(old.document===undefined)delete globalThis.document;else globalThis.document=old.document;if(old.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=old.act;}
}

test('actual same-modal Close pointerdown does not collapse in-flow View before activation',()=>mounted(async f=>{
 f.down(f.close);assert.equal(f.menu.open,true,'owned in-flow menu must not shrink/recenter before Close click');assert.equal(f.inline.open,false,'ordinary inline outside-close policy remains');assert.equal(f.foreign.open,true,'another root is not queried or modified');assert.deepEqual(f.writes.filter(row=>row[0]==='context'),[['context',null]]);assert.ok(f.queries.every(row=>row[0]==='root'));
}));

test('explicit null/replaced root and retired callback cannot query or write',()=>mounted(async f=>{
 const captured=f.captured();f.rootRef.current=null;captured({target:f.close});assert.deepEqual(f.queries,[]);assert.deepEqual(f.writes,[]);
 f.rootRef.current={isConnected:true};captured({target:f.close});assert.deepEqual(f.queries,[]);assert.deepEqual(f.writes,[]);
 f.rootRef.current=f.workspace;await f.unmount();captured({target:f.close});assert.deepEqual(f.queries,[]);assert.deepEqual(f.writes,[]);
}));

test('omitted root retains standalone document-query compatibility',()=>mounted(async f=>{
 f.down({closest:()=>null});assert.equal(f.inline.open,false);assert.ok(f.queries.some(row=>row[0]==='document'));
},{legacy:true}));
