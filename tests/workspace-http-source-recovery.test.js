import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/api.js';
import {initialState} from '../shared/model.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {createWorkspacePublicationOwner,workspacePublicationScope,readOwnedWorkspacePublication,isWorkspacePublicationCandidate} from '../src/owned-workspace-publication.js';
import {workspaceJSONShape} from '../server/workspace-json-publication.js';

for(const status of [502,503])test(`headerless HTTP ${status} preserves current source and permits original GET retry`,async()=>{
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:{id:'A'}},loadRef={current:0};
 const owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground'}),scope=workspacePublicationScope(owner),originalFetch=globalThis.fetch;
 const state=initialState(),raw={id:'A',owner:'u',members:['u'],roles:{u:'owner'},revision:0,initial:state,state,events:[]},body=JSON.stringify(raw),shape=JSON.stringify(workspaceJSONShape(body));let mode='native',canceled=0,cap;
 globalThis.fetch=async()=>mode==='native'?new Response(body,{headers:{'X-BioLens-Workspace-Shape':shape}}):new Response(new ReadableStream({start(c){c.enqueue(new TextEncoder().encode(JSON.stringify({error:'proxy failure',workspace:{...raw,revision:999}})));},cancel(){canceled++;}}),{status});
 async function read(){cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});return api('/workspaces/A',undefined,{workspacePublication:cap});}
 try{
  const first=await read(),accept=owner.prepareAccept(first);workRef.current=first;assert.equal(accept.commit(),true);owner.finishRead(cap);cap=null;const before={...governor.diagnostics().used};
  mode='failure';await assert.rejects(read(),error=>{assert.equal(error.status,status);assert.match(error.message,new RegExp(`HTTP ${status}`));assert.equal(error.workspace,undefined);return true;});owner.finishRead(cap);cap=null;
  assert.equal(canceled,1);assert.equal(workRef.current,first);assert.ok(readOwnedWorkspacePublication(first,scope));assert.deepEqual(governor.diagnostics().used,before);
  mode='native';const next=await read();assert.ok(isWorkspacePublicationCandidate(next,cap));const accepted=owner.prepareAccept(next);workRef.current=next;assert.equal(accepted.commit(),true);owner.finishRead(cap);cap=null;assert.ok(readOwnedWorkspacePublication(next,scope));
 }finally{if(cap)owner.finishRead(cap);globalThis.fetch=originalFetch;owner.retire();governor.dispose();assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});}
});

test('local stale publication preflight is not a fetch failure; actual fetch rejection remains one',async()=>{
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},workRef={current:{id:'A'}},loadRef={current:0};
 const owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground'}),originalFetch=globalThis.fetch;let current=true,cap,calls=0;
 globalThis.fetch=async()=>{calls++;throw new TypeError('Failed to fetch');};
 try{
  cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>current});current=false;
  await assert.rejects(api('/workspaces/A',undefined,{workspacePublication:cap}),error=>{assert.match(error.message,/Owned workspace publication is unavailable/);assert.equal(error.transportFailure,undefined);return true;});assert.equal(calls,0);owner.finishRead(cap);cap=null;
  current=true;cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>current});
  await assert.rejects(api('/workspaces/A',undefined,{workspacePublication:cap}),error=>{assert.equal(error.message,'Failed to fetch');assert.equal(error.transportFailure,true);return true;});assert.equal(calls,1);owner.finishRead(cap);cap=null;
  const cyclic={};cyclic.self=cyclic;await assert.rejects(api('/local-serialization',cyclic),error=>{assert.equal(error.name,'TypeError');assert.equal(error.transportFailure,undefined);return true;});assert.equal(calls,1,'local serialization must not reach fetch');
 }finally{if(cap)owner.finishRead(cap);globalThis.fetch=originalFetch;owner.retire();governor.dispose();assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});}
});
