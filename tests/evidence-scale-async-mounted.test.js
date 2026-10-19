import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';

const require=createRequire(import.meta.url),url=new URL('../src/EvidenceStatus.jsx',import.meta.url);
let source=await readFile(url,'utf8');
const productionSource=source;
// Mount production state/effects/callbacks; only omit DOM output for a no-browser renderer.
source=source.slice(0,source.indexOf('  return <fieldset>'))+'  inspection={minimum,maximum,setMinimum,setMaximum,pending,error,valid,apply};return null;\n}\nexport let inspection;';
source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
const {code}=await transform(source,{loader:'jsx',format:'esm'});
const component=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));

test('scale input markup prevents editing a draft while its save is pending or read-only',()=>{
 const markup=productionSource.slice(0,productionSource.indexOf('function SharedScaleControl'));
 assert.equal((markup.match(/<input disabled=\{readOnly\|\|pending\}/g)||[]).length,2);
});

test('mounted scale callback retains inputs on rejection, prevents duplicate work and gates empty/read-only retry',async()=>{
 const previousAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:10,height:10},root=createRoot(canvas),calls=[];
 let reject,props={track:{id:'signal',scaleLock:null},onScale:scale=>{calls.push(scale);return new Promise((_,no)=>{reject=no;});}};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(component.ScaleControl,props)));};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await render({});
  await act(async()=>{component.inspection.setMinimum('-4');component.inspection.setMaximum('9');});
  let pending;await act(async()=>{pending=component.inspection.apply([-4,9]);});
  assert.equal(component.inspection.pending,true);assert.equal(calls.length,1);
  await act(async()=>component.inspection.apply(null));assert.equal(calls.length,1);
  await act(async()=>{reject(new Error('Network failed'));await pending;});
  assert.equal(component.inspection.error,'Network failed');assert.equal(component.inspection.pending,false);
  assert.equal(component.inspection.minimum,'-4');assert.equal(component.inspection.maximum,'9');assert.equal(props.track.scaleLock,null);
  await render({onScale:scale=>{calls.push(scale);throw new Error('Permission denied');}});
  await act(async()=>component.inspection.apply([-4,9]));assert.equal(component.inspection.error,'Permission denied');
  await render({readOnly:true});await act(async()=>component.inspection.apply(null));assert.equal(calls.length,2);
  await render({readOnly:false,onScale:scale=>{calls.push(scale);return Promise.resolve();}});
  await act(async()=>component.inspection.setMinimum(''));assert.equal(component.inspection.valid,false);
  await act(async()=>component.inspection.apply([0,9]));assert.equal(calls.length,2);
  await act(async()=>component.inspection.setMinimum('-4'));
  await act(async()=>component.inspection.apply([-4,9]));assert.equal(calls.length,3);assert.equal(component.inspection.error,'');assert.equal(component.inspection.pending,false);
 }finally{await act(async()=>root.unmount());if(previousAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previousAct;}
});

test('production App returns rejected scale promise instead of swallowing it',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 const invocation=app.match(/onScale=\{historyIndex===null[^\n]+/)[0];
 assert.doesNotMatch(invocation,/catch\(\(\)=>\{\}\)/);
 assert.match(invocation,/onScale=\{historyIndex===null&&!viewerProject\?/);
 assert.match(app,/evidenceKey=\{`\$\{work\.id\}:\$\{historyIndex\?\?'live'\}`\}/);
 const sidebar=await readFile(new URL('../src/WorkspaceCollectionSidebar.jsx',import.meta.url),'utf8');
 assert.match(sidebar,/<EvidenceStatus key=\{evidenceKey\}/);
});

test('mounted owner remount isolates late rejection; same-owner callback rerender completes pending request',async()=>{
 const previousAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:10,height:10},root=createRoot(canvas);
 let rejectA,resolveB,requestA,requestB;
 const track={id:'same-signal-id',scaleLock:null};
 const render=async(key,onScale)=>act(async()=>root.render(React.createElement(component.ScaleControl,{key,track,onScale})));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  await render('A:live',()=>new Promise((_,reject)=>{rejectA=reject;}));
  await act(async()=>{requestA=component.inspection.apply([-1,1]);});
  assert.equal(component.inspection.pending,true);
  await render('B:live',()=>new Promise(resolve=>{resolveB=resolve;}));
  assert.equal(component.inspection.pending,false);assert.equal(component.inspection.error,'');
  await act(async()=>{rejectA(new Error('A permission failure'));await requestA;});
  assert.equal(component.inspection.pending,false);assert.equal(component.inspection.error,'');
  await act(async()=>{requestB=component.inspection.apply([-1,1]);});
  assert.equal(component.inspection.pending,true);
  await render('B:live',()=>{throw new Error('New callback must not replace dispatched request');});
  assert.equal(component.inspection.pending,true);
  await act(async()=>{resolveB();await requestB;});
  assert.equal(component.inspection.pending,false);assert.equal(component.inspection.error,'');
 }finally{await act(async()=>root.unmount());if(previousAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previousAct;}
});
