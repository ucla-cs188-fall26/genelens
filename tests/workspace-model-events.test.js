import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceModelEventRecorder} from '../server/workspace-model-events.js';
function fixture(overrides={}){
 const calls=[],work={id:'w',state:{before:true},events:[],revision:4},user={id:'u',name:'User',color:'#123456'};
 const deps={randomUUID:()=>{calls.push('id');return 'event';},now:()=>{calls.push('time');return 123;},reconcileComputationJob:(w,payload)=>calls.push(['reconcile',w,payload]),applyAction:(state,event)=>{calls.push(['apply',state,event]);return {after:true};},save:async scope=>calls.push(['save',scope]),broadcast:(...args)=>calls.push(['broadcast',...args]),...overrides};
 return {work,user,calls,deps,record:createWorkspaceModelEventRecorder(deps)};
}
test('training recorder preserves reconcile/event/mutation/save/broadcast ordering and canonical metadata',async()=>{
 const f=fixture(),payload={id:'model',status:'completed'};await f.record(f.work,f.user,'training',payload);
 assert.deepEqual(f.calls.map(value=>Array.isArray(value)?value[0]:value),['reconcile','id','time','apply','save','broadcast']);
 assert.equal(f.work.revision,5);assert.equal(f.work.updatedAt,123);assert.deepEqual(f.work.state,{after:true});
 assert.deepEqual(f.work.events[0],{id:'event',type:'training',payload,userId:'u',userName:'User',color:'#123456',time:123,revision:5});
 assert.deepEqual(f.calls.find(value=>value[0]==='save'),['save',{workspaceIds:['w']}]);
});
test('nontraining events do not reconcile training and broadcast is detached from later live changes',async()=>{
 let release;const f=fixture({save:()=>new Promise(resolve=>release=resolve)}),payload={result:{source:'original'}},pending=f.record(f.work,f.user,'generation',payload);
 assert.equal(f.calls.some(value=>value[0]==='broadcast'),false);assert.equal(f.calls.some(value=>value[0]==='reconcile'),false);
 payload.result.source='later';f.work.events[0].userName='changed';f.work.revision=99;release();await pending;
 const packet=f.calls.find(value=>value[0]==='broadcast')[2];assert.equal(packet.revision,5);assert.equal(packet.event.payload.result.source,'original');assert.equal(packet.event.userName,'User');assert.notEqual(packet.event,f.work.events[0]);
});
test('reconciliation or reducer failure preserves original rejection and never persists or broadcasts',async()=>{
 for(const phase of ['reconcileComputationJob','applyAction']){
  const error=Error(phase),f=fixture({[phase]:()=>{throw error;}});await assert.rejects(f.record(f.work,f.user,'training',{}),value=>value===error);
  assert.equal(f.work.revision,4);assert.equal(f.work.events.length,0);assert.equal(f.calls.some(value=>['save','broadcast'].includes(value[0])),false);
 }
});
test('save failure retains original in-memory event and rejects without broadcast or automatic resubmission',async()=>{
 let saves=0;const error=Error('disk failure'),f=fixture({save:async()=>{saves++;throw error;}});
 await assert.rejects(f.record(f.work,f.user,'analysis',{}),value=>value===error);assert.equal(saves,1);assert.equal(f.work.revision,5);assert.equal(f.work.events.length,1);assert.equal(f.calls.some(value=>value[0]==='broadcast'),false);
});
test('broadcast failure occurs after save and is propagated without a second persistence attempt',async()=>{
 let saves=0;const error=Error('socket failure'),f=fixture({save:async()=>{saves++;},broadcast:()=>{throw error;}});
 await assert.rejects(f.record(f.work,f.user,'analysis',{}),value=>value===error);assert.equal(saves,1);assert.equal(f.work.events.length,1);
});
