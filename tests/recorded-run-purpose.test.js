import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecordedRunPurpose} from '../shared/recorded-run-purpose.js';

test('candidate rejection keeps committed A/export consumers intact and Return cancels only pending B',()=>{
 const owner=new AbortController();let current=true,cleanupA=0,cleanupB=0,candidateB=true;
 const a=createRecordedRunPurpose({ownerSignal:owner.signal,isOwnerCurrent:()=>current,isCandidateCurrent:()=>true}),panel=a.commit(()=>cleanupA++),app=a.retain(),exportA=a.retain();
 const b=createRecordedRunPurpose({ownerSignal:owner.signal,isOwnerCurrent:()=>current,isCandidateCurrent:()=>candidateB});assert.equal(b.isCurrent(),true);candidateB=false;assert.equal(b.commit(()=>cleanupB++),null);assert.equal(cleanupB,0,'rejected transfer is still owned by its caller');assert.equal(a.isCurrent(),true);assert.equal(exportA.isCurrent(),true);panel.release();assert.equal(a.isCurrent(),true);app.release();assert.equal(cleanupA,0);exportA.release();assert.equal(cleanupA,1);assert.equal(a.phase,'released');assert.equal(a.retain(),null);
 const pending=createRecordedRunPurpose({ownerSignal:owner.signal,isOwnerCurrent:()=>current,isCandidateCurrent:()=>true});assert.equal(pending.cancelPending(),true);assert.equal(pending.commit(()=>cleanupB++),null);assert.equal(cleanupB,0);
});
test('successful commit detaches transient intent but exact owner abort is monotonic and backing waits actual consumer cleanup',()=>{
 const owner=new AbortController();let intent=true,live=true,cleanup=0;const purpose=createRecordedRunPurpose({ownerSignal:owner.signal,isOwnerCurrent:()=>live,isCandidateCurrent:()=>intent}),panel=purpose.commit(()=>cleanup++),app=purpose.retain(),modal=purpose.retain();intent=false;assert.equal(purpose.cancelPending(),false);assert.equal(purpose.isCurrent(),true);panel.release();assert.equal(app.isCurrent(),true);owner.abort();live=false;live=true;assert.equal(purpose.isCurrent(),false);assert.equal(app.isCurrent(),false);assert.equal(purpose.retain(),null);assert.equal(cleanup,0);app.release();assert.equal(cleanup,0);modal.release();modal.release();assert.equal(cleanup,1);assert.equal(purpose.consumers,0);
});
test('reentrant predicate retirement cannot commit and exact cleanup cannot release a successor twice',()=>{
 const owner=new AbortController();let first,cleanup=0;first=createRecordedRunPurpose({ownerSignal:owner.signal,isOwnerCurrent:()=>true,isCandidateCurrent:()=>{first.retire();return true;}});assert.equal(first.commit(()=>cleanup++),null);assert.equal(cleanup,0);
 const next=createRecordedRunPurpose({ownerSignal:owner.signal,isOwnerCurrent:()=>true,isCandidateCurrent:()=>true}),panel=next.commit(()=>{cleanup++;panel.release();assert.equal(next.retain(),null);});panel.release();panel.release();assert.equal(cleanup,1);assert.equal(next.phase,'released');assert.equal(first.phase,'retired');
});
test('cleanup initiation callbacks cannot accidentally become acknowledged consumer cleanup',()=>{
 const owner=new AbortController();let backing=0,consumerStarted=false;const purpose=createRecordedRunPurpose({ownerSignal:owner.signal,isOwnerCurrent:()=>true,isCandidateCurrent:()=>true});assert.throws(()=>purpose.commit(()=>backing++,()=>{consumerStarted=true;}),TypeError);assert.equal(purpose.phase,'pending');assert.equal(purpose.consumers,0);const panel=purpose.commit(()=>backing++);assert.throws(()=>purpose.retain(()=>{consumerStarted=true;return Promise.resolve();}),TypeError);assert.equal(consumerStarted,false);assert.equal(purpose.consumers,1);assert.equal(backing,0);panel.release();assert.equal(backing,1);
});
test('asynchronous predicates never become truthy source or commit permission',()=>{
 const owner=new AbortController(),purpose=createRecordedRunPurpose({ownerSignal:owner.signal,isOwnerCurrent:()=>Promise.resolve(true),isCandidateCurrent:()=>true});assert.equal(purpose.isCurrent(),false);assert.equal(purpose.commit(()=>{}),null);assert.equal(purpose.phase,'retired');assert.equal(Object.hasOwn(purpose,'register'),false);
});
