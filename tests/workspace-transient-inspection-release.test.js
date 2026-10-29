import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
function fixture(){const values=new Map();return createWorkspaceFieldStore({requireActor:true,storage:()=>({getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)})});}
test('exact original transient inspection releases retained bytes after actor retirement without touching persisted draft',()=>{
 const store=fixture();store.activateActor('actor-A');const entry=store.acquire('workspace','optimization','recordInspection',null),value={input:'A'.repeat(10000)};store.set(entry,value);const draft=store.acquire('workspace','optimization:tool:knockout','input','private');store.set(draft,'private');const before=store.diagnostics().bytes;
 store.activateActor('actor-B');const replacement=store.acquire('workspace','optimization','recordInspection',null),next={input:'B'};store.set(replacement,next);
 assert.equal(store.releaseTransient(entry,value),true);assert.ok(store.diagnostics().bytes<before);assert.equal(store.value(replacement),next);assert.equal(store.releaseTransient(draft,'private'),false);
 store.activateActor('actor-A');assert.equal(store.value(store.acquire('workspace','optimization','recordInspection',null)),null);assert.equal(store.value(store.acquire('workspace','optimization:tool:knockout','input','')), 'private');
});
test('retired exact-value cleanup cannot clear an ABA replacement or newer value in same entry',()=>{
 const store=fixture();store.activateActor('actor-A');const entry=store.acquire('workspace','optimization','recordInspection',null),old={input:'old'},newer={input:'new'};store.set(entry,old);store.set(entry,newer);assert.equal(store.releaseTransient(entry,old),false);assert.equal(store.value(entry),newer);
 store.activateActor('actor-B');store.activateActor('actor-A');const replacement=store.acquire('workspace','optimization','recordInspection',null);store.set(replacement,old);assert.equal(store.releaseTransient(entry,newer),false);assert.equal(store.value(replacement),old);
});
