import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
import {motifPreparation,readMotifPreparation,motifBatchPlan,motifBatchReferences,motifBatchAcknowledged,motifBatchJournalMatches,motifAnnotationSourceKey} from '../shared/motif-annotation-preparation.js';
import {createMotifAnnotationBatch} from '../src/motif-annotation-batch.js';
import {createOperationIssueTicket,createNeverIssuedFailure,markOperationJournalAttempt} from '../shared/never-issued-operation.js';
import {sketchPayloadDigest} from '../shared/sketch-preparation-draft.js';

const identity={workspaceId:'A',userId:'u'},payloads=[{kind:'highlight',start:1,end:3,label:'Motif A',color:'#d2a5fa'},{kind:'highlight',start:5,end:7,label:'Motif B',color:'#d2a5fa'}],run={id:'run-A',inputHash:'a'.repeat(64)};
let serial=0;const plan=()=>motifBatchPlan(run,'b'.repeat(64),payloads,{uuid:()=>`original-${++serial}`});
function fixture({submit,status}={}){let raw=null,current=true;const events=[],journalEntries=[],calls=[],messages=[];const api=createMotifAnnotationBatch({identity,read:()=>raw,update:fn=>{raw=fn(raw);},storageStatus:()=>status||{state:'saved'},isCurrent:()=>current,readEvidence:()=>({workspaceId:'A',events,journalEntries}),onStatus:message=>messages.push(message),submit:async(payload,options)=>{calls.push({payload,options});if(submit)return submit(payload,options,{events,journalEntries});const event={id:options.operationId,type:'annotation',userId:'u',payload};events.push(event);return event;}});return {api,calls,messages,events,journalEntries,get raw(){return raw;},set raw(value){raw=value;},retire(){current=false;}};}

test('strict bounded metadata retains multiple batches and distinct prepared versus issued references without payloads',()=>{
 const a=plan(),b={...plan(),runId:'run-B'},record=motifPreparation(identity,[a,b]);assert.equal(readMotifPreparation(record,identity).status,'known');assert.deepEqual(motifBatchReferences(record),[]);record.batches[0].items[0].phase='submitted';const refs=motifBatchReferences(record);assert.equal(refs.length,1);assert.equal(refs[0].runId,'run-A');assert.equal(refs[0].batchId,a.id);assert.equal(refs[0].operationId,a.items[0].operationId);assert.equal('payload' in refs[0],false);assert.equal(readMotifPreparation(record,{...identity,userId:'other'}).status,'unknown');assert.equal(readMotifPreparation({...record,schema:'future'},identity).status,'unknown');assert.equal(readMotifPreparation({...record,payload:payloads},identity).status,'unknown');assert.throws(()=>motifPreparation(identity,Array.from({length:101},()=>plan())),/Invalid or full/);
});
test('proof requires original actor ID annotation subtype and exact journal digest; prepared IDs are not issuance',()=>{
 const item=plan().items[0],event={id:item.operationId,userId:'u',type:'annotation',payload:payloads[0]};assert.equal(motifBatchAcknowledged(item,identity,event),true);for(const patch of [{userId:'other'},{type:'view'},{id:'other'},{payload:{kind:'locus-sketch'}}])assert.equal(motifBatchAcknowledged(item,identity,{...event,...patch}),false);const entry={status:'queued',request:{workspaceId:'A',userId:'u',id:item.operationId,type:'annotation',payload:payloads[0],revision:4}};assert.equal(motifBatchJournalMatches(item,identity,entry),true);assert.equal(motifBatchJournalMatches(item,identity,{...entry,request:{...entry.request,payload:payloads[1]}}),false);
});
test('same prepared plan reuses stable item IDs and repeated completion does not create duplicate annotations',async()=>{
 const f=fixture(),a=f.api.prepare(plan()),again=f.api.prepare(plan());assert.equal(again,a);assert.equal((await f.api.run(a.id,payloads)).status,'completed');assert.equal(f.calls.length,2);assert.equal((await f.api.run(a.id,payloads)).status,'completed');assert.equal(f.calls.length,2);assert.deepEqual(f.raw.batches[0].items.map(item=>item.phase),['acknowledged','acknowledged']);
});
test('held first ACK then retired workspace stops later issue and does not publish stale progress',async()=>{
 let resolve;const held=new Promise(done=>{resolve=done;}),f=fixture({submit:()=>held}),a=f.api.prepare(plan()),pending=f.api.run(a.id,payloads);await Promise.resolve();assert.equal(f.calls.length,1);f.retire();const count=f.messages.length;resolve({id:a.items[0].operationId,type:'annotation',userId:'u',payload:payloads[0]});assert.equal((await pending).status,'retired');assert.equal(f.calls.length,1);assert.equal(f.messages.length,count);assert.equal(f.raw.batches[0].items[0].phase,'acknowledged');assert.equal(f.raw.batches[0].items[1].phase,'prepared');
});
test('ambiguous action failure blocks fresh same-item retry while genuinely different batch metadata remains possible',async()=>{
 const f=fixture({submit:async()=>{throw Error('response lost');}}),a=f.api.prepare(plan());assert.equal((await f.api.run(a.id,payloads)).status,'unconfirmed');assert.equal((await f.api.run(a.id,payloads)).status,'unconfirmed');assert.equal(f.calls.length,1);const next=f.api.prepare({...plan(),runId:'run-new'});assert.notEqual(next.id,a.id);assert.equal(f.raw.batches.length,2);assert.equal(f.raw.batches[0].items[0].phase,'unconfirmed');assert.equal(f.raw.batches[1].items[0].phase,'prepared');
});
test('canonical exact ACK enables explicit continuation only; malformed duplicate proof never fabricates success',async()=>{
 const f=fixture({submit:async()=>{throw Error('lost');}}),a=f.api.prepare(plan());await f.api.run(a.id,payloads);const ack={id:a.items[0].operationId,userId:'u',type:'annotation',payload:payloads[0]};f.events.push(ack,ack);f.api.reconcile(a.id);assert.equal(f.raw.batches[0].items[0].phase,'unconfirmed');f.events.pop();f.api.reconcile(a.id);assert.equal(f.raw.batches[0].items[0].phase,'acknowledged');assert.equal(f.calls.length,1,'Reconcile never sends next prepared item');
});
test('actual field persistence failure blocks issue and keeps exact prepared IDs and previous unresolved references',async()=>{
 let fail=false;const data=new Map(),store=createWorkspaceFieldStore({storage:()=>({getItem:key=>data.get(key)??null,setItem:(key,value)=>{if(fail)throw Error('quota');data.set(key,value);}})}),entry=store.acquire('actor:A','optimization:motif-annotation','input',null);const calls=[];const api=createMotifAnnotationBatch({identity,read:()=>store.value(entry),update:fn=>store.set(entry,fn),storageStatus:()=>store.status('actor:A'),isCurrent:()=>true,readEvidence:()=>({workspaceId:'A',events:[],journalEntries:[]}),submit:async()=>calls.push('HTTP')});const a=api.prepare(plan());fail=true;assert.equal((await api.run(a.id,payloads)).status,'not-issued');assert.deepEqual(calls,[]);assert.equal(store.value(entry).batches[0].items[0].operationId,a.items[0].operationId);assert.equal(store.value(entry).batches[0].items[0].phase,'prepared');assert.equal(store.status('actor:A').state,'memory-only');
});
test('only private exact fresh never-issued proof restores prepared phase, never API booleans or post-journal failure',async()=>{
 for(const branded of [true,false]){const f=fixture({submit:async(_payload,options)=>{const id={...identity,operationId:options.operationId,type:'annotation'};if(!branded)markOperationJournalAttempt(options.issueTicket,id);const error=createNeverIssuedFailure('Not issued',{ticket:options.issueTicket,identity:id,readJournalEntries:()=>[]});error.sketchNotSubmitted=true;throw error;}}),a=f.api.prepare(plan());await f.api.run(a.id,payloads);assert.equal(f.raw.batches[0].items[0].phase,branded?'prepared':'unconfirmed');}
});
test('unknown raw schema remains exact until explicit current-owner discard, never journal mutation',()=>{
 const f=fixture();f.raw={schema:'future',original:'retain'};const raw=f.raw;assert.throws(()=>f.api.prepare(plan()),/Unrecognized/);assert.equal(f.raw,raw);assert.equal(f.api.discardUnknown({...raw,original:'other'}),false);assert.equal(f.raw,raw);assert.equal(f.api.discardUnknown(raw),true);assert.equal(f.raw,null);assert.deepEqual(f.journalEntries,[]);
});
test('canonical working source key changes with biological identity but not camera or annotations',()=>{
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'A',start:10,sequence:'ACGTACGT',tracks:[]}}),key=motifAnnotationSourceKey(state);assert.equal(motifAnnotationSourceKey({...state,view:{center:50},annotations:[{id:'note'}]}),key);assert.notEqual(motifAnnotationSourceKey(applyAction(state,{id:'edit',type:'edit',payload:{start:0,end:1,sequence:'T'}})),key);assert.equal(sketchPayloadDigest(payloads[0]),plan().items[0].payloadDigest);
});

