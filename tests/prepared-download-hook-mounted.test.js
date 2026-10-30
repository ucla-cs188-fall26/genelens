import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {usePreparedDownload} from '../src/use-prepared-download.js';

// Controlled DOM/consumer checks exercise hook lifetime only. Genuine source,
// Blob/URL and debit tests live in owned-recorded-download/tool-input-export.
async function mounted(run){
 const prior={document:globalThis.document,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 const events=[];globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.document={createElement(name){events.push('create:'+name);return{hidden:false};},body:{appendChild(){events.push('append');}}};
 const canvas={width:20,height:20},root=createRoot(canvas);let hook;
 const policy={},errors=[];function Harness({owner}){hook=usePreparedDownload({owner,policy,isCurrent:()=>true,onError:error=>errors.push(error)});return null;}
 const render=owner=>act(async()=>root.render(React.createElement(React.StrictMode,null,React.createElement(Harness,{owner}))));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await render({});await run({get hook(){return hook;},events,errors,render,unmount:()=>act(async()=>root.unmount())});
 }finally{await act(async()=>root.unmount());globalThis.document=prior.document;globalThis.IS_REACT_ACT_ENVIRONMENT=prior.act;}
}
function consumer(events,{failOnce=false}={}){let released=false;return{mount(){events.push('mount');return true;},request(){events.push('request');return true;},release(){events.push('release');if(failOnce){failOnce=false;throw Error('cleanup');}released=true;},get released(){return released;}};}

test('actual download hook waits for producer before allocating DOM and retains consumer until unmount',async()=>mounted(async f=>{
 let resolve,sourceCurrent,pending;const packet=consumer(f.events);
 await act(async()=>{pending=f.hook.run(({isCurrent})=>{sourceCurrent=isCurrent;return new Promise(done=>{resolve=done;});});});
 assert.equal(f.hook.waiting,true);assert.deepEqual(f.events,[]);
 await act(async()=>{resolve(packet);assert.equal(await pending,true);});
 assert.deepEqual(f.events,['create:a','mount','append','request']);assert.equal(sourceCurrent(),true,'settling preparation must not retire the requested source');assert.equal(packet.released,false);assert.equal(f.hook.waiting,false);
 await f.unmount();assert.equal(packet.released,true);assert.equal(sourceCurrent(),false);
}));

test('owner replacement aborts queued preparation and cleans late consumer without mounting into successor',async()=>mounted(async f=>{
 let resolve,pending,signal;const packet=consumer(f.events);
 await act(async()=>{pending=f.hook.run(options=>{signal=options.signal;return new Promise(done=>{resolve=done;});});});
 await f.render({});assert.equal(signal.aborted,true);
 await act(async()=>{resolve(packet);assert.equal(await pending,false);});
 assert.deepEqual(f.events,['release']);assert.equal(f.hook.waiting,false);assert.deepEqual(f.errors,[]);
}));

test('cleanup failure is retried before a successor download',async()=>mounted(async f=>{
 const first=consumer(f.events,{failOnce:true});await act(async()=>{assert.equal(await f.hook.run(()=>Promise.resolve(first)),true);});
 const second=consumer(f.events);await act(async()=>{assert.equal(await f.hook.run(()=>Promise.resolve(second)),false);});
 assert.equal(first.released,false);assert.equal(f.errors.length,1);
 await act(async()=>{assert.equal(await f.hook.run(()=>Promise.resolve(second)),true);});
 assert.equal(first.released,true);assert.equal(second.released,false);
}));
