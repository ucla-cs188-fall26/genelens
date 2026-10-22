import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEvidenceTracks} from '../src/useEvidenceTracks.js';
import {EvidenceCache} from '../shared/evidence-cache.js';
import {evidenceWireResponse} from './helpers/evidence-wire-response.js';

async function transportFixture(run,locationPatch={},initial={}){
 const originals={fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,act:globalThis.IS_REACT_ACT_ENVIRONMENT,cacheSet:EvidenceCache.prototype.set};
 const timers=new Map(),requests=[],cached=[];let current,next=0;
 const intent={id:'transport',source:'UCSC',kind:'signal'};
 let props={owner:'one',state:{tracks:[],trackIntents:[intent],overlays:{}},location:{genome:'hg38',chrom:'chr1',size:1024,...locationPatch},view:{center:512,span:1024},...initial};
 const canvas={width:20,height:20},root=createRoot(canvas);
 function Harness(){current=useEvidenceTracks(props.state,props.location,props.view,true,props.owner,null,props.acquisition);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness)));};
 const fire=async delay=>{const item=[...timers].find(([,timer])=>timer.delay===delay);assert.ok(item,`timer ${delay} exists`);timers.delete(item[0]);await act(async()=>item[1].callback());};
 const respond=async(request,{status=200,body,network=false}={})=>act(async()=>{
  request.done=true;
  if(network){request.reject(TypeError('offline'));return;}
  request.resolve(status>=400?new Response('{}',{status}):evidenceWireResponse(request.url,body??{id:intent.id,status:'complete',sourceVersion:props.state.trackIntents[0].sourceVersion||'v1',features:[{id:'observed',start:500,end:501,value:2}],completeness:{complete:true}}));
 });
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  globalThis.fetch=(url,options)=>new Promise((resolve,reject)=>requests.push({url,options,resolve,reject,done:false}));
  globalThis.setTimeout=(callback,delay,...args)=>{if(![100,500,1000].includes(delay))return originals.setTimeout(callback,delay,...args);const id={transportTimer:++next};timers.set(id,{delay,callback:()=>callback(...args)});return id;};
  globalThis.clearTimeout=id=>timers.delete(id)||originals.clearTimeout(id);
  EvidenceCache.prototype.set=function(key,value){cached.push({key,value});return originals.cacheSet.call(this,key,value);};
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await render({});await fire(100);
  await run({get current(){return current;},get props(){return props;},requests,timers,cached,render,fire,respond});
 }finally{
  await act(async()=>root.unmount());assert.equal(timers.size,0,'all evidence debounce/backoff timers retired');
  EvidenceCache.prototype.set=originals.cacheSet;globalThis.fetch=originals.fetch;globalThis.setTimeout=originals.setTimeout;globalThis.clearTimeout=originals.clearTimeout;
  if(originals.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=originals.act;
 }
}

test('late known source extent refreshes terminal membership at unchanged viewport coordinates',()=>transportFixture(async f=>{
 const body={id:'transport',status:'complete',sourceVersion:'v1',features:[{id:'terminal',start:1024,end:1024,value:null,anchor:{kind:'boundary'}}],completeness:{complete:true}};
 await f.respond(f.requests[0],{body});assert.equal(f.current.tracks[0].features.length,0);
 await f.render({location:{...f.props.location,size:1024}});
 assert.equal(f.current.tracks[0].features.length,1,'arrival of exact source extent must not retain the old half-open snapshot');
 assert.equal(f.current.tracks[0].features[0].start,1024);assert.equal(f.current.tracks[0].features[0].end,1024);
}, {size:undefined}));

test('actual mounted remote evidence publishes zero-row root before completion and caches only admitted terminal',()=>transportFixture(async f=>{
 const source={assembly:'hg38',source:'UCSC',hubUrl:null,catalogId:'transport',sourceTrack:'transport',sample:null,snapshotId:null};
 const authority={schema:'biolens-evidence-progress/1',streamId:'mounted-stream',source,chrom:'chr1',start:0,end:1024,requestedSourceVersion:null};
 const origin={start:0,end:1024,sourceVersion:'v1',fetchedAt:'2026-10-22T00:00:00.000Z'};
 const encode=value=>new TextEncoder().encode(JSON.stringify(value)+'\n');let stream;
 const response=new Response(new ReadableStream({start(controller){stream=controller;}}),{headers:{'content-type':'application/x-ndjson','x-biolens-evidence-stream':'mounted-stream'}});
 try{
  await act(async()=>{f.requests[0].resolve(response);stream.enqueue(encode({...authority,seq:0,type:'page',page:{start:0,end:1024,depth:0,features:[],returnedRows:0,truncated:false,sourceVersion:'v1',fetchedAt:origin.fetchedAt,rowProvenance:[]}}));});
  assert.equal(f.current.tracks[0].status,'partial','validated root is visible while clean terminal EOF is still held');
  assert.equal(f.current.tracks[0].completeness.complete,false);assert.deepEqual(f.current.tracks[0].features,[]);assert.equal(f.cached.length,0);
  assert.equal(new URL(f.requests[0].url,'http://test').searchParams.get('delivery'),'progressive');
  await act(async()=>{stream.enqueue(encode({...authority,seq:1,type:'complete',snapshot:{id:'transport',features:[],status:'empty',truncated:false,sourceVersion:'v1',sourceVersions:['v1'],versionStatus:'consistent',retrievals:[origin],completeness:{complete:true,returned:0}}}));stream.close();stream=null;});
  assert.equal(f.current.tracks[0].status,'empty');assert.equal(f.current.tracks[0].completeness.complete,true);assert.equal(f.cached.length,1);
 }finally{if(stream)await act(async()=>stream.close());}
}));

