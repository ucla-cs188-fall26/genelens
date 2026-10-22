import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useReferenceViewport} from '../src/use-reference-viewport.js';
import {createSequenceBaseLookup} from '../shared/sequence-navigation.js';

// Actual hook/api, controlled transport and80ms scheduling, no DOM/camera mocks
// that can claim native responsiveness. All returned DNA has exact bounds.
test('actual reference viewport reuses a compatible100kb tile for contained closer views',async()=>{
 const previous={fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,act:globalThis.IS_REACT_ACT_ENVIRONMENT},timers=new Map(),requests=[],streams=[],errors=[];let serial=0,root;
 const source={genome:'hg38',chrom:'chr1',start:0,end:4,sequence:'ACGT'},view={center:50000,span:100000},sessionToken={};let props={actorId:'actor',sessionToken,work:{id:'work'},state:source,view,sceneLevel:'sequence',chromosomes:[{name:'chr1',size:1000000}],historyIndex:null,tileCache:{current:new Map()},setChromosomeAssembly(){},setChromosomes(){},setStream:value=>streams.push(value),setLoadingTiles(){},fail:error=>errors.push(error)};
 function Harness(){useReferenceViewport(props);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness)));};
 const flush=async()=>{for(let count=0;timers.size&&count<10;count++){const pending=[...timers];timers.clear();await act(async()=>{for(const [,callback]of pending)await callback();});}assert.equal(timers.size,0);};
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.setTimeout=(callback,delay,...args)=>{if(delay!==80)return previous.setTimeout(callback,delay,...args);timers.set(++serial,()=>callback(...args));return serial;};globalThis.clearTimeout=id=>timers.delete(id)||previous.clearTimeout(id);
  globalThis.fetch=async input=>{const url=new URL(input,'http://fixture');requests.push(url);const body=url.pathname.endsWith('/chromosomes')?[{name:'chr1',size:1000000}]:(()=>{const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));return {genome:'hg38',chrom:'chr1',start,end,sequence:'N'.repeat(end-start),source:'UCSC',fetchedAt:'2026-10-22T00:00:00.000Z',tracks:[],warnings:[]};})();return {ok:true,json:async()=>body};};
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await render({});await flush();const initialDNA=requests.filter(url=>url.searchParams.get('tracks')==='false');assert.equal(initialDNA.length,1);assert.equal(Number(initialDNA[0].searchParams.get('end'))-Number(initialDNA[0].searchParams.get('start')),100000);
  for(const next of [{center:50000,span:72},{center:50025,span:36},{center:49975,span:140}]){await render({view:next});await flush();}
  assert.equal(requests.filter(url=>url.searchParams.get('tracks')==='false').length,1,'contained views need zero new visible DNA requests');assert.deepEqual(errors,[]);assert.ok(streams.at(-1).sequence.includes('N'));assert.deepEqual(source,{genome:'hg38',chrom:'chr1',start:0,end:4,sequence:'ACGT'});assert.deepEqual(view,{center:50000,span:100000});
 }finally{if(root)await act(async()=>root.unmount());globalThis.fetch=previous.fetch;globalThis.setTimeout=previous.setTimeout;globalThis.clearTimeout=previous.clearTimeout;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;}
});
test('actual viewport actor/session changes abort and reject obsolete data before publication or old coverage reuse',async()=>{
 const previous={fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,act:globalThis.IS_REACT_ACT_ENVIRONMENT},timers=new Map(),requests=[],streams=[],errors=[];let serial=0,root;
 let props={actorId:'first',sessionToken:{},work:{id:'work'},state:{genome:'hg38',chrom:'chr1',start:100,end:104,sequence:'ACGT'},view:{center:10,span:4},sceneLevel:'sequence',chromosomes:[{name:'chr1',size:1000000}],historyIndex:null,tileCache:{current:new Map()},setChromosomeAssembly(){},setChromosomes(){},setStream:value=>streams.push(value),setLoadingTiles(){},fail:value=>errors.push(value)};
 function Harness(){useReferenceViewport(props);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness)));};
 const start=async()=>{assert.equal(timers.size,1);const [key,callback]=timers.entries().next().value;timers.delete(key);let pending;await act(async()=>{pending=callback();});return {pending};};
 const respond=(request,base)=>{const start=Number(request.url.searchParams.get('start')),end=Number(request.url.searchParams.get('end'));request.resolve({ok:true,json:async()=>({genome:'hg38',chrom:'chr1',start,end,sequence:base.repeat(end-start),source:'UCSC',tracks:[],warnings:[]})});};
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.setTimeout=(callback,delay,...args)=>{if(delay!==80)return previous.setTimeout(callback,delay,...args);timers.set(++serial,()=>callback(...args));return serial;};globalThis.clearTimeout=id=>timers.delete(id)||previous.clearTimeout(id);
  globalThis.fetch=(input,options)=>{const url=new URL(input,'http://fixture');if(url.pathname.endsWith('/chromosomes'))return Promise.resolve({ok:true,json:async()=>[{name:'chr1',size:1000000}]});if(url.searchParams.get('tracks')==='true'){const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));return Promise.resolve({ok:true,json:async()=>({genome:'hg38',chrom:'chr1',start,end,source:'UCSC',tracks:[],warnings:[]})});}return new Promise(resolve=>requests.push({url,options,resolve}));};
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await render({});const first=await start();assert.equal(requests.length,1);await render({actorId:'second',sessionToken:{}});assert.equal(requests[0].options.signal.aborted,true);const second=await start();assert.equal(requests.length,2);const count=streams.length;await act(async()=>{respond(requests[0],'A');await first.pending;});assert.equal(streams.length,count,'retired actor response never republishes');
  await act(async()=>{respond(requests[1],'C');await second.pending;});const current=streams.at(-1);assert.equal(current.sequence,'CCCC');const lookup=createSequenceBaseLookup(props.state,current,{actorId:'second'});assert.equal(lookup(8).base,'C');
  await render({sessionToken:{}});assert.equal(lookup(8).status,'unloaded','same actor new session retires old authority synchronously on commit');assert.equal(timers.size,1);assert.deepEqual(errors,[]);assert.deepEqual(props.view,{center:10,span:4});
 }finally{if(root)await act(async()=>root.unmount());for(const request of requests)respond(request,'A');globalThis.fetch=previous.fetch;globalThis.setTimeout=previous.setTimeout;globalThis.clearTimeout=previous.clearTimeout;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;}
});
