import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
const fixture=()=>{const store=createWorkspaceFieldStore({requireActor:true,storage:()=>({getItem:()=>null,setItem(){throw Error('transient must not persist');}})});store.activateActor('u');const entry=store.acquire('A','optimization','recordInspection',null);return {store,entry,prepare:value=>store.prepareRecordedInspection(entry,value,store.receipt(entry))};};

test('staged recorded publication exposes one panel/App value before either observer and retains App selection after Return',()=>{
 const {store,entry,prepare}=fixture(),value=Object.freeze({input:'original raw',result:{all:[1,2]},manifest:{id:'original'}}),observed=[];
 store.subscribe(entry,()=>observed.push([store.value(entry),store.recordedSelection()?.value]));store.subscribeRecordedSelection(()=>observed.push([store.value(entry),store.recordedSelection()?.value]));
 const stage=prepare(value);assert.equal(store.value(entry),null);assert.equal(store.recordedSelection(),null);
 const committed=stage.commit();assert.equal(committed.notificationError,null);assert.deepEqual(observed,[[value,value],[value,value]]);assert.equal(stage.commit(),null);
 store.set(entry,null);assert.equal(store.recordedSelection(),committed.selection);assert.equal(store.releaseRecordedSelection({}),false);assert.equal(store.releaseRecordedSelection(committed.selection),true);assert.equal(store.releaseRecordedSelection(committed.selection),false);
});

test('staged candidate refuses changed receipt, cancellation, cross-panel replacement and actor ABA without replacing current selection',()=>{
 const {store,entry,prepare}=fixture();const cancelled=prepare({id:'cancelled'});cancelled.cancel();assert.equal(cancelled.commit(),null);
 const stale=prepare({id:'stale'});store.set(entry,null);assert.equal(stale.commit(),null);
 const a=prepare({id:'A'}),other=store.acquire('A','research','recordInspection',null),b=store.prepareRecordedInspection(other,{id:'B'},store.receipt(other)).commit();assert.equal(a.commit(),null);assert.equal(store.recordedSelection(),b.selection);
 const retired=prepare({id:'old actor'});store.activateActor('v');store.activateActor('u');assert.equal(retired.commit(),null);assert.equal(store.recordedSelection(),null);
});

test('reentrant publication keeps canonical successor and does not skip App observers when a listener throws',()=>{
 const {store,entry,prepare}=fixture(),errors=Error('observer failure');let first=true,successor,appCalls=0;
 store.subscribe(entry,()=>{if(first){first=false;successor=prepare({id:'B'}).commit();throw errors;}});store.subscribeRecordedSelection(()=>{appCalls++;assert.equal(store.value(entry),store.recordedSelection().value);});
 const original=prepare({id:'A'}).commit();assert.equal(original.notificationError,errors);assert.equal(store.receiptCurrent(original.receipt),false);assert.equal(store.recordedSelection(),successor.selection);assert.equal(store.value(entry).id,'B');assert.equal(appCalls,2);assert.equal(store.releaseRecordedSelection(original.selection),false);
});

test('staged weighing cannot publish after getter-driven actor retirement and rejects non-inspection fields',()=>{
 const {store,entry,prepare}=fixture();assert.equal(prepare({toJSON(){store.activateActor(null);return {id:'retired'};}}),null);assert.equal(store.recordedSelection(),null);assert.equal(store.value(entry),undefined);
 store.activateActor('u');const input=store.acquire('A','optimization','input','private');assert.equal(store.prepareRecordedInspection(input,{id:'invalid'},store.receipt(input)),null);assert.equal(store.value(input),'private');
});