for(const retirement of ['cancel','owner','source'])test(`mounted progressive ${retirement} retires held reader and blocks terminal/cache publication`,()=>transportFixture(async f=>{
 const source={assembly:'hg38',source:'UCSC',hubUrl:null,catalogId:'transport',sourceTrack:'transport',sample:null,snapshotId:null};
 const authority={schema:'biolens-evidence-progress/1',streamId:'held',source,chrom:'chr1',start:0,end:1024,requestedSourceVersion:null};
 let cancelled=0;const body=new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode(JSON.stringify({...authority,seq:0,type:'page',page:{start:0,end:1024,depth:0,features:[],returnedRows:0,truncated:false,sourceVersion:'v1',fetchedAt:'observed',rowProvenance:[]}})+'\n'));},cancel(){cancelled++;}});
 await act(async()=>f.requests[0].resolve(new Response(body,{headers:{'content-type':'application/x-ndjson','x-biolens-evidence-stream':'held'}})));
 assert.equal(f.current.tracks[0].status,'partial');assert.equal(f.cached.length,0);
 if(retirement==='cancel')await act(async()=>f.current.cancel('transport'));
 else await f.render(retirement==='owner'?{owner:'replacement'}:{state:{...f.props.state,trackIntents:[{...f.props.state.trackIntents[0],sourceVersion:'v2'}]}});
 assert.equal(f.requests[0].options.signal.aborted,true);assert.equal(cancelled,1);assert.equal(body.locked,false);assert.equal(f.cached.length,0);assert.deepEqual(f.current.tracks[0].features,[]);
 if(retirement==='cancel')assert.equal(f.current.tracks[0].status,'cancelled');
}));

test('actual mounted canonical aliases share one held reader without dropping either source intent',()=>{
 const aliases=['alias-a','alias-b'].map(id=>({id,catalogId:'transport',sourceTrack:'transport',assembly:'hg38',source:'UCSC',kind:'signal'}));
 return transportFixture(async f=>{
  assert.equal(f.requests.length,1,'local presentation aliases cannot duplicate the canonical transport');
  const streamId='aliases',authority={schema:'biolens-evidence-progress/1',streamId,source:{assembly:'hg38',source:'UCSC',hubUrl:null,catalogId:'transport',sourceTrack:'transport',sample:null,snapshotId:null},chrom:'chr1',start:0,end:1024,requestedSourceVersion:null};
  let cancelled=0;const body=new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode(JSON.stringify({...authority,seq:0,type:'page',page:{start:0,end:1024,depth:0,features:[],returnedRows:0,truncated:false,sourceVersion:'v1',fetchedAt:'observed',rowProvenance:[]}})+'\n'));},cancel(){cancelled++;}});
  await act(async()=>f.requests[0].resolve(new Response(body,{headers:{'content-type':'application/x-ndjson','x-biolens-evidence-stream':streamId}})));
  assert.deepEqual(f.current.tracks.map(x=>[x.id,x.status]),[['alias-a','partial'],['alias-b','partial']]);await act(async()=>f.current.cancel('alias-a'));assert.equal(cancelled,0);assert.equal(f.current.tracks[0].status,'cancelled');assert.equal(f.current.tracks[1].status,'partial');await act(async()=>f.current.cancel('alias-b'));assert.equal(cancelled,1);assert.equal(body.locked,false);assert.deepEqual(f.props.state.trackIntents,aliases);assert.equal(f.cached.length,0);
 },{},{state:{tracks:[],trackIntents:aliases,overlays:{}},acquisition:{actorId:'actor',sessionToken:{},catalog:[]}});
});

for(const network of [true,false])test(`mounted evidence automatically recovers ${network?'network':'HTTP503'} failure and retains observed rows`,()=>transportFixture(async f=>{
 await f.respond(f.requests[0]);assert.equal(f.current.tracks[0].status,'complete');const rows=f.current.tracks[0].features;
 await act(async()=>f.current.retry('transport'));await f.fire(100);
 await f.respond(f.requests[1],{network,status:503});assert.equal(f.current.tracks[0].status,'retrying');assert.deepEqual(f.current.tracks[0].features,rows);
 await f.fire(500);assert.equal(f.requests.length,3);await f.respond(f.requests[2]);
 assert.equal(f.current.tracks[0].status,'complete');assert.equal(f.current.tracks[0].completeness.complete,true);
 assert.equal(f.props.state.trackIntents.length,1);assert.deepEqual(f.props.state.overlays,{});
}));

