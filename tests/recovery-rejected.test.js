import test from 'node:test';import assert from 'node:assert/strict';
import {createRecoveryEntry,updateRecovery,readRecoveryEntry,originalRecoveryRequest} from '../shared/recovery-journal.js';
import * as journal from '../src/recovery-journal.js';
import {setSyncPaused} from '../src/sync-pause.js';
const identity={workspaceId:'rejected-work',userId:'rejected-actor'};
const request=id=>({...identity,id,revision:7,type:'freeformAnnotation',payload:{label:'Retained note',points:[{x:1,y:2,z:3}]}});
test('rejected v1 roundtrip preserves exact original request and blocks ID reuse',()=>{
 const entry=updateRecovery(createRecoveryEntry(request('rejected-one'),1),{status:'rejected',error:'Permission denied'},2);
 const restored=readRecoveryEntry(JSON.stringify(entry));assert.deepEqual(restored,entry);assert.deepEqual(restored.request,request('rejected-one'));
 assert.throws(()=>originalRecoveryRequest([restored],request('rejected-one')),/rejected.*Review/);
});
test('permanent rejection persists across reload/drains; deliberate archive preserves payload and unblocks later entry',async()=>{
 const previous=globalThis.localStorage,values=new Map();globalThis.localStorage={get length(){return values.size;},key:i=>[...values.keys()][i],getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
 try{
  setSyncPaused(identity,false);journal.enqueue(request('rejected-first'));journal.enqueue(request('later'));
  const sent=[];const options={...identity,send:async value=>{sent.push(value);throw Object.assign(new Error('Forbidden'),{status:403});}};
  let result=await journal.replay(options);assert.equal(result.retryable,false);assert.equal(result.entry.status,'rejected');assert.deepEqual(result.entry.request,request('rejected-first'));
  result=await journal.replay(options);assert.equal(sent.length,1);assert.equal(result.entry.status,'rejected');
  const reloaded=journal.list(identity);assert.equal(reloaded[0].status,'rejected');assert.deepEqual(reloaded[0].request.payload,request('rejected-first').payload);
  const write=globalThis.localStorage.setItem;
  globalThis.localStorage.setItem=(key,value)=>{if(key.startsWith('biolens.recovery-archive.v1:'))throw new Error('Archive quota exceeded');write(key,value);};
  assert.throws(()=>journal.archive(request('rejected-first')),/quota/);
  assert.deepEqual(journal.list(identity)[0],reloaded[0],'failed archive must leave the exact rejected proposal intact');
  globalThis.localStorage.setItem=write;
  journal.archive(request('rejected-first'));const archived=[...values.entries()].find(([key])=>key.startsWith('biolens.recovery-archive.v1:'));
  assert.deepEqual(JSON.parse(archived[1]).request,request('rejected-first'));
  result=await journal.replay({...identity,send:async value=>{sent.push(value);return {saved:true};}});assert.equal(result.status,'saved');assert.deepEqual(sent.map(value=>value.id),['rejected-first','later']);
  for(const status of [408,429]){journal.enqueue(request('transient-'+status));result=await journal.replay({...identity,send:async()=>{throw Object.assign(new Error('Retry'),{status});}});assert.equal(result.retryable,true);assert.equal(result.entry.status,'queued');journal.remove(result.entry.request);}
 }finally{if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});
