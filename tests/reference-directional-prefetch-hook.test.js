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
if(!options.held||options.holdPrefetchOnly&&url.searchParams.get('purpose')!=='prefetch')return new Response(JSON.stringify(value()),{headers:{'content-type':'application/json'}});
   const body=new ReadableStream({start(controller){request.controller=controller;},cancel(){request.cancelled=true;request.cancels++;return new Promise(resolve=>request.finishCancel=resolve);}});request.body=body;request.respond=()=>{request.controller.enqueue(new TextEncoder().encode(JSON.stringify(value())));request.controller.close();request.closed=true;};return new Response(body,{headers:{'content-type':'application/json'}});
  };
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});
  await run({get props(){return props;},get latest(){return streams.filter(Boolean).at(-1);},governor,requests:regionRequests,streams,errors,loading,timers,makeResources,render,flush,fire,blocker});
 }finally{
  try{if(root)await act(async()=>root.unmount());for(const request of regionRequests()){request.finishCancel?.();if(request.body&&!request.closed&&!request.cancelled){request.controller.close();request.closed=true;}}await act(async()=>{blocker?.release();blocker?.finish();await Promise.allSettled(pending);for(let i=0;i<100;i++)await Promise.resolve();});for(const ledger of ledgers)ledger.dispose();assert.deepEqual(governor.diagnostics().used,zero);governor.dispose();assert.equal(timers.size,0);}
  finally{globalThis.fetch=original.fetch;globalThis.setTimeout=original.setTimeout;globalThis.clearTimeout=original.clearTimeout;if(original.hadAct)globalThis.IS_REACT_ACT_ENVIRONMENT=original.act;else delete globalThis.IS_REACT_ACT_ENVIRONMENT;}
 }
}


const prefetch=(f,blocked=null)=>({enabled:true,blocked,foregroundDemand:f.governor.foregroundDemand});
async function firstReady(f){await f.render({prefetch:prefetch(f)});await f.fire();await f.flush();assert.equal(f.requests().length,1);assert.equal(f.latest.referenceCoverage.status,'ready');assert.equal(f.timers.size,0,'first mount has no directional authority');}
test('actual hook requires ready visible target then quiet adjacent governed speculation at same useful sequence scale',()=>fixture(async f=>{
 await firstReady(f);
 await f.render({view:{center:150000,span:100000}});assert.equal(f.requests().length,1);await f.fire();await f.flush();
 assert.equal(f.requests().length,2);assert.equal(f.latest.start,100000);assert.equal(f.latest.end,200000);assert.equal(f.latest.referenceCoverage.status,'ready');
 assert.equal(f.timers.size,1,'ready directional navigation schedules one quiet speculative timer');
 await f.fire();await f.flush();assert.equal(f.requests().length,3);
 const speculative=f.requests()[2].url;assert.equal(speculative.searchParams.get('purpose'),'prefetch');assert.equal(speculative.searchParams.get('start'),'200000');assert.equal(speculative.searchParams.get('end'),'300000');assert.equal(speculative.searchParams.get('tracks'),'false');
 assert.equal(f.latest.start,100000);assert.equal(f.latest.end,200000);assert.equal(f.latest.sequence.length,100000);assert.equal(f.timers.size,0,'no chained whole-chromosome speculation');assert.deepEqual(f.errors,[]);
}));
test('actual hook never speculates while visible body is held',()=>fixture(async f=>{
 await f.render({prefetch:prefetch(f)});const first=await f.fire();await f.flush();assert.equal(f.requests().length,1);assert.equal(f.timers.size,0);assert.equal(f.latest.sequence,undefined);
 await f.render({view:{center:150000,span:100000}});await f.fire();await f.flush();assert.ok(f.requests().every(request=>request.url.searchParams.get('purpose')==='visible-sequence'));assert.equal(f.timers.size,0);
 // Cleanup releases captured bodies; held cleanup must remain charged until then.
 void first;
},{held:true}));
for(const blocked of ['foreground','memory'])test('actual hook '+blocked+' cancels queued speculative timer without changing exact visible DNA',()=>fixture(async f=>{
 await firstReady(f);await f.render({view:{center:150000,span:100000}});await f.fire();await f.flush();assert.equal(f.timers.size,1,'speculation pending before cancellation control');
 const ready=f.latest.referenceCoverage;await f.render({prefetch:prefetch(f,blocked)});await f.flush();assert.equal(f.timers.size,0);assert.equal(f.requests().length,2);assert.equal(f.latest.referenceCoverage.status,'ready');assert.equal(f.latest.sequence,'N'.repeat(100000));assert.ok(readReferenceSequenceCoverage(ready,{genome:'hg38',chrom:'chr1',actorId:'actor-A'}));assert.deepEqual(f.errors,[]);
 await f.render({prefetch:prefetch(f)});await f.flush();assert.equal(f.timers.size,0,'pressure clear alone is not a new navigation prediction');
}));
test('actual hook reversal retires forward prediction and zoom-only intent never speculates',()=>fixture(async f=>{
 await firstReady(f);await f.render({view:{center:150000,span:100000}});await f.fire();await f.flush();assert.equal(f.timers.size,1);
 await f.render({view:{center:50000,span:100000}});await f.flush();assert.equal(f.requests().length,2);assert.equal(f.latest.referenceCoverage.status,'ready');assert.equal(f.timers.size,0,'reverse target at left contig edge has no adjacent left interval');
 const zoomView={center:50000,span:72};await f.render({view:zoomView});await f.flush();assert.equal(f.timers.size,0);
 // The still-held admitted source window covers the closer viewport; do not
 // replace its publication merely to shrink grid padding.
 assert.deepEqual([f.latest.start,f.latest.end],[0,100000]);assert.equal(f.latest.sequence.length,100000);
 assert.ok(f.latest.start<=Math.floor(zoomView.center-zoomView.span/2)&&f.latest.end>=Math.ceil(zoomView.center+zoomView.span/2));
 assert.equal(f.requests().length,2);assert.deepEqual(f.errors,[]);
}));