test('completed metadata removal requires exact canonical ACK and frees capacity without touching unresolved originals',async()=>{
 const f=fixture(),a=f.api.prepare(plan());await f.api.run(a.id,payloads);const other=f.api.prepare({...plan(),runId:'other'});assert.equal(f.api.removeCompleted(other.id),false);const original=f.raw.batches[0];f.events.push(f.events[0]);assert.equal(f.api.removeCompleted(a.id),false);assert.equal(f.raw.batches[0],original);f.events.pop();assert.equal(f.api.removeCompleted(a.id),true);assert.deepEqual(f.raw.batches.map(batch=>batch.id),[other.id]);assert.equal(f.events.length,2);assert.deepEqual(f.journalEntries,[]);
});
test('explicit another acknowledged batch gets new IDs while ordinary repeated click retains the last plan',async()=>{
 const f=fixture(),a=f.api.prepare(plan());await f.api.run(a.id,payloads);const next=f.api.prepare(plan(),{newBatch:true});assert.notEqual(next.id,a.id);assert.notEqual(next.items[0].operationId,a.items[0].operationId);assert.equal(f.api.prepare(plan()).id,next.id);assert.equal(f.raw.batches.length,2);
});
test('reentrant canonical preparation replacement after claim persistence permits no issue or clobber of newer metadata',async()=>{
 let raw=null,replace=false;const newer=motifPreparation(identity,[{...plan(),runId:'newer'}]),calls=[];const api=createMotifAnnotationBatch({identity,read:()=>raw,update:fn=>{raw=fn(raw);if(replace&&raw?.batches.some(batch=>batch.items.some(item=>item.phase==='submitted'))){replace=false;raw=newer;}},storageStatus:()=>({state:'saved'}),isCurrent:()=>true,readEvidence:()=>({workspaceId:'A',events:[],journalEntries:[]}),submit:async()=>calls.push('HTTP')});const a=api.prepare(plan());replace=true;assert.equal((await api.run(a.id,payloads)).status,'retired');assert.equal(raw,newer);assert.deepEqual(calls,[]);
});
