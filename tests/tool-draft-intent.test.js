import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
const setup=()=>{const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)},store=createWorkspaceFieldStore({storage:()=>storage,requireActor:true});store.activateActor('actor');return {values,storage,store,entry:store.acquire('workspace','optimization:tool:motif','input','default')};};
test('default persistence remains unclassified; only explicit user writer classifies the original input',()=>{
 const {store,entry,values,storage}=setup();store.set(entry,store.value(entry));assert.equal(store.draftIntent(entry),'unclassified');
 const token=store.setUserWithReceipt(entry,'unfinished {');assert.equal(store.receiptCurrent(token),true);assert.equal(store.draftIntent(entry),'user-edit');
 assert.equal(JSON.parse(values.get(entry.storageKey)).value,'unfinished {');assert.equal(values.size,1);
 store.set(entry,store.value(entry));assert.equal(store.draftIntent(entry),'user-edit');
 const restored=createWorkspaceFieldStore({storage:()=>storage,requireActor:true});restored.activateActor('actor');const same=restored.acquire('workspace','optimization:tool:motif','input','default');assert.equal(restored.draftIntent(same),'user-edit');assert.equal(restored.value(same),'unfinished {');
 store.set(entry,'historical replacement');assert.equal(store.draftIntent(entry),'unclassified');
});
test('unclassified old wrapper remains distinct and unknown bytes survive exact user edit',()=>{
 const {store,entry,values,storage}=setup(),original='{ "version":2, "value":"old", "updatedAt":0, "extension":9007199254740993,"other":1,"other":2 }';values.set(entry.storageKey,original);
 const restored=createWorkspaceFieldStore({storage:()=>storage,requireActor:true});restored.activateActor('actor');const old=restored.acquire('workspace','optimization:tool:motif','input','default');assert.equal(restored.draftIntent(old),'unclassified');restored.setUserWithReceipt(old,'new');
 const text=values.get(entry.storageKey);assert.ok(text.includes('"extension":9007199254740993,"other":1,"other":2'));assert.equal(JSON.parse(text).value,'new');assert.equal(restored.draftIntent(old),'user-edit');
 store.activateActor('other');assert.equal(store.setUserWithReceipt(entry,'wrong actor'),null);assert.equal(values.get(entry.storageKey),text);
});
test('unknown intent, duplicate selected keys and external changes preserve originals with memory-only status',()=>{
 for(const suffix of [',"_biolensDraftIntent":{"version":9,"origin":"future"}',',"_biolensDraftIntent":{"version":1,"origin":"user-edit","future":9007199254740993}',',"value":"ambiguous"']){
  const {values,storage,entry}=setup(),raw='{"version":2,"value":"old","updatedAt":0'+suffix+'}';values.set(entry.storageKey,raw);const store=createWorkspaceFieldStore({storage:()=>storage,requireActor:true});store.activateActor('actor');const owned=store.acquire('workspace','optimization:tool:motif','input','default');store.setUserWithReceipt(owned,'new');assert.equal(values.get(entry.storageKey),raw);assert.equal(store.status('workspace').state,'memory-only');
 }
 const {store,entry,values}=setup();store.set(entry,'original');values.set(entry.storageKey,'external');store.setUserWithReceipt(entry,'local');assert.equal(values.get(entry.storageKey),'external');assert.equal(store.status('workspace').state,'memory-only');
});
test('a foreign wrapper version cannot manufacture a detected user draft or be silently converted',()=>{
 const {values,storage,entry}=setup(),raw='{"version":99,"value":"future","_biolensDraftIntent":{"version":1,"origin":"user-edit"}}';values.set(entry.storageKey,raw);
 const store=createWorkspaceFieldStore({storage:()=>storage,requireActor:true});store.activateActor('actor');const owned=store.acquire('workspace','optimization:tool:motif','input','default');assert.equal(store.draftIntent(owned),'unknown');assert.doesNotMatch(store.status('workspace').message,/Detected 1 user-edited/);store.setUserWithReceipt(owned,'new');assert.equal(values.get(entry.storageKey),raw);assert.equal(store.status('workspace').state,'memory-only');
});
test('background derivation cannot retrospectively classify a retained legacy input as an automatic default',()=>{
 const {values,storage,entry}=setup();values.set(entry.storageKey,JSON.stringify({version:2,value:'retained unclassified input'}));const restored=createWorkspaceFieldStore({requireActor:true,storage:()=>storage});restored.activateActor('actor');const original=restored.acquire('workspace','optimization:tool:motif','input','default');assert.equal(restored.draftIntent(original),'unclassified');restored.setDerivedWithReceipt(original,'derived context with retained unclassified fields');assert.equal(restored.draftIntent(original),'unclassified');
});
