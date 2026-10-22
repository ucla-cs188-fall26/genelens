import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {createRetainedUndoController} from '../src/retained-undo-controller.js';
import * as journal from '../src/recovery-journal.js';

async function fixture(run){
 const previous=globalThis.localStorage,values=new Map();
 globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index],getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 const initial=initialState(),load={id:'load',userId:'actor',revision:1,type:'load',payload:{genome:'custom',chrom:'target',start:0,sequence:'AACCGG',source:'SIMULATED'}},base=applyAction(initial,load);
 const edit={id:'edit',userId:'actor',revision:2,type:'edit',payload:{start:2,end:3,sequence:'T',transactionId:'group'}};
 edit.inverse=inverseAction(base,edit);
 let current={workspaceId:'work',userId:'actor',owner:{},initial,events:[load],revision:1,state:base,isLive:true,canEdit:true};
 let selectionToken={},release,controller,targetState,markDispatched;const restored=[],accepted=[];
 const dispatched=new Promise(resolve=>{markDispatched=resolve;});
 const pending=new Promise(resolve=>{release=resolve;});
 const create=()=>createRetainedUndoController({readCanonical:()=>current,journal,makeId:()=> 'inverse',
  captureSelectionIntent:()=>selectionToken,isSelectionIntentCurrent:token=>token===selectionToken,
  restoreTarget:value=>restored.push(value),onTargetState:value=>{targetState=value;},
  sendUndo:async body=>{markDispatched();await pending;const event={...edit.inverse,id:body.id,userId:'actor',revision:3,undoOf:'edit',retainedUndo:{schema:'biolens-undo-intent/1',request:{revision:body.revision,redo:body.redo,payload:body.payload}}};return {event,workspace:{id:'work',initial,events:[load,edit,event],revision:3,state:applyAction(applyAction(base,edit),event)}};},
  accept:result=>{accepted.push(result);current={...current,...result.workspace,workspaceId:'work'};}});
 controller=create();
 const provide=(strand='+')=>controller.registerUndoTargetProvider(()=>({targetOperationIds:['edit'],transactionId:'group',baselineRevision:1,display:{strand,selection:{start:4,end:5}},journal:{baseSequence:base.sequence,baseRevision:1,source:{genome:base.genome,chrom:base.chrom,start:base.start},operations:[{id:'edit',payload:edit.payload,expectedSequence:base.sequence,nextSequence:applyAction(base,edit).sequence}]}}),{});
 const ackOriginal=()=>{current={...current,events:[load,edit],revision:2,state:applyAction(base,edit)};};
 try{await run({provide,ackOriginal,release,dispatched,restored,accepted,get controller(){return controller;},get targetState(){return targetState;},changeSelection(){selectionToken={};},replaceOwner(){current={...current,owner:{}};},changeCanonical(kind){if(kind==='missing'){current={...current,events:[null,...current.events.slice(1)]};return;}const event={id:'later',userId:'actor',revision:current.revision+1,type:kind==='load'?'load':'edit',payload:kind==='load'?{genome:'custom',chrom:'replacement',start:0,sequence:'AACCGG',source:'SIMULATED'}:{start:4,end:5,sequence:''}};current={...current,events:[...current.events,event],revision:event.revision,state:applyAction(current.state,event)};},retire(){current=null;},reload(){controller.dispose();controller=create();},get current(){return current;}});}
 finally{release();controller.dispose();if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
}

for(const strand of ['+','-'])test(`${strand}: a newer selection wins; an actual guarded restore action remains available`,async()=>fixture(async f=>{
 f.provide(strand);f.controller.request();f.ackOriginal();const finishing=f.controller.reconcile();
 f.changeSelection();f.release();await finishing;
 assert.equal(f.accepted.length,1,'inverse ACK remains accepted');assert.equal(f.restored.length,0,'late ACK cannot yank current selection');
 assert.equal(f.targetState?.status,'available');assert.equal(typeof f.targetState.restore,'function','recovery must be actionable, not text-only');
 assert.equal(f.targetState.restore(),true);assert.deepEqual(f.restored,[{range:{start:4,end:5},strand}]);
}));

test('reloaded intent has no live token and requires explicit restoration',async()=>fixture(async f=>{
 f.provide();f.controller.request();f.reload();f.ackOriginal();f.release();await f.controller.reconcile();
 assert.equal(f.accepted.length,1);assert.equal(f.restored.length,0);
 assert.equal(f.targetState?.status,'available');assert.equal(f.targetState.restore(),true);assert.equal(f.restored.length,1);
}));

test('literal restore action and dispatched completion cannot publish across retired owner or ABA',async()=>fixture(async f=>{
 f.provide();f.controller.request();f.changeSelection();f.ackOriginal();f.release();await f.controller.reconcile();
 const restore=f.targetState?.restore;assert.equal(typeof restore,'function');
 f.replaceOwner();assert.equal(restore(),false);assert.equal(f.restored.length,0);
 f.reload();assert.equal(restore(),false,'a newly mounted same workspace cannot revive a literal old action');
}));

test('already dispatched inverse remains acknowledged when its presentation owner retires',async()=>fixture(async f=>{
 f.provide();f.controller.request();f.ackOriginal();const finishing=f.controller.reconcile();await f.dispatched;f.retire();f.release();
 const result=await finishing;assert.equal(result.status,'saved','durable inverse must not be resent after owner retirement');
 assert.equal(f.restored.length,0);assert.equal(journal.list({workspaceId:'work',userId:'actor'}).length,0);
}));