test('mounted evidence stops after its finite transient retry budget',()=>transportFixture(async f=>{
 await f.respond(f.requests[0],{status:503});assert.equal(f.current.tracks[0].status,'retrying');
 await f.fire(500);await f.respond(f.requests[1],{status:503});await f.fire(1000);await f.respond(f.requests[2],{status:503});
 assert.equal(f.requests.length,3);assert.equal(f.current.tracks[0].status,'failed');assert.equal(f.current.tracks[0].completeness.complete,false);assert.equal(f.timers.size,0);
}));

for(const status of [400,401,403,404,200])test(`mounted evidence never retries ${status===200?'invalid successful records':status}`,()=>transportFixture(async f=>{
 await f.respond(f.requests[0],{status,...(status===200?{body:{features:'invalid'}}:{})});
 assert.equal(f.requests.length,1);assert.equal(f.current.tracks[0].status,'failed');assert.equal(f.timers.size,0);assert.equal(f.cached.length,0);
}));

test('mounted cancellation during backoff retires timer and blocks a previously queued retry',()=>transportFixture(async f=>{
 await f.respond(f.requests[0],{status:503});const retired=[...f.timers.values()].find(timer=>timer.delay===500).callback;
 await act(async()=>f.current.cancel('transport'));assert.equal(f.current.tracks[0].status,'cancelled');assert.equal(f.timers.size,0);
 await act(async()=>retired());assert.equal(f.requests.length,1);assert.equal(f.cached.length,0);
}));

for(const change of ['owner','source'])test(`mounted ${change} change retires backoff and rejects stale in-flight cache admission`,()=>transportFixture(async f=>{
 await f.respond(f.requests[0],{status:503});const retired=[...f.timers.values()].find(timer=>timer.delay===500).callback;
 await f.render(change==='owner'?{owner:'two'}:{state:{...f.props.state,trackIntents:[{...f.props.state.trackIntents[0],sourceVersion:'v2'}]}});
 await act(async()=>retired());assert.equal(f.requests.length,1);await f.fire(100);assert.equal(f.requests.length,2);
 const old=f.requests[1];await f.render({owner:'third'});assert.equal(old.options.signal.aborted,true);
 await f.respond(old);assert.equal(f.cached.length,0,'obsolete result never enters dormant cache');assert.deepEqual(f.current.tracks[0].features,[]);
 await f.fire(100);await f.respond(f.requests[2]);assert.equal(f.current.tracks[0].status,'complete');assert.equal(f.cached.length,1);
}));

test('actual mounted subscriber cancels publication, retains retry rows, resumes and isolates owners/sources',async()=>{
 const originals={fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,act:globalThis.IS_REACT_ACT_ENVIRONMENT,cacheSet:EvidenceCache.prototype.set};
 const timers=new Map(),requests=[];let timerId=0,current;
 const intents=[{id:'a',source:'UCSC',kind:'signal'},{id:'b',source:'UCSC',kind:'signal'}];
 let props={owner:'one',state:{tracks:[],trackIntents:intents,overlays:{}},location:{genome:'hg38',chrom:'chr1',size:10000},view:{center:1500,span:2048}};
 const canvas={width:20,height:20},root=createRoot(canvas);
 function Harness(){current=useEvidenceTracks(props.state,props.location,props.view,true,props.owner);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness)));};
 const start=async()=>act(async()=>{const callbacks=[...timers.values()];timers.clear();callbacks.forEach(callback=>callback());});
 const finish=async(request,tag='observed')=>act(async()=>{request.done=true;request.resolve(evidenceWireResponse(request.url,{id:request.id,status:'complete',sourceVersion:request.start===0?'v1':'v2',features:[{id:`${tag}-${request.id}-${request.start}`,start:request.start+600,end:request.start+601,value:2}],completeness:{complete:true}}));});
 const drain=async()=>{for(let index=0;index<12;index++){const pending=requests.filter(request=>!request.done);if(!pending.length)return;for(const request of pending)await finish(request);}assert.fail('Unbounded tile requests');};
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  // Force the real dormant cache's payload-too-large path without allocating
  // a huge fixture; active exact pages must independently survive retries.
  EvidenceCache.prototype.set=function(key,value){this.maxBytes=1;return originals.cacheSet.call(this,key,value);};
  globalThis.fetch=url=>new Promise(resolve=>{const parsed=new URL(url,'http://test');requests.push({url,id:parsed.searchParams.get('id'),start:Number(parsed.searchParams.get('start')),resolve,done:false});});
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
