import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEvidenceTracks} from '../src/useEvidenceTracks.js';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const reservation={readers:1,transientBytes:8192,retainedBytes:65536,rowSlots:256,keySlots:1024};
async function fixture(intents,blocked,run){
 const original={fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,act:globalThis.IS_REACT_ACT_ENVIRONMENT,hadAct:Object.hasOwn(globalThis,'IS_REACT_ACT_ENVIRONMENT')};
 const sessionToken={},ledger=createEvidenceResourceLedger({actorId:'actor',sessionToken,isCurrent:()=>true,capacity:reservation,foregroundReserve:zero}),requests=[],timers=new Map();let next=0,current;
 const blocker=blocked?ledger.request({key:'fixture-blocker',subscriber:{},priority:'evidence',reservation}):null;if(blocker)await blocker.ready;
 const resources={ledger,readerPolicy:{reservation,priority:'evidence'},cachePolicy:{maxEntries:8,maxBytes:65536},projectionPolicy:{reservation:{readers:0,transientBytes:4096,retainedBytes:4096,rowSlots:256,keySlots:1024}}};
 const state={tracks:[],trackIntents:intents,overlays:{}},canvas={width:20,height:20},root=createRoot(canvas);
 function Harness(){current=useEvidenceTracks(state,{genome:'hg38',chrom:'chr1',size:1024},{center:512,span:1024},true,'workspace',null,{actorId:'actor',sessionToken,catalog:[],resources});return null;}
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  globalThis.fetch=(url,{signal})=>new Promise((resolve,reject)=>{const request={url,signal,resolve,reject};requests.push(request);const abort=()=>reject(new DOMException('Fixture request retired.','AbortError'));signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();});
  globalThis.setTimeout=(callback,delay,...args)=>{if(delay!==100)return original.setTimeout(callback,delay,...args);const id={timer:++next};timers.set(id,()=>callback(...args));return id;};
  globalThis.clearTimeout=id=>timers.delete(id)||original.clearTimeout(id);
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Harness)));
  const timer=timers.entries().next().value;assert.ok(timer,'original evidence debounce exists');timers.delete(timer[0]);await act(async()=>timer[1]());
  await run({get current(){return current;},requests,ledger,intents});
 }finally{
  try{await act(async()=>root.unmount());}
  finally{try{blocker?.release();blocker?.finish();ledger.dispose();assert.deepEqual(ledger.diagnostics().used,zero);assert.equal(timers.size,0);}
   finally{globalThis.fetch=original.fetch;globalThis.setTimeout=original.setTimeout;globalThis.clearTimeout=original.clearTimeout;if(original.hadAct)globalThis.IS_REACT_ACT_ENVIRONMENT=original.act;else delete globalThis.IS_REACT_ACT_ENVIRONMENT;}}
 }
}
const intent=(id,catalogId=id)=>({id,catalogId,sourceTrack:catalogId,source:'UCSC',assembly:'hg38',kind:'signal'});
test('actual hook retains both aliases while native admission waits; stopping the last waiter never fetches',()=>fixture([intent('a','catalog'),intent('b','catalog')],true,async f=>{
 assert.deepEqual(f.current.tracks.map(track=>track.id),['a','b']);assert.equal(f.requests.length,0,'blocked ledger must prevent actual native fetch');
 assert.ok(f.current.tracks.every(track=>track.resourceState?.status==='waiting'));assert.equal(f.ledger.diagnostics().waiting,1);
 await act(async()=>f.current.cancel('a'));assert.equal(f.requests.length,0);assert.equal(f.ledger.diagnostics().waiting,1);
 await act(async()=>f.current.cancel('b'));assert.equal(f.requests.length,0);assert.equal(f.ledger.diagnostics().waiting,0);
 assert.deepEqual(f.current.tracks.map(track=>track.id),['a','b']);assert.ok(f.current.tracks.every(track=>track.status==='cancelled'));
}));
test('actual hook preserves every enabled source while one native stream admits and remaining sources wait',()=>fixture(Array.from({length:10},(_,i)=>intent('source-'+i)),false,async f=>{
 assert.deepEqual(f.current.tracks.map(track=>track.id),f.intents.map(track=>track.id));assert.equal(f.requests.length,1,'one-reader quota must not become ten native streams');
 assert.equal(f.current.tracks.filter(track=>track.resourceState?.status==='waiting').length,9);
 await act(async()=>f.current.cancel());assert.equal(f.requests.length,1);assert.ok(f.requests[0].signal.aborted);assert.equal(f.ledger.diagnostics().used.readers,0);
 assert.equal(f.current.tracks.length,10);assert.ok(f.current.tracks.every(track=>track.status==='cancelled'));
}));