for(const kind of ['delete','load','missing'])test(`available restore action becomes precisely unavailable after later canonical ${kind}`,async()=>fixture(async f=>{
 f.provide();f.controller.request();f.changeSelection();f.ackOriginal();f.release();await f.controller.reconcile();
 const restore=f.targetState.restore;assert.equal(typeof restore,'function');f.changeCanonical(kind);
 assert.equal(restore(),false);assert.equal(f.targetState.status,'unavailable');assert.equal(f.targetState.restore,undefined);assert.match(f.targetState.reason,/deleted|replaced|history|incomplete/i);assert.equal(f.restored.length,0);
}));

test('aggregate existing journal budget refuses duplicated target evidence without dropping retained input',()=>{
 const previous=globalThis.localStorage,values=new Map();
 globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index],getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 let controller;
 try{
  const initial=initialState(),load={id:'load',revision:1,userId:'actor',type:'load',payload:{genome:'custom',chrom:'large',start:0,sequence:'A'.repeat(100000),source:'SIMULATED'}},base=applyAction(initial,load);
  const identity={workspaceId:'large-work',userId:'actor'},payload={start:0,end:1,sequence:'C',transactionId:'group'};
  const current={...identity,owner:{},initial,events:[load],revision:1,state:base,isLive:true,canEdit:true};
  const existing=[];for(let index=0;index<10;index++)existing.push(journal.enqueue({...identity,id:`original-input-${index}`,revision:1,type:'edit',payload:{start:0,end:50000,sequence:'G'.repeat(50000)}}));
  const operations=[];let draft=base;
  for(let index=0;index<8;index++){const id=`target-${index}`,operationPayload={...payload,start:index,end:index+1},expectedSequence=draft.sequence;draft=applyAction(draft,{id,type:'edit',payload:operationPayload});operations.push({id,payload:operationPayload,expectedSequence,nextSequence:draft.sequence});}
  controller=createRetainedUndoController({readCanonical:()=>current,journal,makeId:()=> 'inverse',sendUndo:()=>{throw Error('No inverse may be issued.');}});
  controller.registerUndoTargetProvider(()=>({targetOperationIds:operations.map(operation=>operation.id),transactionId:'group',baselineRevision:1,display:{strand:'+',selection:{start:4,end:5}},journal:{baseRevision:1,baseSequence:base.sequence,source:base,operations}}),{});
  const result=controller.request();assert.equal(result.status,'recovery-required');assert.match(result.message,/budget|capacity|limit|full/i);
  assert.deepEqual(journal.list(identity).map(entry=>entry.request.id),existing.map(entry=>entry.request.id),'refusal must preserve all original retained input');
 }finally{controller?.dispose();if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});

for(const [redo,liveEditor]of [false,true].flatMap(redo=>[true,false].map(live=>[redo,live])))test(`acknowledged ${redo?'redo':'undo'} captures the actual committed current editor target, never synthetic zero${liveEditor?'':' (no live editor)'}`,async()=>{
 const previous=globalThis.localStorage,values=new Map();globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index],getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 let controller;
 try{
  const initial=initialState(),load={id:'load',userId:'actor',revision:1,type:'load',payload:{genome:'custom',chrom:'saved',start:0,sequence:'AACCGG',source:'SIMULATED'}};
  let state=applyAction(initial,load);const edit={id:'edit',userId:'actor',revision:2,type:'edit',payload:{start:0,end:1,sequence:'T'}};edit.inverse=inverseAction(state,edit);state=applyAction(state,edit);const events=[load,edit];
  if(redo){const undo={...edit.inverse,id:'previous-undo',userId:'actor',revision:3,undoOf:'edit'};undo.inverse=inverseAction(state,undo);state=applyAction(state,undo);events.push(undo);}
  let current={workspaceId:'saved',userId:'actor',owner:{},initial,events,revision:events.length,state,isLive:true,canEdit:true,...(liveEditor?{editorTarget:{selection:{start:4,end:5},strand:'-'}}:{})};
  const restored=[];let recovery;
  controller=createRetainedUndoController({readCanonical:()=>current,journal,makeId:()=> 'new-inverse',captureSelectionIntent:()=> 'token',isSelectionIntentCurrent:token=>token==='token',restoreTarget:target=>restored.push(target),onTargetState:value=>{recovery=value;},sendUndo:async body=>{
   const original=events.at(-1),event={...original.inverse,id:body.id,userId:'actor',revision:events.length+1,...(redo?{redoOf:original.id}:{undoOf:original.id}),retainedUndo:{schema:'biolens-undo-intent/1',request:{revision:body.revision,redo:body.redo,payload:body.payload}}};
   return {event,workspace:{id:'saved',initial,events:[...events,event],revision:event.revision,state:applyAction(state,event)}};
  },accept:result=>{current={...current,...result.workspace,workspaceId:'saved'};}});
  assert.equal(controller.request(redo).status,'waiting-for-target');assert.equal((await controller.reconcile()).status,'saved');
  if(liveEditor){assert.deepEqual(restored,[{range:{start:4,end:5},strand:'-'}]);assert.equal(recovery,null);}
  else{assert.deepEqual(restored,[]);assert.equal(recovery.status,'unavailable');assert.match(recovery.reason,/evidence.*not retained/);assert.equal(recovery.restore,undefined);}
 }finally{controller?.dispose();if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});
