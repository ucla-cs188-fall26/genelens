import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useReferenceViewport} from '../src/use-reference-viewport.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {readReferenceSequenceCoverage} from '../shared/reference-sequence-store.js';
const Mi=1024*1024,zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const policy=Object.freeze({capacity:Object.freeze({readers:3,transientBytes:192*Mi,retainedBytes:128*Mi,rowSlots:65536,keySlots:16*Mi}),foregroundReserve:Object.freeze({readers:1,transientBytes:64*Mi,retainedBytes:36*Mi,rowSlots:16384,keySlots:4*Mi}),nativeReservation:Object.freeze({readers:1,transientBytes:64*Mi,retainedBytes:2*Mi,rowSlots:8192,keySlots:4*Mi}),storeReservation:Object.freeze({...zero,retainedBytes:32*Mi,rowSlots:8192}),priorityByPurpose:Object.freeze({'visible-sequence':'foreground','motif-halo':'evidence','transcript-flank':'evidence',prefetch:'evidence'}),serverClassByPurpose:Object.freeze({'visible-sequence':'foreground','motif-halo':'background','transcript-flank':'background',prefetch:'prefetch'})});
async function fixture(run,options={}){
 const original={fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,hadAct:Object.hasOwn(globalThis,'IS_REACT_ACT_ENVIRONMENT'),act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 const governor=createEvidenceResourceGovernor({capacity:options.capacity??policy.capacity,foregroundReserve:options.foregroundReserve??policy.foregroundReserve}),ledgers=[],timers=new Map(),requests=[],streams=[],errors=[],loading=[],pending=[];let serial=0,root,props,blocker;
 const makeResources=(actorId,sessionToken)=>{const ledger=createGovernedEvidenceResourceLedger({governor,actorId,sessionToken,isCurrent:()=>props?.actorId===actorId&&props?.sessionToken===sessionToken,capacity:policy.capacity,foregroundReserve:policy.foregroundReserve});ledgers.push(ledger);return Object.freeze({...policy,ledger});};
 const sessionToken={};props={actorId:'actor-A',sessionToken,isCurrent:()=>true,work:{id:'work'},state:{genome:'hg38',chrom:'chr1',start:200000,end:200004,sequence:'ACGT',browsingReference:true},view:{center:50000,span:100000},sceneLevel:'sequence',chromosomes:[{name:'chr1',size:1000000}],historyIndex:null,tileCache:{current:new Map()},evidenceContextOwner:'source-intent',setChromosomeAssembly(){},setChromosomes(){},setMetadataStatus(){},setStream:value=>streams.push(value),setLoadingTiles:value=>loading.push(value),fail:value=>errors.push(value)};
 props.resources=options.pending?options.pendingValue:makeResources(props.actorId,sessionToken);
 if(options.block&&props.resources)blocker=props.resources.ledger.request({key:'owned-reader-blocker',subscriber:{},priority:'foreground',reservation:{...zero,readers:3}});
 const flush=async()=>{await act(async()=>{for(let i=0;i<100;i++)await Promise.resolve();});};
 function Harness(){useReferenceViewport(props);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness)));};
 const fire=async()=>{const entry=timers.entries().next().value;assert.ok(entry,'original80ms viewport timer exists');timers.delete(entry[0]);let job;await act(async()=>{job=Promise.resolve(entry[1]());job.catch(()=>{});pending.push(job);for(let i=0;i<60;i++)await Promise.resolve();});return {pending:job};};
 const regionRequests=()=>requests.filter(request=>request.url.pathname==='/api/region');
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.setTimeout=(fn,delay,...args)=>{if(delay!==80)return original.setTimeout(fn,delay,...args);const id=++serial;timers.set(id,()=>fn(...args));return id;};globalThis.clearTimeout=id=>timers.delete(id)||original.clearTimeout(id);
  globalThis.fetch=async(input,fetchOptions={})=>{const url=new URL(input,'http://fixture');if(url.pathname.endsWith('/chromosomes'))return new Response(JSON.stringify([{name:'chr1',size:1000000}]),{headers:{'content-type':'application/json'}});
   assert.equal(url.pathname,'/api/region');assert.ok(fetchOptions.method===undefined||fetchOptions.method==='GET');const request={url,signal:fetchOptions.signal,cancels:0};requests.push(request);
   const value=()=>{const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));return {genome:url.searchParams.get('genome'),chrom:url.searchParams.get('chrom'),start,end,sequence:'N'.repeat(end-start),source:'UCSC',tracks:[],warnings:[],fetchedAt:'2026-10-23T00:00:00Z'};};
   if(!options.held)return new Response(JSON.stringify(value()),{headers:{'content-type':'application/json'}});
   const body=new ReadableStream({start(controller){request.controller=controller;},cancel(){request.cancelled=true;request.cancels++;return new Promise(resolve=>request.finishCancel=resolve);}});request.body=body;request.respond=()=>{request.controller.enqueue(new TextEncoder().encode(JSON.stringify(value())));request.controller.close();request.closed=true;};return new Response(body,{headers:{'content-type':'application/json'}});
  };
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});
  await run({get props(){return props;},get latest(){return streams.filter(Boolean).at(-1);},governor,requests:regionRequests,streams,errors,loading,timers,makeResources,render,flush,fire,blocker});
 }finally{
  try{if(root)await act(async()=>root.unmount());for(const request of regionRequests()){request.finishCancel?.();if(request.body&&!request.closed&&!request.cancelled){request.controller.close();request.closed=true;}}await act(async()=>{blocker?.release();blocker?.finish();await Promise.allSettled(pending);for(let i=0;i<100;i++)await Promise.resolve();});for(const ledger of ledgers)ledger.dispose();assert.deepEqual(governor.diagnostics().used,zero);governor.dispose();assert.equal(timers.size,0);}
  finally{globalThis.fetch=original.fetch;globalThis.setTimeout=original.setTimeout;globalThis.clearTimeout=original.clearTimeout;if(original.hadAct)globalThis.IS_REACT_ACT_ENVIRONMENT=original.act;else delete globalThis.IS_REACT_ACT_ENVIRONMENT;}
 }
}

