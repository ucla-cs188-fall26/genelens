import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/api.js';
import {initialState} from '../shared/model.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {createWorkspacePublicationOwner,workspacePublicationScope,readOwnedWorkspacePublication} from '../src/owned-workspace-publication.js';
import {workspaceJSONShape} from '../server/workspace-json-publication.js';
import {yieldNativeWorkspaceTask} from '../shared/native-workspace-task.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
async function nativePair(run,{schedule}={}){
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:{id:'A'}},loadRef={current:0},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',retainTransportBytes:true,...(schedule?{schedule}:{})}),scope=workspacePublicationScope(owner),original=globalThis.fetch;
 const state={...initialState(),genome:'custom',chrom:'SIMULATED-yield-census',sequence:'C'.repeat(1800),tracks:[{id:'supplied-conservation',kind:'conservation',features:Array.from({length:1800},(_,i)=>({id:'feature'+i,start:i,end:i+1,value:0.5,details:{original:'KEEP'.repeat(150)}}))}]},raw={id:'A',owner:'u',members:['u'],roles:{u:'owner'},revision:0,initial:state,state,events:[]},text=JSON.stringify(raw),shape=workspaceJSONShape(text);let cap;
 globalThis.fetch=async()=>new Response(text,{headers:{'x-biolens-workspace-shape':JSON.stringify(shape)}});
 try{cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});const first=await api('/workspaces/A',undefined,{workspacePublication:cap}),accept=owner.prepareAccept(first);workRef.current=first;assert.equal(accept.commit(),true);owner.finishRead(cap);cap=null;await run({owner,scope,shape,first,governor,async identical(){cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true,retainIdenticalCurrent:true});const value=await api('/workspaces/A',undefined,{workspacePublication:cap});assert.equal(value,first);owner.finishRead(cap);cap=null;assert.ok(readOwnedWorkspacePublication(first,scope));}});}
 finally{if(cap)owner.finishRead(cap);globalThis.fetch=original;owner.retire();governor.dispose();assert.deepEqual(governor.diagnostics().used,zero);}
}

test('actual 1800-row native identical comparison retains original2048 quantum and exposes task count',async t=>{
 let yields=0;await nativePair(async f=>{const first=yields;await f.identical();const compared=yields-first;assert.equal(compared,Math.floor((f.shape.bytes-1)/2048));assert.ok(compared>1000);t.diagnostic(JSON.stringify({bytes:f.shape.bytes,firstConstructionYields:first,identicalByteComparisonYields:compared,quantum:2048,scope:'Actual producer counts only; no inferred elapsed-time measurement.'}));},{schedule:async()=>{yields++;}});
});

async function withTaskGlobals(run){const saved=Object.fromEntries(['scheduler','window','MessageChannel','setTimeout'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));try{await run();}finally{for(const [key,value]of Object.entries(saved))if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}}

test('browser MessageChannel fallback yields an actual task and clears both ports before settlement',()=>withTaskGlobals(async()=>{
 const Original=globalThis.MessageChannel;let channel,closed=0,timers=0;Object.defineProperty(globalThis,'scheduler',{configurable:true,value:undefined});Object.defineProperty(globalThis,'window',{configurable:true,value:{}});globalThis.MessageChannel=class{constructor(){channel=new Original();for(const port of [channel.port1,channel.port2]){const close=port.close.bind(port);port.close=()=>{closed++;close();};}return channel;}};globalThis.setTimeout=()=>{timers++;throw Error('Unexpected timer');};
 let settled=false;const pending=yieldNativeWorkspaceTask().then(()=>{settled=true;assert.equal(closed,2);});await Promise.resolve();assert.equal(settled,false,'must not resolve through only a microtask');await pending;assert.equal(channel.port1.onmessage,null);assert.equal(channel.port1.onmessageerror,null);assert.equal(timers,0);
}));