test('actual higher-work cancellation retains started speculative decoder debit until real cleanup',()=>fixture(async f=>{
 await firstReady(f);await f.render({view:{center:150000,span:100000}});await f.fire();await f.flush();assert.equal(f.timers.size,1);const speculative=await f.fire();await f.flush();assert.equal(f.requests().length,3);assert.equal(f.requests()[2].url.searchParams.get('purpose'),'prefetch');assert.equal(f.governor.diagnostics().used.readers,1);
 await f.render({prefetch:prefetch(f,'foreground')});await f.flush();assert.equal(f.requests()[2].signal.aborted,true);assert.equal(f.requests()[2].cancels,1);assert.equal(f.governor.diagnostics().used.readers,1,'abort is not native cleanup credit');assert.equal(f.latest.start,100000);assert.equal(f.latest.sequence.length,100000);
 await act(async()=>f.requests()[2].finishCancel());await speculative.pending;await f.flush();assert.equal(f.governor.diagnostics().used.readers,0);assert.equal(f.latest.start,100000);assert.deepEqual(f.errors,[]);
},{held:true,holdPrefetchOnly:true}));

test('actual new contig retires speculation and does not carry old directional authority',()=>fixture(async f=>{
 await firstReady(f);await f.render({view:{center:150000,span:100000}});await f.fire();await f.flush();assert.equal(f.timers.size,1);
 await f.render({state:{...f.props.state,chrom:'chr2'},chromosomes:[...f.props.chromosomes,{name:'chr2',size:1000000}]});await f.flush();await f.fire();await f.flush();assert.equal(f.requests().length,3);assert.equal(f.requests()[2].url.searchParams.get('chrom'),'chr2');assert.equal(f.requests()[2].url.searchParams.get('purpose'),'visible-sequence');assert.equal(f.latest.chrom,'chr2');assert.equal(f.timers.size,0);assert.deepEqual(f.errors,[]);
}));