for(const pendingValue of [null,undefined])test('actual governed field '+String(pendingValue)+' stays pending without legacy DNA fallback',()=>fixture(async f=>{
 assert.equal(f.timers.size,0,'pending resources must not schedule legacy DNA timer');assert.equal(f.requests().length,0);assert.equal(f.latest?.resourceState?.status,'waiting');assert.equal(f.latest?.sequence,undefined);assert.deepEqual(f.errors,[]);
},{pending:true,pendingValue}));

test('ready actual governed hook forwards scoped callbacks, preserves trueN and charges only retained store after EOF',()=>fixture(async f=>{
 await f.fire();await f.flush();assert.equal(f.requests().length,1);assert.equal(f.requests()[0].url.searchParams.get('purpose'),'visible-sequence');assert.equal(f.requests()[0].url.searchParams.get('tracks'),'false');assert.equal(f.latest.sequence.length,100000);assert.ok(/^N+$/.test(f.latest.sequence));assert.equal(f.latest.referenceCoverage.status,'ready');assert.ok(readReferenceSequenceCoverage(f.latest.referenceCoverage,{genome:'hg38',chrom:'chr1',actorId:'actor-A'}));assert.equal(f.governor.diagnostics().used.readers,0);assert.equal(f.governor.diagnostics().used.retainedBytes,32*Mi);assert.deepEqual(f.errors,[]);assert.equal(f.props.state.sequence,'ACGT');
}));

test('actual queued resource source is not failed provider DNA and resumes after exact capacity release',()=>fixture(async f=>{
 const {pending:work}=await f.fire();await f.flush();assert.equal(f.requests().length,0);assert.equal(f.latest?.resourceState?.status,'waiting');assert.equal(f.latest?.sequence,undefined);assert.deepEqual(f.errors,[]);
 await act(async()=>{f.blocker.release();f.blocker.finish();});await work;await f.flush();assert.equal(f.requests().length,1);assert.equal(f.latest.referenceCoverage.status,'ready');assert.equal(f.latest.sequence.length,100000);assert.deepEqual(f.errors,[]);
},{block:true}));

