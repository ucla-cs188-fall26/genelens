import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useScopedFileImport} from '../src/use-scoped-file-import.js';

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const event=promise=>({target:{files:[{text:()=>promise}]}});

test('production scoped import discards delayed old workspace/tool/replay/unmounted file results and errors',async()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:20,height:20},root=createRoot(canvas),imports=[],errors=[];let callback;
 function Harness({workspace='a',kind='motif',panel='optimization',readOnly=false}){
  callback=useScopedFileImport({scope:JSON.stringify([workspace,panel,kind]),readOnly,isOwnerCurrent:()=>true,onImport:text=>imports.push({workspace,kind,panel,text,pinned:true}),onError:message=>errors.push(message)});return null;
 }
 const render=async props=>act(async()=>root.render(React.createElement(Harness,props)));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  for(const next of [{workspace:'b'},{kind:'ancestry'},{panel:'optimization:replay:3',readOnly:true}]){
   await render({});const pending=deferred(),run=callback(event(pending.promise));await render(next);pending.resolve('{"old":true}');await act(async()=>run);assert.deepEqual(imports,[]);assert.deepEqual(errors,[]);
  }
  await render({});const failed=deferred(),old=callback(event(failed.promise));await render({workspace:'b'});failed.reject(new Error('old-owner file error'));await act(async()=>old);assert.deepEqual(errors,[]);
  await render({});const last=deferred(),late=callback(event(last.promise));await act(async()=>root.unmount());last.resolve('{"unmounted":true}');await late;assert.deepEqual(imports,[]);
 }finally{await act(async()=>root.unmount());}
});

test('current import retains exact valid bytes/pinning; invalid raw file preserves draft; latest same-owner file wins',async()=>{
 const canvas={width:20,height:20},root=createRoot(canvas),errors=[];let callback,input=' \n{unfinished local draft}\n ',pinned=false,reads=0;
 function Harness({readOnly=false}){callback=useScopedFileImport({scope:'same-owner',readOnly,isOwnerCurrent:()=>true,onImport:text=>{input=text;pinned=true;},onError:message=>errors.push(message)});return null;}
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));
  await callback({target:{files:[]}});assert.equal(input,' \n{unfinished local draft}\n ');await callback(event(Promise.resolve('{invalid uploaded JSON}')));assert.equal(input,' \n{unfinished local draft}\n ');assert.equal(pinned,false);assert.equal(errors.length,1);
  const first=deferred(),old=callback(event(first.promise)),raw=' \n{"declared":"latest full dataset"}\n ';await callback(event(Promise.resolve(raw)));assert.equal(input,raw);assert.equal(pinned,true);first.resolve('{"older":true}');await old;assert.equal(input,raw);
  await act(async()=>root.render(React.createElement(Harness,{readOnly:true})));await callback({target:{files:[{text(){reads++;return Promise.resolve('{"replay":true}');}}]}});assert.equal(reads,0);assert.equal(input,raw);
 }finally{await act(async()=>root.unmount());}
});
