import test from 'node:test';
import assert from 'node:assert/strict';
import {createPreparedAnnotationSubmitter} from '../src/prepared-annotation-submit.js';
import {createOperationIssueTicket,isNeverIssuedFailure,markOperationJournalAttempt} from '../shared/never-issued-operation.js';

function fixture(){
 const work={id:'A',owner:'u',roles:{u:'owner'},revision:1,events:[{id:'load',type:'load'}],state:{genome:'custom',chrom:'A',start:100,sequence:'ACGT',sequenceRevision:{id:'dna1'}}};
 const workRef={current:work},statusIdentity={current:{userId:'u'}},loadGeneration={current:0},navigationPreviewRef={current:null},calls=[],journal=[];let history=null;
 const submit=createPreparedAnnotationSubmitter({work,user:{id:'u'},historyIndex:null,workRef,statusIdentity,loadGeneration,navigationPreviewRef,readCommittedHistory:()=>history,readJournalEntries:()=>journal,action:(...args)=>{calls.push(args);return Promise.resolve('ack');}});
 const identity={operationId:'op',workspaceId:'A',userId:'u',type:'annotation'},ticket=createOperationIssueTicket(identity);
 return {work,workRef,statusIdentity,loadGeneration,navigationPreviewRef,calls,journal,identity,ticket,submit,history:value=>{history=value;},issue:()=>submit('annotation',{label:'original'},'op',ticket)};
}
test('prepared submit forwards original operation and ticket; benign view revisions remain compatible',async()=>{
 const f=fixture();f.workRef.current={...f.work,revision:2,events:[...f.work.events,{id:'view',type:'view'}]};
 assert.equal(await f.issue(),'ack');assert.deepEqual(f.calls[0],['annotation',{label:'original'},false,null,'op',f.ticket]);
});
test('same-turn workspace or actor takeover cannot dispatch a prepared operation',async()=>{
 for(const change of [f=>{f.workRef.current={...f.work,id:'B'};},f=>{f.statusIdentity.current={userId:'other'};}]){
  const f=fixture();change(f);await assert.rejects(f.issue(),error=>isNeverIssuedFailure(error,f.identity));assert.equal(f.calls.length,0);
 }
});
test('replay, viewer, navigation and DNA changes fail before dispatch',async()=>{
 for(const change of [f=>f.history(2),f=>{f.workRef.current={...f.work,owner:'other',roles:{u:'viewer'}};},f=>{f.navigationPreviewRef.current={};},f=>{f.loadGeneration.current++;},f=>{f.workRef.current={...f.work,state:{...f.work.state,sequence:'TTTT'}};}]){
  const f=fixture();change(f);await assert.rejects(f.issue());assert.equal(f.calls.length,0);
 }
});
test('source ABA and replaced event prefix reject even when DNA values match',async()=>{
 for(const events of [[{id:'load',type:'load'},{id:'edit',type:'edit'},{id:'restore',type:'restore'}],[{id:'different-load',type:'load'}]]){
  const f=fixture();f.workRef.current={...f.work,revision:events.length,events};await assert.rejects(f.issue());assert.equal(f.calls.length,0);
 }
});
test('retired operation cannot mint unissued proof after journal attempt or existing journal entry',async()=>{
 for(const phase of ['attempted','existing']){
  const f=fixture();if(phase==='attempted')markOperationJournalAttempt(f.ticket,f.identity);else f.journal.push({request:{id:'op',workspaceId:'A'}});
  f.history(1);await assert.rejects(f.issue(),error=>!isNeverIssuedFailure(error,f.identity));assert.equal(f.calls.length,0);
 }
});
test('working source authority is independent of browse-only presentation',async()=>{
 const f=fixture();f.workRef.current={...f.work,state:{...f.work.state,view:{center:5000,span:100}}};assert.equal(await f.issue(),'ack');assert.equal(f.calls.length,1);
});