test('actual refused resource request stays unloaded with no provider-failure toast or optional enrichment',()=>fixture(async f=>{
 await f.fire();await f.flush();assert.equal(f.requests().length,0);assert.equal(f.latest?.resourceState?.status,'refused');assert.equal(f.latest?.sequence,undefined);assert.notEqual(f.latest?.sequenceStatus,'failed');assert.deepEqual(f.errors,[]);
},{capacity:{...policy.capacity,transientBytes:32*Mi},foregroundReserve:{...policy.foregroundReserve,transientBytes:0}}));

test('equivalent resource wrapper and contained closer views preserve actual verified store lifetime',()=>fixture(async f=>{
 await f.fire();await f.flush();const count=f.requests().length,resident=f.latest,coverage=f.latest.referenceCoverage;
 const reorder=value=>Object.fromEntries(Object.entries(value).reverse());
 await f.render({resources:{...f.props.resources,nativeReservation:reorder(f.props.resources.nativeReservation),storeReservation:reorder(f.props.resources.storeReservation),priorityByPurpose:reorder(f.props.resources.priorityByPurpose),serverClassByPurpose:reorder(f.props.resources.serverClassByPurpose)},view:{center:50000,span:72}});await f.flush();assert.equal(f.timers.size,0);assert.equal(f.requests().length,count);assert.equal(f.latest,resident);assert.equal(f.latest.sequence.length,100000);assert.ok(readReferenceSequenceCoverage(coverage,{genome:'hg38',chrom:'chr1',actorId:'actor-A'}));assert.deepEqual(f.errors,[]);
}));

test('actual governed actor/session retirement preserves old decoder debit and never publishes across null-pending gap',()=>fixture(async f=>{
 const first=await f.fire();await f.flush();assert.equal(f.requests().length,1);assert.equal(f.governor.diagnostics().used.readers,1,'actual scoped transport must own the admitted native ticket');
 const nextToken={};await f.render({actorId:'actor-B',sessionToken:nextToken,resources:null});await f.flush();assert.equal(f.requests()[0].signal.aborted,true);assert.equal(f.requests()[0].cancels,1);assert.equal(f.governor.diagnostics().used.readers,1);assert.equal(f.timers.size,0);assert.equal(f.latest?.sequence,undefined);
 const nextResources=f.makeResources('actor-B',nextToken);await f.render({resources:nextResources});const second=await f.fire();await f.flush();assert.equal(f.requests().length,1,'new session cannot reset parent native credit');assert.equal(f.latest?.resourceState?.status,'waiting');
 await act(async()=>f.requests()[0].finishCancel());await f.flush();assert.equal(f.requests().length,2);await act(async()=>{f.requests()[1].respond();await second.pending;await first.pending;});await f.flush();assert.equal(f.latest.sequence,'N'.repeat(100000));assert.ok(readReferenceSequenceCoverage(f.latest.referenceCoverage,{genome:'hg38',chrom:'chr1',actorId:'actor-B'}));assert.equal(f.governor.diagnostics().used.readers,0);assert.deepEqual(f.errors,[]);assert.equal(f.props.state.sequence,'ACGT');
},{held:true,capacity:{...policy.capacity,readers:1},foregroundReserve:{...policy.foregroundReserve,readers:0}}));

test('foreign owner and invalid governed policy refuse without an ungoverned request or provider error',()=>fixture(async f=>{
 const foreign=f.makeResources('foreign-actor',{});
 await f.render({resources:foreign});await f.flush();assert.equal(f.requests().length,0);assert.equal(f.timers.size,0);assert.equal(f.latest.resourceState.status,'refused');assert.equal(f.latest.sequence,undefined);assert.deepEqual(f.errors,[]);
 const valid=f.makeResources(f.props.actorId,f.props.sessionToken);
 await f.render({resources:{...valid,nativeReservation:{...valid.nativeReservation,transientBytes:1}}});await f.flush();assert.equal(f.requests().length,0);assert.equal(f.timers.size,0);assert.equal(f.latest.resourceState.status,'refused');assert.deepEqual(f.errors,[]);
 await f.render({resources:valid});await f.fire();await f.flush();assert.equal(f.requests().length,1);assert.equal(f.latest.referenceCoverage.status,'ready');assert.deepEqual(f.errors,[]);
}));
