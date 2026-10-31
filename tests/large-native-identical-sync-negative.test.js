import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/api.js';
import {initialState} from '../shared/model.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {createWorkspacePublicationOwner,workspacePublicationScope,readOwnedWorkspacePublication} from '../src/owned-workspace-publication.js';
import {sendWorkspaceJSON} from '../server/workspace-json-publication.js';
import {serializedWorkspaceResponse} from './helpers/serialized-workspace-response.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
// Controlled fetch streams exercise the ORIGINAL native parser/governor and
// original server serialization; these are not live HTTP/collaboration proofs.
for(const failure of ['short EOF','overflow','read error'])test(`large identical-refresh rejects ${failure} without consuming current source or notice control`,async()=>{
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:{id:'A'}},loadRef={current:0},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',retainTransportBytes:true,schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),originalFetch=globalThis.fetch;
 const state={...initialState(),sequence:'ACGT',reference:'ACGT'},raw={id:'A',owner:'u',members:['u'],roles:{u:'owner'},revision:0,initial:state,state,events:[],history:Array.from({length:125000},(_,index)=>({index,value:index+0.25}))},response=serializedWorkspaceResponse({});sendWorkspaceJSON(response,raw);const bytes=new TextEncoder().encode(response.wireBody),headers=Object.fromEntries(response.headers);let calls=0,cap,control;
 globalThis.fetch=async()=>{calls++;if(calls===1)return new Response(bytes,{headers});return new Response(new ReadableStream({start(stream){if(failure==='short EOF'){stream.enqueue(bytes.subarray(0,bytes.length-1));stream.close();}else if(failure==='overflow'){stream.enqueue(new Uint8Array(bytes.length+1));stream.close();}else stream.error(new Error('SIMULATED original stream read failed'));}}),{headers});};
 try{
  cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});const first=await api('/workspaces/A',undefined,{workspacePublication:cap}),accepted=owner.prepareAccept(first);workRef.current=first;assert.equal(accepted.commit(),true);owner.finishRead(cap);cap=null;
  control=await owner.beginEventNoticeControl({workspaceId:'A',isCurrent:()=>true});control.startTransport();control.signal.addEventListener('abort',()=>control.finishTransport(),{once:true});const before={...governor.diagnostics().used};
  cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true,retainIdenticalCurrent:true});await assert.rejects(api('/workspaces/A',undefined,{workspacePublication:cap}));owner.finishRead(cap);cap=null;
  assert.equal(calls,2);assert.equal(control.signal.aborted,false);assert.ok(readOwnedWorkspacePublication(first,scope));assert.equal(workRef.current,first);assert.deepEqual(governor.diagnostics().used,before);
 }finally{if(cap)owner.finishRead(cap);control?.finishTransport();owner.retire();governor.dispose();globalThis.fetch=originalFetch;assert.deepEqual(governor.diagnostics().used,zero);}
});
