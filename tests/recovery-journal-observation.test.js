import test from 'node:test';
import assert from 'node:assert/strict';
import {subscribeRecoveryJournal,recoveryJournalSnapshot,recoveryArchiveSnapshot} from '../src/recovery-journal-observation.js';
import * as journal from '../src/recovery-journal.js';
import {journalKey} from '../shared/recovery-journal.js';
const identity={userId:'observation-actor',workspaceId:'observation-workspace'},request={...identity,id:'original',revision:0,type:'annotation',payload:{start:1,end:3,label:'Original'}};
async function fixture(run){const prior=globalThis.localStorage,values=new Map(),reads=[];globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index]??null,getItem:key=>{reads.push(key);return values.get(key)??null;},setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};try{await run({values,reads});}finally{if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}}
test('actual same-count journal updates notify current source without reentrant delivery',()=>fixture(async()=>{
 const calls=[],stop=subscribeRecoveryJournal(identity,()=>calls.push(journal.list(identity)));try{
  const before=recoveryJournalSnapshot();journal.enqueue(request);assert.notEqual(recoveryJournalSnapshot(),before);assert.equal(calls.length,0);await Promise.resolve();assert.equal(calls.length,1);
  journal.update(request,{status:'rejected',error:'Exact original rejection'});assert.equal(calls.length,1);await Promise.resolve();assert.equal(calls.length,2);assert.equal(calls[1].length,1);assert.equal(calls[1][0].error,'Exact original rejection');
  journal.archive(request);await Promise.resolve();assert.equal(calls.length,3);assert.deepEqual(calls[2],[]);
 }finally{stop();}
}));
test('another actor change cannot notify the captured current workspace subscriber',()=>fixture(async()=>{
 let calls=0;const stop=subscribeRecoveryJournal(identity,()=>calls++);try{journal.enqueue({...request,userId:'another-actor'});await Promise.resolve();assert.equal(calls,0);}finally{stop();}
}));
test('retired subscriber cannot receive a queued original notification',()=>fixture(async()=>{
 let calls=0;const stop=subscribeRecoveryJournal(identity,()=>calls++);journal.enqueue(request);stop();await Promise.resolve();assert.equal(calls,0);
}));
test('scoped original journal read excludes another actor bytes before parsing them',()=>fixture(async({values,reads})=>{
 const foreign='biolens.recovery.v1:'+journalKey({...request,userId:'another-actor'});values.set(foreign,'{unreadable foreign original');assert.deepEqual(journal.list(identity),[]);assert.equal(reads.includes(foreign),false);assert.equal(values.get(foreign),'{unreadable foreign original');
}));
test('ordinary journal updates do not invalidate archived payload inspection',()=>fixture(async()=>{
 const before=recoveryArchiveSnapshot();journal.enqueue(request);journal.update(request,{status:'rejected',error:'Original rejection'});assert.equal(recoveryArchiveSnapshot(),before);journal.archive(request);assert.notEqual(recoveryArchiveSnapshot(),before);
}));