test('actual parent foreground demand cancels quiet prediction without relying on a React rerender',()=>fixture(async f=>{
 await firstReady(f);await f.render({view:{center:150000,span:100000}});await f.fire();await f.flush();assert.equal(f.timers.size,1);
 const higher=f.makeResources(f.props.actorId,f.props.sessionToken),ticket=higher.ledger.request({key:higher.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:policy.nativeReservation});
 try{assert.equal(f.governor.foregroundDemand.getSnapshot().blocked,true);assert.equal(f.timers.size,0,'live parent notification cancels queued prefetch before another render');await ticket.ready;assert.equal(f.requests().length,2);assert.equal(f.latest.referenceCoverage.status,'ready');}
 finally{const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring'].includes(status))ticket.finish();}
 await f.flush();assert.equal(f.timers.size,0,'pressure release alone does not resurrect canceled prediction');assert.deepEqual(f.errors,[]);
}));

test('actual missing channel and disabled prefetch preserve visible acquisition without speculation',()=>fixture(async f=>{
 await firstReady(f);await f.render({prefetch:{enabled:true,blocked:null},view:{center:150000,span:100000}});await f.fire();await f.flush();assert.equal(f.latest.referenceCoverage.status,'ready');assert.equal(f.requests().length,2);assert.equal(f.timers.size,0);
 await f.render({prefetch:{...prefetch(f),enabled:false},view:{center:250000,span:100000}});await f.fire();await f.flush();assert.equal(f.requests().length,3);assert.equal(f.timers.size,0);assert.deepEqual(f.errors,[]);
}));

test('actual adjacent prediction clips to known contig extent without a larger task or scene publication',()=>fixture(async f=>{
 await f.render({view:{center:840000,span:100000}});await firstReady(f);await f.render({view:{center:940000,span:100000}});await f.fire();await f.flush();assert.equal(f.latest.start,890000);assert.equal(f.latest.end,990000);await f.fire();await f.flush();const request=f.requests().at(-1).url;assert.equal(request.searchParams.get('purpose'),'prefetch');assert.equal(request.searchParams.get('start'),'990000');assert.equal(request.searchParams.get('end'),'1000000');assert.equal(f.latest.start,890000);assert.equal(f.latest.end,990000);assert.equal(f.timers.size,0);assert.deepEqual(f.errors,[]);
}));

test('actual distant same-contig goto does not inherit a pan prediction from the prior locus',()=>fixture(async f=>{
 await firstReady(f);await f.render({view:{center:750000,span:100000}});await f.fire();await f.flush();assert.equal(f.latest.start,700000);assert.equal(f.latest.end,800000);assert.equal(f.latest.referenceCoverage.status,'ready');assert.equal(f.requests().length,2);assert.equal(f.timers.size,0,'disjoint nonadjacent locus change is not continuous pan');assert.deepEqual(f.errors,[]);
}));

test('actual C reader and governed store finish foreground native demand before the final ready callback arms speculation',()=>fixture(async f=>{
 await firstReady(f);const observed=[];const setStream=value=>{f.streams.push(value);if(value?.referenceCoverage?.status==='ready')observed.push({start:value.start,blocked:f.governor.foregroundDemand.getSnapshot().blocked,readers:f.governor.diagnostics().used.readers});};
 await f.render({setStream,view:{center:150000,span:100000}});await f.fire();await f.flush();assert.ok(observed.some(value=>value.start===100000),'actual hook published current final ready coverage');assert.ok(observed.filter(value=>value.start===100000).every(value=>!value.blocked&&value.readers===0),'native EOF/cancel+releaseLock cleanup preceded core ready publication');assert.equal(f.timers.size,1);await f.fire();await f.flush();assert.equal(f.requests().at(-1).url.searchParams.get('purpose'),'prefetch');assert.deepEqual(f.errors,[]);
}));

test('actual spare-capacity wait retires only speculative demand with no retry loop or provider failure',()=>fixture(async f=>{
 await firstReady(f);await f.render({view:{center:150000,span:100000}});await f.fire();await f.flush();assert.equal(f.timers.size,1);
 const other=f.makeResources(f.props.actorId,f.props.sessionToken),ticket=other.ledger.request({key:other.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{...zero,readers:2}});await ticket.ready;
 try{await f.fire();await f.flush();assert.equal(f.requests().length,2,'speculation must not start past general reader quota');assert.equal(f.timers.size,0);assert.equal(f.latest.referenceCoverage.status,'ready');assert.deepEqual(f.errors,[]);}
 finally{const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring'].includes(status))ticket.finish();}
 await f.flush();assert.equal(f.requests().length,2);assert.equal(f.timers.size,0,'quota release does not auto-retry the consumed prediction');
}));

test('never-armed directional ready coverage waits through another foreground reader and arms only after its clear',()=>fixture(async f=>{
 await firstReady(f);const higher=f.makeResources(f.props.actorId,f.props.sessionToken),ticket=higher.ledger.request({key:higher.ledger.allocateResourceKey(),subscriber:{},priority:'foreground',reservation:policy.nativeReservation});await ticket.ready;
 try{await f.render({view:{center:150000,span:100000}});await f.fire();await f.flush();assert.equal(f.latest.start,100000);assert.equal(f.latest.referenceCoverage.status,'ready');assert.equal(f.governor.foregroundDemand.getSnapshot().blocked,true);assert.equal(f.requests().length,2);assert.equal(f.timers.size,0,'no speculative quiet timer while external foreground demand remains');}
 finally{const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring'].includes(status))ticket.finish();}
 await f.flush();assert.equal(f.governor.foregroundDemand.getSnapshot().blocked,false);assert.equal(f.timers.size,1,'never-armed current ready prediction may now settle');await f.fire();await f.flush();assert.equal(f.requests().length,3);assert.equal(f.requests()[2].url.searchParams.get('purpose'),'prefetch');assert.equal(f.latest.start,100000);assert.deepEqual(f.errors,[]);
}));

test('actual cached visible zoom keeps its resident source window instead of fetching padded outside DNA',()=>fixture(async f=>{
 await firstReady(f);const resident=f.latest;
 await f.render({view:{center:68112,span:63776}});if(f.timers.size){await f.fire();await f.flush();}
 assert.equal(f.requests().length,1,'a viewport wholly inside admitted DNA must not fetch padded missing bases');
 assert.equal(f.latest,resident,'same resident source publication survives scalar zoom');
 assert.deepEqual([f.latest.start,f.latest.end],[0,100000]);assert.equal(f.timers.size,0,'anchored zoom is not a new directional speculation');assert.deepEqual(f.errors,[]);
}));
test('resident-window hint cannot cross chromosome when optional intent is absent',()=>fixture(async f=>{
 await firstReady(f);await f.render({state:{...f.props.state,chrom:'chr2'},chromosomes:[...f.props.chromosomes,{name:'chr2',size:1000000}],view:{center:50000,span:72}});await f.fire();await f.flush();
 assert.equal(f.requests().length,2);const query=f.requests()[1].url;assert.equal(query.searchParams.get('chrom'),'chr2');assert.deepEqual([Number(query.searchParams.get('start')),Number(query.searchParams.get('end'))],[49920,50432]);assert.equal(f.latest.chrom,'chr2');assert.deepEqual(f.errors,[]);
}));
