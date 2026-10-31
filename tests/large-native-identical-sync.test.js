import {estimateEvidenceEnvelope} from '../shared/evidence-projection-policy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import {api} from '../src/api.js';
import {initialState} from '../shared/model.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {createWorkspacePublicationOwner,workspacePublicationScope,readOwnedWorkspacePublication,isWorkspacePublicationCandidate,workspaceSourceReservation} from '../src/owned-workspace-publication.js';
import {sendWorkspaceJSON,workspaceJSONShape} from '../server/workspace-json-publication.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
async function fixture(run,{schedule=()=>Promise.resolve()}={}){
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:{id:'A'}},loadRef={current:0},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',retainTransportBytes:true,schedule:(...args)=>schedule(...args)}),scope=workspacePublicationScope(owner),originalFetch=globalThis.fetch;
 const state={...initialState(),genome:'hg38',chrom:'chr1',sequence:'ACGT'.repeat(30),reference:'ACGT'.repeat(30)},raw={id:'A',owner:'u',members:['u'],roles:{u:'owner'},revision:0,initial:state,state,events:[],history:Array.from({length:125000},(_,index)=>({index,value:index+0.25}))},app=express(),seen=[];let server,base,cap;
 app.get('/api/workspaces/A',(req,res)=>{res.setHeader('Connection','close');sendWorkspaceJSON(res,raw);});
 try{
  server=http.createServer(app);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;
  globalThis.fetch=async(input,options)=>{const response=await originalFetch(new URL(input,base),options);seen.push(response);return response;};
  cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});const first=await api('/workspaces/A',undefined,{workspacePublication:cap}),token=owner.prepareAccept(first);workRef.current=first;assert.equal(token.commit(),true);owner.finishRead(cap);cap=null;
  await run({owner,scope,governor,raw,first,seen,workRef,authRef,loadRef,policy,setSchedule:next=>{schedule=next;},read:async options=>{const readCap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true,...options});return {cap:readCap,pending:api('/workspaces/A',undefined,{workspacePublication:readCap})};}});
 }finally{if(cap)owner.finishRead(cap);owner.retire();governor.dispose();globalThis.fetch=originalFetch;if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}assert.deepEqual(governor.diagnostics().used,zero);}
}

test('original identical large native GET retains its source and live notice control without second whole-body admission',{timeout:10000},t=>fixture(async f=>{
 let cap,control,pending;const aborter=new AbortController();
 try{
  const shape=workspaceJSONShape(JSON.stringify(f.raw)),base=workspaceSourceReservation(shape).retained.retainedBytes+estimateEvidenceEnvelope({intentUnits:0,aliasCount:4}).retainedCost.retainedBytes;t.diagnostic(JSON.stringify({rawByteCount:shape.bytes,retainedAboveNativeBase:f.governor.diagnostics().used.retainedBytes-base}));const source=readOwnedWorkspacePublication(f.first,f.scope);assert.ok(source);assert.ok(source.counts.totalOwnKeys>375000);control=await f.owner.beginEventNoticeControl({workspaceId:'A',isCurrent:()=>true});control.startTransport();control.signal.addEventListener('abort',()=>control.finishTransport(),{once:true});const before={...f.governor.diagnostics().used};
  cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true,retainIdenticalCurrent:true,signal:aborter.signal});pending=api('/workspaces/A',undefined,{workspacePublication:cap});pending.catch(()=>{});
  while(f.seen.length<2)await new Promise(setImmediate);for(let index=0;index<12;index++)await new Promise(setImmediate);
  assert.equal(control.signal.aborted,false,'identical native refresh must not retire its own still-current socket control to request a second whole workspace');
  const duplicate=await pending;assert.equal(duplicate,f.first);assert.ok(isWorkspacePublicationCandidate(duplicate,cap));assert.equal(isWorkspacePublicationCandidate({...duplicate},cap),false);assert.ok(readOwnedWorkspacePublication(f.first,f.scope));f.owner.finishRead(cap);cap=null;assert.deepEqual(f.governor.diagnostics().used,before);assert.equal(f.seen.length,2);
 }finally{aborter.abort();await pending?.catch(()=>{});if(cap)f.owner.finishRead(cap);control?.finishTransport();}
}));

test('same-length changed response cannot reuse large current native source', {timeout:10000},()=>fixture(async f=>{
 let cap,control,pending;const aborter=new AbortController(),closed=deferred();
 try{
  control=await f.owner.beginEventNoticeControl({workspaceId:'A',isCurrent:()=>true});control.startTransport();control.signal.addEventListener('abort',()=>{control.finishTransport();closed.resolve();},{once:true});
  f.raw.history[0].value=0.26;
  cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true,retainIdenticalCurrent:true,signal:aborter.signal});pending=api('/workspaces/A',undefined,{workspacePublication:cap});pending.catch(()=>{});
  await Promise.race([closed.promise,pending.then(()=>{throw Error('Changed body was incorrectly reused');})]);
  assert.equal(isWorkspacePublicationCandidate(f.first,cap),false);assert.equal(control.signal.aborted,true);assert.ok(readOwnedWorkspacePublication(f.first,f.scope));
 }finally{aborter.abort();await pending?.catch(()=>{});if(cap)f.owner.finishRead(cap);control?.finishTransport();}
}));

for(const retirement of ['auth','head','abort'])test(retirement+' retirement during large byte comparison denies reuse and cleans up',{timeout:10000},()=>fixture(async f=>{
 let cap,pending;const aborter=new AbortController();let retired=false;
 try{
  f.setSchedule(context=>{if(context?.phase==='native-identical-byte-compare'&&!retired){retired=true;if(retirement==='auth')f.authRef.current={phase:'anonymous'};else if(retirement==='head')f.workRef.current={...f.first};else aborter.abort();}return Promise.resolve();});
  cap=await f.owner.beginRead({workspaceId:'A',isCurrent:()=>true,retainIdenticalCurrent:true,signal:aborter.signal});pending=api('/workspaces/A',undefined,{workspacePublication:cap});
  await assert.rejects(pending,error=>error.name==='AbortError');assert.equal(retired,true);assert.equal(isWorkspacePublicationCandidate(f.first,cap),false);
  if(retirement==='abort')assert.ok(readOwnedWorkspacePublication(f.first,f.scope));else assert.equal(readOwnedWorkspacePublication(f.first,f.scope),null);
 }finally{aborter.abort();await pending?.catch(()=>{});if(cap)f.owner.finishRead(cap);}
}));

