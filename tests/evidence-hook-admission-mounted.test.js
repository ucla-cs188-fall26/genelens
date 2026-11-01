import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEvidenceTracks} from '../src/useEvidenceTracks.js';
import {createEvidenceResourceLedger} from '../shared/evidence-resource-ledger.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {evidenceWireResponse} from './helpers/evidence-wire-response.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const reservation={readers:1,transientBytes:8192,retainedBytes:65536,rowSlots:256,keySlots:1024};
async function fixture(intents,blocked,run,options={}){
 const original={fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,act:globalThis.IS_REACT_ACT_ENVIRONMENT,hadAct:Object.hasOwn(globalThis,'IS_REACT_ACT_ENVIRONMENT')};
 const governor=options.governed?createEvidenceResourceGovernor({capacity:options.capacity??reservation,foregroundReserve:zero}):null;
 let sessionToken={};const makeLedger=()=>(governor?createGovernedEvidenceResourceLedger:createEvidenceResourceLedger)({...(governor?{governor}:{}),actorId:'actor',sessionToken,isCurrent:()=>true,capacity:options.capacity??reservation,foregroundReserve:zero});let ledger=makeLedger();const ledgers=[ledger],requests=[],timers=new Map();let next=0,current;
 const blocker=blocked?ledger.request({key:'fixture-blocker',subscriber:{},priority:'evidence',reservation}):null;if(blocker)await blocker.ready;
 // The reviewed policy computes logical reservations before projection; no
 // fixture-supplied output estimate can stand in for that preflight.
 const resources={ledger,readerPolicy:{reservation,priority:'evidence'},cachePolicy:{maxEntries:8,maxBytes:65536},projectionPolicy:{kind:'logical-v1',priority:'evidence'}};
 let state={tracks:[],trackIntents:intents,overlays:{},...options.state};const canvas={width:20,height:20},root=createRoot(canvas);let location={genome:'hg38',chrom:'chr1',size:1024,...options.location},view={center:512,span:1024,...options.view};
 function Harness(){current=useEvidenceTracks(state,location,view,true,'workspace',null,{actorId:'actor',sessionToken,catalog:[],resources});return null;}
 const render=async patch=>{location={...location,...patch.location};view={...view,...patch.view};await act(async()=>root.render(React.createElement(Harness)));};
 const replaceSession=async()=>{sessionToken={};ledger=makeLedger();ledgers.push(ledger);resources.ledger=ledger;await render({});return ledger;};
 const fire=async()=>{const timer=timers.entries().next().value;assert.ok(timer,'owned evidence debounce exists');timers.delete(timer[0]);await act(async()=>timer[1]());};
 const setSources=async(trackIntents,overlays={})=>{state={...state,trackIntents,overlays};await render({});};
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  globalThis.fetch=(url,{signal})=>new Promise((resolve,reject)=>{const request={url,signal,resolve,reject};requests.push(request);const abort=()=>reject(new DOMException('Fixture request retired.','AbortError'));signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();else if(options.response){const value=options.response(url);if(value!==undefined)resolve(value);}});
  globalThis.setTimeout=(callback,delay,...args)=>{if(delay!==100)return original.setTimeout(callback,delay,...args);const id={timer:++next};timers.set(id,()=>callback(...args));return id;};
  globalThis.clearTimeout=id=>timers.delete(id)||original.clearTimeout(id);
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Harness)));
  await fire();
  await run({get current(){return current;},requests,ledger,intents,render,replaceSession,fire,setSources});
 }finally{
  try{await act(async()=>root.unmount());}
  finally{try{blocker?.release();blocker?.finish();for(const owned of ledgers){owned.dispose();assert.deepEqual(owned.diagnostics().used,zero);}governor?.dispose();if(governor)assert.deepEqual(governor.diagnostics().used,zero);assert.equal(timers.size,0);}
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

test('actual opt-in session replacement aborts old native work but retains debit until captured cleanup fulfills',async()=>{
 let finishCancel,cancelled=0;
 try{await fixture([intent('visible','catalog')],false,async f=>{
  try{
  for(let i=0;i<8;i++)await act(async()=>{for(let j=0;j<20;j++)await Promise.resolve();});
  assert.equal(f.requests.length,1);assert.equal(f.ledger.diagnostics().used.readers,1);
  const replacement=await f.replaceSession();for(let i=0;i<8;i++)await act(async()=>Promise.resolve());
  assert.equal(cancelled,1);assert.equal(f.requests[0].signal.aborted,false,'native signal must not pre-error a pending cancellation ACK');assert.equal(f.ledger.diagnostics().used.readers,1,'abort intent is not native cleanup ACK');assert.equal(replacement.diagnostics().used.readers,0);
  await act(async()=>finishCancel());for(let i=0;i<8;i++)await act(async()=>Promise.resolve());
  assert.equal(f.requests[0].signal.aborted,true,'native abort follows the actual cancellation ACK');assert.equal(cancelled,1);assert.deepEqual(f.ledger.diagnostics().used,zero);assert.deepEqual(f.current.tracks.map(track=>track.id),['visible']);assert.equal(f.current.tracks[0].features.length,0);
  }finally{await act(async()=>finishCancel?.());}
 },{response:()=>new Response(new ReadableStream({cancel(){cancelled++;return new Promise(resolve=>finishCancel=resolve);}}),{headers:{'content-type':'application/x-ndjson','x-biolens-evidence-stream':'held-session'}})});
 }finally{finishCancel?.();}
});

test('actual admitted canonical aliases share one stream and preserve both funded scientific projections',()=>fixture([intent('a','catalog'),intent('b','catalog')],false,async f=>{
 for(let i=0;i<16;i++)await act(async()=>{for(let j=0;j<20;j++)await Promise.resolve();});
 assert.equal(f.requests.length,1);assert.deepEqual(f.current.tracks.map(track=>track.id),['a','b']);
 for(const track of f.current.tracks){assert.equal(track.completeness?.complete,true);assert.equal(track.features.length,1);assert.equal(track.features[0].start,100);assert.equal(track.features[0].value,2);}
 assert.ok(f.ledger.diagnostics().used.retainedBytes>0);assert.equal(f.ledger.diagnostics().used.readers,0);
},{capacity:{readers:1,transientBytes:8_000_000,retainedBytes:8_000_000,rowSlots:40000,keySlots:4_000_000},response:url=>evidenceWireResponse(url,{id:'a',status:'complete',sourceVersion:'v1',features:[{id:'observed',start:100,end:101,value:2}],completeness:{complete:true}})}));

test('actual projection refusal retains intent and raw ownership without reporting provider failure',()=>fixture([intent('visible','catalog')],false,async f=>{
 for(let i=0;i<12;i++)await act(async()=>{for(let j=0;j<20;j++)await Promise.resolve();});
 assert.equal(f.requests.length,1);assert.equal(f.current.tracks[0].id,'visible');assert.equal(f.current.tracks[0].status,'waiting');assert.equal(f.current.tracks[0].resourceState?.status,'refused');assert.equal(f.current.tracks[0].error,undefined);assert.match(f.current.tracks[0].retrievalMessage,/explicit capacity/);assert.ok(f.ledger.diagnostics().used.retainedBytes>0);
},{response:url=>evidenceWireResponse(url,{id:'visible',status:'complete',sourceVersion:'v1',features:[],completeness:{complete:true}})}));

test('Stop retains loaded observations but disabling exact source releases its dormant cache pin',()=>fixture([intent('visible','catalog')],false,async f=>{
 const flush=async()=>{for(let i=0;i<16;i++)await act(async()=>{for(let j=0;j<20;j++)await Promise.resolve();});};
 await flush();assert.equal(f.current.tracks[0].features[0].value,2);const charged=f.ledger.diagnostics().used.retainedBytes;assert.ok(charged>0);
 await act(async()=>f.current.cancel('visible'));assert.equal(f.current.tracks[0].features[0].value,2);assert.equal(f.ledger.diagnostics().used.retainedBytes,charged,'Stop never pretends loaded ownership was released');
 await f.setSources(f.intents,{visible:false});await flush();assert.deepEqual(f.current.tracks,[]);assert.deepEqual(f.ledger.diagnostics().used,zero,'disabled source must release its exact dormant cache pin too');
 await f.setSources([intent('visible','replacement')]);await flush();assert.equal(f.requests.length,1);assert.equal(f.current.tracks[0].features.length,0,'same display ID cannot resurrect a disabled old provider');
},{capacity:{readers:1,transientBytes:8_000_000,retainedBytes:8_000_000,rowSlots:40000,keySlots:4_000_000},response:url=>evidenceWireResponse(url,{id:'visible',status:'complete',sourceVersion:'v1',features:[{id:'observed',start:100,end:101,value:2}],completeness:{complete:true}})}));

test('actual capacity wait evicts only dormant cache ownership once and admits new locus reader',async()=>{
 let responses=0;
 await fixture([intent('visible','catalog')],false,async f=>{
  const flush=async()=>{for(let i=0;i<16;i++)await act(async()=>{for(let j=0;j<20;j++)await Promise.resolve();});};await flush();assert.equal(f.requests.length,1);assert.equal(f.current.tracks[0].features[0].value,2);
  const blocker=f.ledger.request({key:'explicit-projection-headroom-blocker',subscriber:{},priority:'evidence',reservation:{...zero,retainedBytes:8_000_000-reservation.retainedBytes}});
  try{await f.render({location:{size:100000},view:{center:4096,span:1024}});await flush();await blocker.ready;await f.fire();await flush();assert.equal(f.requests.length,2,'old dormant page pin alone must not indefinitely block a legal current reader');assert.equal(f.current.tracks[0].id,'visible');assert.equal(f.current.tracks[0].features.length,0,'new locus never adopts old-locus records');assert.equal(f.ledger.diagnostics().used.readers,1);}
  finally{await act(async()=>{blocker.release();blocker.finish();});}
 },{capacity:{readers:1,transientBytes:8_000_000,retainedBytes:8_000_000,rowSlots:40000,keySlots:4_000_000},response:url=>++responses===1?evidenceWireResponse(url,{id:'visible',status:'complete',sourceVersion:'v1',features:[{id:'observed',start:100,end:101,value:2}],completeness:{complete:true}}):undefined});
});

test('successful governed confirmation preserves dormant cache across locus round trip',()=>fixture([intent('visible','catalog')],false,async f=>{
 const flush=async()=>{for(let i=0;i<16;i++)await act(async()=>{for(let j=0;j<20;j++)await Promise.resolve();});};await flush();const first=f.requests.length;assert.equal(first,2);assert.equal(f.current.tracks[0].features[0].start,100);
 await f.render({view:{center:4096,span:1024}});await f.fire();await flush();assert.equal(f.requests.length,first+4);const beforeReturn=f.requests.length;
 await f.render({view:{center:512,span:1024}});await flush();assert.equal(f.current.tracks[0].features[0].start,100);assert.equal(f.current.tracks[0].completeness.complete,true);await f.fire();await flush();assert.equal(f.requests.length,beforeReturn,'confirmation-only waiting must never evict reusable dormant pages');
},{governed:true,location:{size:100000},capacity:{readers:1,transientBytes:8_000_000,retainedBytes:8_000_000,rowSlots:40000,keySlots:4_000_000},response:url=>{const start=Number(new URL(url,'http://fixture').searchParams.get('start'));return evidenceWireResponse(url,{id:'visible',status:'complete',sourceVersion:'v1',features:[{id:'observed-'+start,start:start+100,end:start+101,value:2}],completeness:{complete:true}});}}));

test('actual owned targeted retry preserves other source and replaces only current funded projection',async()=>{
 const counts=new Map();
 await fixture([intent('a'),intent('b')],false,async f=>{
  const flush=async()=>{for(let i=0;i<16;i++)await act(async()=>{for(let j=0;j<20;j++)await Promise.resolve();});};
  await flush();assert.equal(f.requests.length,2);assert.deepEqual(f.current.tracks.map(track=>track.features[0].value),[1,1]);
  await act(async()=>f.current.retry('a'));assert.deepEqual(f.current.tracks.map(track=>track.features[0].value),[1,1],'retry retains both current observed snapshots');
  await f.fire();await flush();assert.equal(f.requests.length,3);assert.deepEqual(f.current.tracks.map(track=>track.features[0].value),[2,1]);assert.deepEqual([...counts],[['a',2],['b',1]]);assert.ok(f.current.tracks.every(track=>track.completeness.complete));
 },{capacity:{readers:2,transientBytes:8_000_000,retainedBytes:8_000_000,rowSlots:40000,keySlots:4_000_000},response:url=>{const id=new URL(url,'http://fixture').searchParams.get('id'),count=(counts.get(id)??0)+1;counts.set(id,count);return evidenceWireResponse(url,{id,status:'complete',sourceVersion:'v1',features:[{id:'observed',start:100,end:101,value:count}],completeness:{complete:true}});}});
});

test('opt-in remote admission leaves saved local source semantics and records intact',()=>{
 const local={id:'local',source:'MANUAL',assembly:'hg38',kind:'signal'},feature={id:'local-row',start:200,end:201,value:3};
 return fixture([intent('remote'),local],true,async f=>{
  await f.fire();assert.equal(f.requests.length,0);assert.deepEqual(f.current.tracks.map(track=>track.id),['remote','local']);
  assert.equal(f.current.tracks[0].resourceState?.status,'waiting');assert.equal(f.current.tracks[1].features[0],feature);assert.equal(f.current.tracks[1].features[0].value,3);
  await act(async()=>f.current.cancel('remote'));assert.equal(f.current.tracks[1].features[0],feature);assert.equal(f.current.tracks[0].status,'cancelled');
 },{state:{genome:'hg38',chrom:'chr1',tracks:[{...local,features:[feature],status:'ready'}]}});
});

test('owned terminal cache projects late source extent and contained zoom before another native request',()=>fixture([intent('visible','catalog')],false,async f=>{
 const flush=async()=>{for(let i=0;i<12;i++)await act(async()=>{for(let j=0;j<20;j++)await Promise.resolve();});};
 await flush();assert.equal(f.current.tracks[0].completeness?.complete,true);assert.equal(f.current.tracks[0].features.length,0);const initialRequests=f.requests.length;assert.equal(initialRequests,2,'original unknown-extent tile plan includes its unchanged pan-margin tile');
 await f.render({location:{size:1024}});await flush();assert.equal(f.current.tracks[0].features.length,1);assert.equal(f.current.tracks[0].features[0].start,1024);assert.equal(f.current.tracks[0].features[0].end,1024);
 assert.equal(f.requests.length,initialRequests,'exact cached page reprojects without firing new debounce');
 await f.render({view:{center:768,span:512}});await flush();assert.equal(f.requests.length,initialRequests);assert.equal(f.current.tracks[0].features.length,1);assert.equal(f.current.tracks[0].completeness.complete,true);
},{location:{size:undefined},capacity:{readers:1,transientBytes:8_000_000,retainedBytes:8_000_000,rowSlots:40000,keySlots:4_000_000},response:url=>evidenceWireResponse(url,{id:'visible',status:'complete',sourceVersion:'v1',features:[{id:'terminal',start:1024,end:1024,value:null,anchor:{kind:'boundary'}}],completeness:{complete:true}})}));

test('actual hook publishes a funded validated root and incomplete metadata without implying complete coverage',()=>fixture([intent('visible','catalog')],false,async f=>{
 for(let i=0;i<12;i++)await act(async()=>{for(let j=0;j<20;j++)await Promise.resolve();});
 assert.equal(f.requests.length,1);const track=f.current.tracks[0];
 assert.equal(track.id,'visible');assert.equal(track.completeness?.complete,false);assert.equal(track.versionStatus,'unverified');
 assert.match(track.completionError??'',/bounded completion/);assert.ok(f.ledger.diagnostics().used.retainedBytes>0,'published raw, metadata and projection remain charged');
 await act(async()=>f.current.cancel());assert.equal(f.current.tracks[0].status,'cancelled');assert.ok(f.ledger.diagnostics().used.retainedBytes>0,'Stop retains published observations');
},{capacity:{readers:1,transientBytes:4_000_000,retainedBytes:4_000_000,rowSlots:20000,keySlots:2_000_000},response:url=>{
 const query=new URL(url,'http://fixture').searchParams,start=Number(query.get('start')),end=Number(query.get('end'));
 const source={assembly:'hg38',source:'UCSC',hubUrl:null,catalogId:'catalog',sourceTrack:'catalog',sample:null,snapshotId:null};
 const common={schema:'biolens-evidence-progress/1',streamId:'hook-owned',source,chrom:'chr1',start,end,requestedSourceVersion:null};
 const frames=[{...common,seq:0,type:'page',page:{start,end,depth:0,features:[],returnedRows:0,truncated:false,sourceVersion:null,fetchedAt:'observed',rowProvenance:[]}},{...common,seq:1,type:'incomplete',lastPageSeq:0,error:{code:'COMPLETION_FAILED',message:'bounded completion unavailable'}}];
 return new Response(frames.map(frame=>JSON.stringify(frame)+'\n').join(''),{headers:{'content-type':'application/x-ndjson','x-biolens-evidence-stream':'hook-owned'}});
}}));
test('actual hook preserves every enabled source while one native stream admits and remaining sources wait',()=>fixture(Array.from({length:10},(_,i)=>intent('source-'+i)),false,async f=>{
 assert.deepEqual(f.current.tracks.map(track=>track.id),f.intents.map(track=>track.id));assert.equal(f.requests.length,1,'one-reader quota must not become ten native streams');
 assert.equal(f.current.tracks.filter(track=>track.resourceState?.status==='waiting').length,9);
 await act(async()=>f.current.cancel());assert.equal(f.requests.length,1);assert.ok(f.requests[0].signal.aborted);assert.equal(f.ledger.diagnostics().used.readers,0);
 assert.equal(f.current.tracks.length,10);assert.ok(f.current.tracks.every(track=>track.status==='cancelled'));
}));

test('actual gene zoom reuses complete same-version covering source tiles without fetching loaded genes again',()=>fixture([{...intent('genes'),kind:'genes'}],false,async f=>{
 const settle=async()=>{for(let step=0;step<80;step++)await act(async()=>{for(let i=0;i<20;i++)await Promise.resolve();});};
 await settle();assert.equal(f.requests.length,4);assert.equal(f.current.tracks[0].status,'complete');assert.equal(f.current.tracks[0].features[0].id,'SIMULATED-cached-gene');
 const before=f.requests.length;
 await f.render({view:{center:8192,span:4096}});await settle();await f.fire();await settle();
 assert.equal(f.requests.slice(before).filter(request=>{const q=new URL(request.url,'http://fixture').searchParams;return Number(q.get('start'))<=7000&&Number(q.get('end'))>=7100;}).length,0,'already loaded gene interval must borrow validated original backing');
 assert.equal(f.requests.length,before+2,'empty margins remain exact-key only; no locus claim is minted from a cache key');
 assert.equal(f.current.tracks[0].status,'complete');assert.equal(f.current.tracks[0].features[0].id,'SIMULATED-cached-gene');assert.equal(f.current.tracks[0].viewportCoverage.start,6144);assert.equal(f.current.tracks[0].viewportCoverage.end,10240);
 await f.render({location:{chrom:'chr2'}});await settle();await f.fire();await settle();assert.ok(f.requests.length>before,'another chromosome cannot borrow old locus data');assert.equal(f.current.tracks[0].features[0]?.id,'SIMULATED-cached-gene');assert.equal(f.current.tracks[0].features[0].anchor.contig,'chr2');
},{location:{size:32768},view:{center:8192,span:8192},capacity:{readers:1,transientBytes:4_000_000,retainedBytes:4_000_000,rowSlots:40000,keySlots:4_000_000},response:url=>{
 const q=new URL(url,'http://fixture').searchParams,start=Number(q.get('start')),end=Number(q.get('end'));
 return evidenceWireResponse(url,{kind:'genes',type:'genePred',sourceVersion:'v1',features:start<=7000&&end>=7100?[{id:'SIMULATED-cached-gene',start:7000,end:7100}]:[]});
}}));
