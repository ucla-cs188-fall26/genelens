import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEvidenceTracks} from '../src/useEvidenceTracks.js';
import {EvidenceCache} from '../shared/evidence-cache.js';

test('actual mounted subscriber cancels publication, retains retry rows, resumes and isolates owners/sources',async()=>{
 const originals={fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,act:globalThis.IS_REACT_ACT_ENVIRONMENT,cacheSet:EvidenceCache.prototype.set};
 const timers=new Map(),requests=[];let timerId=0,current;
 const intents=[{id:'a',source:'UCSC',kind:'signal'},{id:'b',source:'UCSC',kind:'signal'}];
 let props={owner:'one',state:{tracks:[],trackIntents:intents,overlays:{}},location:{genome:'hg38',chrom:'chr1',size:10000},view:{center:1500,span:2048}};
 const canvas={width:20,height:20},root=createRoot(canvas);
 function Harness(){current=useEvidenceTracks(props.state,props.location,props.view,true,props.owner);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness)));};
 const start=async()=>act(async()=>{const callbacks=[...timers.values()];timers.clear();callbacks.forEach(callback=>callback());});
 const finish=async(request,tag='observed')=>act(async()=>{request.done=true;request.resolve({ok:true,json:async()=>({id:request.id,status:'complete',sourceVersion:request.start===0?'v1':'v2',features:[{id:`${tag}-${request.id}-${request.start}`,start:request.start+600,end:request.start+601,value:2}],completeness:{complete:true}})});});
 const drain=async()=>{for(let index=0;index<12;index++){const pending=requests.filter(request=>!request.done);if(!pending.length)return;for(const request of pending)await finish(request);}assert.fail('Unbounded tile requests');};
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  // Force the real dormant cache's payload-too-large path without allocating
  // a huge fixture; active exact pages must independently survive retries.
  EvidenceCache.prototype.set=function(key,value){this.maxBytes=1;return originals.cacheSet.call(this,key,value);};
  globalThis.fetch=url=>new Promise(resolve=>{const parsed=new URL(url,'http://test');requests.push({id:parsed.searchParams.get('id'),start:Number(parsed.searchParams.get('start')),resolve,done:false});});
  globalThis.setTimeout=(callback,delay,...args)=>{if(delay!==100)return originals.setTimeout(callback,delay,...args);const id={testTimer:++timerId};timers.set(id,()=>callback(...args));return id;};
  globalThis.clearTimeout=id=>timers.delete(id)||originals.clearTimeout(id);
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await render({});await start();await drain();const a=current.tracks[0],b=current.tracks[1];assert.ok(a.features.length);assert.match(a.completeness.limitation,/Source versions differ/);
  // Exact active pages must survive zoom even when too large for dormant cache.
  const beforeZoom=requests.length;
  await render({view:{center:600.5,span:2}});
  assert.equal(current.tracks[0].features.length,1);assert.equal(current.tracks[0].features[0].id,'observed-a-0');
  await start();assert.equal(requests.length,beforeZoom,'fully fetched close-zoom tiles need no refetch');
  await render({view:{center:1500,span:2048}});await start();await drain();
  const restoredA=current.tracks[0],restoredB=current.tracks[1];
  await act(async()=>current.retry('a'));assert.equal(current.tracks[0].features,restoredA.features);assert.equal(current.tracks[1],restoredB);
  await start();const held=requests.find(request=>!request.done);assert.equal(held.id,'a');
  assert.match(current.tracks[0].completeness.limitation,/Source versions differ/);assert.equal(current.tracks[0].features,restoredA.features);
  await act(async()=>current.cancel('a'));const cancelled=current.tracks[0];assert.equal(cancelled.status,'cancelled');assert.equal(cancelled.features,restoredA.features);
  const count=requests.length;await finish(held,'late');assert.equal(requests.length,count);assert.equal(current.tracks[0],cancelled);
  await render({state:{...props.state,trackIntents:[{...intents[0],scaleLock:[-3,3]},intents[1],{id:'c',source:'UCSC',kind:'signal'}]}});await start();assert.equal(current.tracks[0].status,'cancelled');assert.equal(current.tracks[0].features,restoredA.features);assert.equal(requests.slice(count).some(request=>request.id==='a'),false);await drain();
  await render({view:{center:4500,span:72}});await start();assert.equal(current.tracks[0].status,'cancelled');assert.deepEqual(current.tracks[0].features,[]);assert.equal(requests.slice(count).some(request=>request.id==='a'),false);await drain();
  await act(async()=>current.retry('a'));await start();assert.ok(requests.some(request=>!request.done&&request.id==='a'));await drain();assert.notEqual(current.tracks[0].status,'cancelled');
  await act(async()=>current.retry('a'));await start();const old=requests.find(request=>!request.done);await render({owner:'two'});assert.deepEqual(current.tracks[0].features,[]);await finish(old,'old-owner');assert.deepEqual(current.tracks[0].features,[]);
  await start();await drain();await act(async()=>current.cancel('a'));await render({state:{...props.state,trackIntents:[{...intents[0],sourceVersion:'new'},intents[1]]}});assert.notEqual(current.tracks[0].status,'cancelled');await start();await drain();
  assert.deepEqual(props.state.overlays,{});assert.equal(props.state.trackIntents.length,2);
 }finally{await act(async()=>root.unmount());EvidenceCache.prototype.set=originals.cacheSet;globalThis.fetch=originals.fetch;globalThis.setTimeout=originals.setTimeout;globalThis.clearTimeout=originals.clearTimeout;if(originals.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=originals.act;}
});
