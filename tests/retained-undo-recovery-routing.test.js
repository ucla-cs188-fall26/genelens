import test from 'node:test';
import assert from 'node:assert/strict';
import * as journal from '../src/recovery-journal.js';

const identity={workspaceId:'reserved-undo-work',userId:'actor-A'};
const edit=(id='target-B',transactionId='typing-B')=>({...identity,id,revision:1,type:'edit',payload:{start:0,end:1,sequence:'T',transactionId,strand:'+'}});
const undo=(id='intent-B',target='target-B',transactionId='typing-B')=>({...identity,id,revision:1,type:'undo',payload:{schema:'biolens-undo-intent/1',mode:'undo',targetOperationIds:[target],transactionId,baselineRevision:1,source:{genome:'custom',chrom:'source-A',start:0,source:'SIMULATED',sourceVersion:null},display:{strand:'+',selection:{start:0,end:1}}}});
async function fixture(run){
 const previous=globalThis.localStorage,values=new Map();
 globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index]??null,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
 const calls=[],acknowledged=new Set();let current=true;
 const send=async request=>{assert.notEqual(request.type,'undo','generic events sender must NEVER receive undo');assert.notEqual(request.type,'redo');calls.push(request.id);acknowledged.add(request.id);return {event:{...request,userId:identity.userId}};};
 const dispatchers={undo:{admit:request=>request.payload.targetOperationIds.every(id=>acknowledged.has(id))?{status:'ready'}:{status:'waiting',reason:'Original target acknowledgment is still missing.'},dispatch:async request=>{calls.push(request.id);return {event:{id:request.id,userId:identity.userId,undoOf:request.payload.targetOperationIds.at(-1)}};}}};
 try{await run({calls,acknowledged,send,dispatchers,retire(){current=false;},options:()=>({...identity,send,shouldContinue:()=>current})});}
 finally{if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
}

test('unconfigured undo dispatcher fails closed while replaying only its captured target dependency',()=>fixture(async f=>{
 journal.enqueue(undo());journal.enqueue(edit('unrelated','other-group'));journal.enqueue(edit());
 const result=await journal.replay(f.options());
 assert.equal(result.status,'waiting-intent');assert.deepEqual(f.calls,['target-B']);
 assert.deepEqual(journal.list(identity).map(entry=>entry.request.id),['intent-B','unrelated']);
 assert.match(result.reason,/dispatcher/i);assert.notEqual(result.status,'saved');
}));

test('target persisted after intent may pass reservation, unrelated later edit waits until exact undo',()=>fixture(async f=>{
 journal.enqueue(undo());journal.enqueue(edit('unrelated','other-group'));journal.enqueue(edit());
 const result=await journal.replay({...f.options(),dispatchers:f.dispatchers});
 assert.equal(result.status,'saved');assert.deepEqual(f.calls,['target-B','intent-B','unrelated']);assert.equal(journal.list(identity).length,0);
}));

test('unresolved or mismatched target stays retained without executing later independent input',()=>fixture(async f=>{
 journal.enqueue(undo());journal.enqueue(edit('unrelated','other-group'));journal.enqueue(edit('target-B','wrong-group'));
 const result=await journal.replay({...f.options(),dispatchers:f.dispatchers});
 assert.equal(result.status,'waiting-intent');assert.deepEqual(f.calls,[]);assert.equal(journal.list(identity).length,3);
}));

test('distinct undo intents preserve chronological reservation order while old actor cannot issue',()=>fixture(async f=>{
 journal.enqueue(undo());journal.enqueue(undo('intent-C','target-C','typing-C'));journal.enqueue(edit('target-C','typing-C'));
 let result=await journal.replay({...f.options(),dispatchers:f.dispatchers});
 assert.equal(result.status,'waiting-intent');assert.deepEqual(f.calls,[],'later target cannot jump earlier missing target');
 journal.enqueue(edit());
 result=await journal.replay({...f.options(),dispatchers:f.dispatchers,send:async request=>{const response=await f.send(request);f.retire();return response;}});
 assert.equal(result.status,'paused');assert.deepEqual(f.calls,['target-B']);assert.ok(journal.list(identity).some(entry=>entry.request.id==='intent-B'));
}));

test('dependency rejection retains reservation and never reports all work saved',()=>fixture(async f=>{
 journal.enqueue(undo());journal.enqueue(edit());
 const result=await journal.replay({...f.options(),dispatchers:f.dispatchers,send:async()=>{throw Object.assign(Error('original target conflict'),{status:409});}});
 assert.equal(result.status,'conflict');assert.equal(journal.list(identity).length,2);assert.deepEqual(f.calls,[]);
}));

test('direct dispatch is denied for intents and independent input while exact targets remain eligible',()=>fixture(async()=>{
 journal.enqueue(undo());journal.enqueue(edit('later','other-group'));
 assert.equal(journal.admitDirectRequest(undo()).status,'waiting-intent');
 assert.equal(journal.admitDirectRequest(edit('later','other-group')).status,'waiting-intent');
 assert.equal(journal.admitDirectRequest(edit()).status,'ready');
 assert.equal(journal.admitDirectRequest(edit('target-B','wrong-group')).status,'waiting-intent');
 assert.equal(journal.list(identity).length,2,'admission never discards retained input');
}));

test('conflicted or rejected intent blocks dependencies before admission',()=>fixture(async f=>{
 for(const status of ['conflict','rejected']){
  const request=undo(`intent-${status}`);journal.enqueue(request);journal.enqueue(edit());journal.update(request,{status});
  const result=await journal.replay({...f.options(),dispatchers:f.dispatchers});
  assert.equal(result.status,status==='conflict'?'conflict':'pending');assert.deepEqual(f.calls,[]);
  journal.remove(request);journal.remove(edit());
 }
}));

test('earlier retained input keeps its original position ahead of the intent',()=>fixture(async f=>{
 const prior=edit('prior','prior-group');journal.enqueue(prior);journal.enqueue(undo());journal.enqueue(edit());
 assert.equal(journal.admitDirectRequest(prior).status,'ready');
 const result=await journal.replay({...f.options(),dispatchers:f.dispatchers});
 assert.equal(result.status,'saved');assert.deepEqual(f.calls,['prior','target-B','intent-B']);
}));
