import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import * as journal from '../src/recovery-journal.js';
import {createRetainedUndoController} from '../src/retained-undo-controller.js';

test('controller retains/coalesces exact pending target, waits, restores and never issues after actor retirement',async()=>{
 const previous=globalThis.localStorage,values=new Map();
 globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index],getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 const owner={},identity={workspaceId:'work',userId:'actor'},initial=initialState();
 const load={id:'load',revision:1,userId:'actor',type:'load',payload:{sequence:'AACG',genome:'custom',chrom:'source',start:0,source:'SIMULATED'}};
 const state=applyAction(initial,load),edit={id:'edit',revision:2,userId:'actor',type:'edit',payload:{start:0,end:1,sequence:'T',transactionId:'typing'},inverse:inverseAction(state,{type:'edit',payload:{start:0,end:1,sequence:'T'}})};
 let current={...identity,owner,initial,events:[load],revision:1,state,isLive:true,canEdit:true},display={strand:'-',selection:{start:0,end:1}};const calls=[],statuses=[];
 const create=()=>createRetainedUndoController({readCanonical:()=>current,journal,makeId:()=> 'undo-intent',sendUndo:async request=>{calls.push(request);return {event:{id:request.id,userId:'actor',undoOf:'edit',retainedUndo:{schema:'biolens-undo-intent/1',request:{revision:request.revision,redo:request.redo,payload:request.payload}}}};},sendOperation:async()=>{throw Error('No original request was supplied.');},onState:value=>statuses.push(value)});
 try{
  let controller=create();const cleanup=controller.registerUndoTargetProvider(()=>({targetOperationIds:['edit'],transactionId:'typing',baselineRevision:1,display}),{});
  assert.equal(controller.request().status,'waiting-for-target');display={strand:'+',selection:{start:1,end:2}};assert.equal(controller.request().count,2);assert.equal(journal.list(identity).length,1);assert.deepEqual(journal.list(identity)[0].request.payload.display,{strand:'-',selection:{start:0,end:1}},'first immutable intent display is retained despite caret/orientation changes');assert.equal(calls.length,0);
  assert.equal((await controller.reconcile()).status,'waiting-intent');assert.equal(calls.length,0);
  cleanup();controller.dispose();controller=create();
  assert.equal((await controller.reconcile()).status,'waiting-intent','restored original intent stays waiting without its target');
  current={...current,events:[load,edit],revision:2,state:applyAction(state,edit)};
  assert.equal((await controller.reconcile()).status,'saved');assert.equal(calls.length,1);assert.equal(calls[0].id,'undo-intent');assert.deepEqual(calls[0].payload.targetOperationIds,['edit']);assert.equal(calls[0].payload.display.strand,'-');
  assert.equal(controller.request().count,1,'acknowledged intent press metadata must not accumulate into a new retained request');
  const retired=controller.request;current=null;assert.equal(retired().status,'unavailable');assert.equal(calls.length,1);controller.dispose();
 }finally{if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});

test('press metadata exists only for currently retained intents',async()=>{
 let entries=[];const initial=initialState(),owner={};
 const current={workspaceId:'work',userId:'actor',owner,initial,events:[],revision:0,state:initial,isLive:true,canEdit:true};
 const journal={list:()=>entries,enqueue:request=>{const entry={request};entries.push(entry);return entry;},replay:async()=>{entries=[];return {status:'saved'};}};
 const controller=createRetainedUndoController({readCanonical:()=>current,journal,makeId:()=> 'same-unit-id',sendUndo:async()=>{throw Error('Not part of metadata-unit scope.');}});
 controller.registerUndoTargetProvider(()=>({targetOperationIds:['pending'],transactionId:'typing',baselineRevision:0,display:{strand:'+',selection:{start:0,end:1}}}),{});
 assert.equal(controller.request().count,1);assert.equal(controller.request().count,2);await controller.reconcile();
 assert.equal(controller.request().count,1,'completed intent count must be released rather than growing for the controller lifetime');controller.dispose();
});