for(const failure of ['post','message'])test(`MessageChannel ${failure} failure clears captured ports/listeners without retry`,()=>withTaskGlobals(async()=>{
 let channel,closed=0,posts=0;Object.defineProperty(globalThis,'scheduler',{configurable:true,value:undefined});Object.defineProperty(globalThis,'window',{configurable:true,value:{}});globalThis.MessageChannel=class{constructor(){this.port1={onmessage:null,onmessageerror:null,close(){closed++;}};this.port2={close(){closed++;},postMessage(){posts++;if(failure==='post')throw Error('Original post failure');setImmediate(()=>channel.port1.onmessageerror());}};channel=this;}};
 await assert.rejects(yieldNativeWorkspaceTask(),failure==='post'?/Original post failure/:/continuation task failed/);assert.equal(posts,1);assert.equal(closed,2);assert.equal(channel.port1.onmessage,null);assert.equal(channel.port1.onmessageerror,null);
}));

test('unsupported/Node fallback retains original zero-delay task timer',()=>withTaskGlobals(async()=>{
 let calls=0;Object.defineProperty(globalThis,'scheduler',{configurable:true,value:undefined});Object.defineProperty(globalThis,'window',{configurable:true,value:undefined});globalThis.setTimeout=(callback,delay)=>{calls++;assert.equal(delay,0);return setImmediate(callback);};let settled=false;const pending=yieldNativeWorkspaceTask().then(()=>settled=true);await Promise.resolve();assert.equal(settled,false);await pending;assert.equal(calls,1);
}));

test('default original native producer uses available cooperative task yield instead of nested timer per chunk',async()=>{
 const originalScheduler=Object.getOwnPropertyDescriptor(globalThis,'scheduler'),originalTimer=globalThis.setTimeout;let tasks=0,timers=0;
 Object.defineProperty(globalThis,'scheduler',{configurable:true,value:{yield(){tasks++;return new Promise(setImmediate);}}});globalThis.setTimeout=(...args)=>{timers++;return originalTimer(...args);};
 try{await nativePair(async f=>{await f.identical();assert.ok(tasks>1000);assert.equal(timers,0);});}
 finally{globalThis.setTimeout=originalTimer;if(originalScheduler)Object.defineProperty(globalThis,'scheduler',originalScheduler);else delete globalThis.scheduler;}
});
for(const retirement of ['read-abort','owner-retire'])test(`default held native task cannot resume an obsolete ${retirement} comparison or refund its accepted parent early`,()=>withTaskGlobals(async()=>{
 let hold=false,enteredResolve,releaseTask,held=0,tasks=0;const entered=new Promise(resolve=>enteredResolve=resolve);
 Object.defineProperty(globalThis,'scheduler',{configurable:true,value:{yield(){tasks++;if(!hold)return new Promise(setImmediate);held++;enteredResolve();return new Promise(resolve=>releaseTask=resolve);}}});
 await nativePair(async({owner,scope,first,governor})=>{
  hold=true;const signal=new AbortController(),cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true,retainIdenticalCurrent:true,signal:signal.signal});let resolved=false;
  const pending=api('/workspaces/A',undefined,{workspacePublication:cap,signal:signal.signal}).then(value=>{resolved=true;return value;});
  try{
   await entered;assert.equal(held,1);assert.ok(readOwnedWorkspacePublication(first,scope),'original accepted source remains current while comparison waits');
   const heldCost={...governor.diagnostics().used};assert.ok(heldCost.readers>0);
   if(retirement==='read-abort'){signal.abort();assert.deepEqual(governor.diagnostics().used,heldCost,'abort intent cannot refund a held native continuation');}else owner.retire();
   // The native task itself has no cancellation API. The existing producer
   // rechecks retirement after its captured task settles; do not refund early.
   if(retirement==='read-abort')assert.ok(readOwnedWorkspacePublication(first,scope),'cancelling the observation must not retire its accepted parent');else assert.equal(readOwnedWorkspacePublication(first,scope),null);
   const beforeLate=tasks;releaseTask();await assert.rejects(pending,error=>error?.name==='AbortError');owner.finishRead(cap);await new Promise(setImmediate);await new Promise(setImmediate);
   assert.equal(resolved,false);assert.equal(tasks,beforeLate,'late native task must not resume another work slice');assert.equal(held,1);owner.finishRead(cap);
   if(retirement==='read-abort')assert.ok(readOwnedWorkspacePublication(first,scope));
  }finally{releaseTask?.();owner.finishRead(cap);}
 });
}));
