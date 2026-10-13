import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useScopedFileImport} from '../src/use-scoped-file-import.js';
import {validateAncestryPanel} from '../shared/ancestry-input.js';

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

test('explicit newer manual choices invalidate delayed files and asynchronous parsers without changing scope',async()=>{
 const canvas={width:20,height:20},root=createRoot(canvas),errors=[];let callback,input='old draft',parsePending;
 function Harness(){callback=useScopedFileImport({scope:'manual-choice',parse:raw=>raw==='slow-parser'?parsePending.promise:JSON.parse(raw),onImport:(raw,parsed)=>{input={raw,parsed};},onError:message=>errors.push(message)});return null;}
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));
  const pending=deferred(),old=callback(event(pending.promise));callback.invalidate();input='newer explicit manual draft';pending.resolve('{invalid old file}');await old;assert.equal(input,'newer explicit manual draft');assert.deepEqual(errors,[]);
  parsePending=deferred();const parsing=callback(event(Promise.resolve('slow-parser')));await Promise.resolve();callback.invalidate();input='newer explicit reset or recovered input';parsePending.reject(new Error('stale parser error'));await parsing;assert.equal(input,'newer explicit reset or recovered input');assert.deepEqual(errors,[]);
  await callback(event(Promise.resolve(' {"latest":true} ')));assert.deepEqual(input,{raw:' {"latest":true} ',parsed:{latest:true}});
 }finally{await act(async()=>root.unmount());}
});

test('reference-panel parser validates actual declared data, keeps the latest valid panel, and rejects oversized files before reading',async()=>{
 const canvas={width:20,height:20},root=createRoot(canvas),errors=[];let callback,panel=null,reads=0;
 const declared={schema:'biolens-ancestry-panel/1',id:'panel-B',version:'1',assembly:'hg38',source:'Declared synthetic panel fixture',markerPolicy:'Synthetic independent marker',markers:[{id:'m1',chrom:'chr1',start:0,reference:'A',alternate:'G'}],populations:[{name:'A',frequencies:{m1:.2}},{name:'B',frequencies:{m1:.8}}]};
 function Harness(){callback=useScopedFileImport({scope:'declared-ancestry-panel',maxBytes:2_000_000,maxBytesError:'Reference panel exceeds 2 MB.',parse:raw=>validateAncestryPanel(JSON.parse(raw)),onImport:(_raw,parsed)=>{panel=parsed;},onError:message=>errors.push(message)});return null;}
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));
  const slow=deferred(),old=callback(event(slow.promise));await callback(event(Promise.resolve(JSON.stringify(declared))));assert.equal(panel.id,'panel-B');slow.resolve(JSON.stringify({...declared,id:'older-panel-A'}));await old;assert.equal(panel.id,'panel-B');
  await callback(event(Promise.resolve(JSON.stringify({...declared,version:{invalid:true}}))));assert.equal(panel.id,'panel-B');assert.equal(errors.length,1);
  await callback({target:{files:[{size:2_000_001,text(){reads++;return Promise.resolve('{}');}}]}});assert.equal(reads,0);assert.equal(panel.id,'panel-B');assert.equal(errors.at(-1),'Reference panel exceeds 2 MB.');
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
