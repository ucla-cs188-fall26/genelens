import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {presentWorkspaceActivity} from '../shared/workspace-activity-presentation.js';
import {initialState,applyAction} from '../shared/model.js';
import {sequenceRevision} from '../shared/coordinate-model.js';

const snapshot={status:'current',models:[{id:'SIMULATED-original-model',baseModel:'SIMULATED model',status:'training'}],jobs:[],similarity:[],computations:[]};
const button=(f,name)=>f.find(node=>node.type==='button'&&text(node).replace(/\s+/g,' ').trim()===name);
const services=()=>({useWorkspaceJobs:()=>snapshot,workspaceJobs:{refresh(){},stop(){},resumeWorkspace(){}}});
test('declared producer sequence revision IDs remain opaque strings, not unavailable or coerced ordinals',()=>{
 const loaded=applyAction(initialState(),{id:'SIMULATED-load',type:'load',payload:{genome:'custom',chrom:'SIMULATED',start:0,source:'SIMULATED',sequence:'ACGT'}}),edited=applyAction(loaded,{id:'SIMULATED-edit-revision',type:'edit',payload:{start:1,end:2,sequence:'T'}});
 // Same declared sourceContext shape as OptimizationPanel's actual policy input;
 // this does not assert that the monitor's summary endpoint includes context.
 const context={genome:edited.genome,chrom:edited.chrom,start:edited.start,sequenceRevision:sequenceRevision(edited).id},view=presentWorkspaceActivity({...snapshot,models:[{...snapshot.models[0],sourceContext:context}]});
 assert.equal(context.sequenceRevision,'SIMULATED-edit-revision');assert.equal(view.rows[0].inputRevision,context.sequenceRevision);
 assert.equal(presentWorkspaceActivity({...snapshot,models:[{id:'numeric',sequenceRevision:0}]}).rows[0].inputRevision,0);
 assert.equal(presentWorkspaceActivity({...snapshot,models:[{id:'missing',sequenceRevision:{id:'not-declared-string'}}]}).rows[0].inputRevision,null);
});
test('actual held monitor refresh exposes pending state and prevents silent repeat actions',async()=>{
 let release,task;const gate=new Promise(resolve=>release=resolve),calls=[],service=services();service.workspaceJobs.refresh=id=>{calls.push(id);return gate;};
 await mountedProviderUI('ActivityPanel.jsx',{workspaceId:'SIMULATED-work',actorId:'a'},service,async f=>{
  try{await f.act(async()=>{task=button(f,'Refresh activity').props.onClick();});assert.deepEqual(calls,['SIMULATED-work']);
   assert.equal(button(f,'Refresh activity').props.disabled,true,'held read must expose actual disabled/pending feedback');assert.match(text(f.state.tree),/Refreshing activity/);
   await f.act(async()=>button(f,'Refresh activity').props.onClick());assert.deepEqual(calls,['SIMULATED-work']);
  }finally{await f.act(async()=>{release();await task;});}
  assert.equal(button(f,'Refresh activity').props.disabled,false);assert.match(text(f.state.tree),/recorded job status remains authoritative/);
 });
});
test('retired original cancellation handler checks owner before even consulting its old capability predicate',async()=>{
 let checks=0;const calls=[];
 await mountedProviderUI('ActivityPanel.jsx',{workspaceId:'SIMULATED-work',actorId:'a',canCancel:()=>{checks++;return true;},onRequestCancellation:ref=>calls.push(ref)},services(),async f=>{
  const retained=button(f,'Request cancellation of SIMULATED model').props.onClick;await f.render({workspaceId:'other'});await f.render({workspaceId:'SIMULATED-work'});checks=0;
  await f.act(async()=>retained());assert.deepEqual(calls,[]);assert.equal(checks,0,'retired callbacks must not call stale external predicates');
 });
});
test('current throwing cancellation capability becomes local failure feedback, not an uncaught callback error',async()=>{
 let unavailable=false;const calls=[];
 await mountedProviderUI('ActivityPanel.jsx',{workspaceId:'SIMULATED-work',actorId:'a',canCancel:()=>{if(unavailable)throw Error('SIMULATED current capability unavailable');return true;},onRequestCancellation:ref=>calls.push(ref)},services(),async f=>{
  const current=button(f,'Request cancellation of SIMULATED model').props.onClick;unavailable=true;
  await assert.doesNotReject(async()=>{await f.act(async()=>current());});assert.deepEqual(calls,[]);assert.match(text(f.state.tree),/SIMULATED current capability unavailable/);
 });
});
