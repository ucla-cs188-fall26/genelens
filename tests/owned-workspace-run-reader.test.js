import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../src/api.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {createWorkspacePublicationOwner,workspacePublicationScope,readOwnedWorkspaceRun} from '../src/owned-workspace-publication.js';
const zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0};
async function fixture(){
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),workRef={current:{id:'A'}},loadRef={current:0},authRef={current:{phase:'verified',userId:'u'}},statusRef={current:{userId:'u'}},sessionToken={};
 const owner=createWorkspacePublicationOwner({actorId:'u',sessionToken,authRef,statusRef,workRef,loadRef,governor,policy:policy.evidence,priority:'foreground',schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),raw={id:'A',owner:'u',members:['u'],revision:0,events:[],state:{sequence:'ACGT',tracks:[],analyses:[{id:'saved',manifest:{id:'run',source:null},result:{raw:['original']}}],researchRuns:[{id:'research',manifest:{id:'research-run',source:null},result:{rows:[1,2]}}]}};
 const previous=globalThis.fetch;globalThis.fetch=async()=>{const text=JSON.stringify(raw);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};
 let cap;
 try{cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});const work=await api('/workspaces/A',undefined,{workspacePublication:cap}),accept=owner.prepareAccept(work);workRef.current=work;assert.equal(accept.commit(),true);return{owner,scope,work,governor,authRef,statusRef,workRef,loadRef,cleanup(){owner.retire();governor.dispose();}};}finally{if(cap)owner.finishRead(cap);globalThis.fetch=previous;}
}
for(const field of ['analyses','researchRuns'])test('native '+field+' exact member borrows original backing until captured release',async()=>{
 const f=await fixture();let pin;
 try{const row=f.work.state[field][0],before={...f.governor.diagnostics().used},descriptor=readOwnedWorkspaceRun(row,f.work,f.scope);assert.equal(descriptor.field,field);pin=await descriptor.acquire();assert.equal(pin.row,row);assert.equal(pin.manifest,row.manifest);assert.equal(pin.result,row.result);assert.equal(pin.manifest.source,null);assert.ok(f.governor.diagnostics().used.retainedBytes>before.retainedBytes);assert.equal(pin.isCurrent(),true);f.owner.forgetCurrent();assert.equal(pin.isCurrent(),false);assert.equal(pin.retirementSignal.aborted,true);assert.ok(f.governor.diagnostics().used.retainedBytes>=before.retainedBytes,'captured physical backing remains funded');pin.release();pin.release();pin=null;assert.deepEqual(f.governor.diagnostics().used,zero);}
 finally{pin?.release();f.cleanup();}
});
test('native run proof refuses clones, equal IDs, altered occurrences and foreign scope',async()=>{
 const f=await fixture();try{const row=f.work.state.analyses[0];for(const candidate of [structuredClone(row),{...row},{...row,manifest:structuredClone(row.manifest)},{id:row.id,manifest:row.manifest,result:row.result}])assert.equal(readOwnedWorkspaceRun(candidate,f.work,f.scope),null);assert.equal(readOwnedWorkspaceRun(row,{...f.work},f.scope),null);for(const scope of [{...f.scope,actorId:'other'},{...f.scope,sessionToken:{}},{...f.scope,ledger:{}}])assert.equal(readOwnedWorkspaceRun(row,f.work,scope),null);assert.equal(readOwnedWorkspaceRun(row,structuredClone(f.work),f.scope),null);}finally{f.cleanup();}
});
for(const change of ['actor','workspace','generation','retire'])test('captured run descriptor rejects '+change+' and ABA cannot revive',async()=>{
 const f=await fixture();try{const row=f.work.state.analyses[0],descriptor=readOwnedWorkspaceRun(row,f.work,f.scope);if(change==='actor')f.statusRef.current={userId:'other'};if(change==='workspace')f.workRef.current={...f.work};if(change==='generation')f.loadRef.current++;if(change==='retire')f.owner.forgetCurrent();assert.equal(readOwnedWorkspaceRun(row,f.work,f.scope),null);f.statusRef.current={userId:'u'};f.workRef.current=f.work;f.loadRef.current=0;assert.equal(readOwnedWorkspaceRun(row,f.work,f.scope),null);await assert.rejects(descriptor.acquire(),{name:'AbortError'});}finally{f.cleanup();}
});
