import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
import {createSavedRegionCopyOriginal} from '../src/saved-region-copy-original.js';
const occurrence={revision:4,index:2,sequenceRevisionId:'retained-revision'};
function fixture(storage){
 const values=new Map(),backend=storage||{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
 const store=createWorkspaceFieldStore({storage:()=>backend,requireActor:true});store.activateActor('actor');
 return {store,backend,values,original:createSavedRegionCopyOriginal({store,actor:'actor',workspaceId:'source',storage:()=>backend})};
}
test('unknown outcome survives a new adapter and process store with the identical original request',()=>{
 const f=fixture(),token=f.original.prepare(occurrence,'original-operation'),body=f.original.request(token);
 assert.deepEqual(body,{operationId:'original-operation',savedAnnotationRegion:occurrence});
 const restarted=fixture(f.backend),retained=restarted.original.inspect();assert.equal(retained.status,'retained');
 assert.deepEqual(restarted.original.request(retained.token),body);
 assert.equal(restarted.original.prepare({...occurrence,index:3},'fresh-bypass'),null);
 assert.equal(restarted.original.confirmed(retained.token),true);assert.equal(restarted.original.request(retained.token),null);
});
test('storage failure refuses dispatch and retains the unknown original instead of creating a fresh id',()=>{
 const f=fixture({getItem:()=>null,setItem(){throw new Error('disk refused');}});
 assert.equal(f.original.prepare(occurrence,'original'),null);assert.equal(f.original.inspect().status,'unavailable');
 assert.equal(f.original.prepare(occurrence,'replacement'),null);
});
test('actor retirement and ABA cannot use an old original receipt',()=>{
 const f=fixture(),token=f.original.prepare(occurrence,'original');f.store.activateActor('other');f.store.activateActor('actor');
 assert.equal(f.original.request(token),null);assert.equal(f.original.confirmed(token),false);
 const reopened=createSavedRegionCopyOriginal({store:f.store,actor:'actor',workspaceId:'source',storage:()=>f.backend}),retained=reopened.inspect();
 assert.equal(retained.status,'retained');assert.equal(reopened.request(retained.token).operationId,'original');
});
test('synchronous persistence subscriber replacement cannot mint an admission for a newer field',()=>{
 const f=fixture(),entry=f.store.acquire('source','saved-annotation-region-copy','input',null);let once=true;
 f.store.subscribe(entry,()=>{if(once){once=false;f.store.set(entry,{unsupported:'retained'});}});
 assert.equal(f.original.prepare(occurrence,'original'),null);assert.equal(f.original.inspect().status,'unavailable');
 assert.deepEqual(f.store.value(entry),{unsupported:'retained'});
});
test('unknown schema and another actor remain unchanged and cannot become empty eligibility',()=>{
 const f=fixture(),entry=f.store.acquire('source','saved-annotation-region-copy','input',null),unknown={schema:'future',actor:'actor'};
 f.store.set(entry,unknown);assert.equal(f.original.inspect().status,'unavailable');assert.equal(f.original.prepare(occurrence,'new'),null);assert.equal(f.store.value(entry),unknown);
 const other=createSavedRegionCopyOriginal({store:f.store,actor:'other',workspaceId:'source'});assert.equal(other.inspect().status,'unavailable');
});
for(const [name,raw] of [['malformed JSON','{broken'],['unsupported wrapper',JSON.stringify({version:99,value:null})],['wrong value type',JSON.stringify({version:2,value:'unrecognized'})],['missing value',JSON.stringify({version:2})]])test(name+' original bytes cannot be reset to empty eligibility',()=>{
 const values=new Map(),key='biolens:tool-draft:v2:'+JSON.stringify(['actor','source','saved-annotation-region-copy','input']);values.set(key,raw);
 const backend={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)},f=fixture(backend);
 assert.equal(f.original.inspect().status,'unavailable');assert.equal(f.original.prepare(occurrence,'fresh'),null);assert.equal(values.get(key),raw);
});

