import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
import {createOwnedToolDraftInventory} from '../src/owned-tool-draft-inventory.js';
const identity={userId:'actor',workspaceId:'workspace'},key=tool=>'biolens:tool-draft:v2:'+JSON.stringify(['actor','workspace','optimization:tool:'+tool,'input']);
function fixture(){const values=new Map(),reads=[],storage={getItem:key=>{reads.push(key);return values.get(key)??null;},setItem:(key,value)=>values.set(key,value)},store=createWorkspaceFieldStore({storage:()=>storage,requireActor:true});store.activateActor('actor');let live=true;const reader=createOwnedToolDraftInventory({identity,store,storage:()=>storage,isCurrent:()=>live});return {values,reads,storage,store,reader,retire:()=>{live=false;}};}
test('declared original inputs retain exact unknown bytes; metadata never adopts foreign fields or defaults',()=>{
 const f=fixture(),raw='{ "version":2,"value":"unfinished {","updatedAt":4,"_biolensDraftIntent":{"version":1,"origin":"user-edit"},"future":9007199254740993,"d":1,"d":2 }';f.values.set(key('motif'),raw);
 f.values.set(key('codon'),JSON.stringify({version:2,value:'default',_biolensDraftIntent:{version:1,origin:'automatic'}}));f.values.set('foreign-private-key','DO NOT READ');
 const result=f.reader.read();assert.equal(result.status,'known');assert.equal(result.records.length,1);const row=result.records[0];assert.equal(row.tool,'motif');assert.equal(row.canOpen,true);assert.equal(f.reader.exportOriginal(row.token).text,raw);assert.equal(f.reads.includes('foreign-private-key'),false);assert.equal(f.store.diagnostics().entries,0);
 f.values.set(key('motif'),raw+' ');assert.equal(f.reader.isCurrent(row.token),false);assert.equal(f.reader.exportOriginal(row.token).status,'unavailable');
});
test('legacy unclassified, malformed and oversized originals remain partial, never counted as absent',()=>{
 const f=fixture();f.values.set(key('motif'),'not JSON');f.values.set(key('codon'),JSON.stringify({version:2,value:'old input'}));f.values.set(key('assembly'),' '.repeat(262145));
 const result=f.reader.read();assert.equal(result.status,'partial');assert.equal(result.records.length,3);assert.equal(result.records.find(row=>row.tool==='codon').status,'unclassified');const malformed=result.records.find(row=>row.tool==='motif');assert.equal(f.reader.exportOriginal(malformed.token).text,'not JSON');const huge=result.records.find(row=>row.tool==='assembly');assert.equal(huge.exportable,false);assert.equal(f.values.get(key('assembly')).length,262145);
});
test('quota failure keeps both exact stored original and current in-memory user input independently exportable',()=>{
 const f=fixture(),entry=f.store.acquire('workspace','optimization:tool:motif','input','default');f.store.set(entry,'stored original');const raw=f.values.get(entry.storageKey);f.storage.setItem=()=>{throw Error('quota');};f.store.setUserWithReceipt(entry,'unfinished in-memory {');
 const result=f.reader.read(),row=result.records.find(row=>row.tool==='motif');assert.equal(result.status,'partial');assert.equal(row.status,'memory-only');assert.equal(row.canOpen,true);assert.equal(row.hasMemoryOnly,true);assert.equal(f.reader.exportOriginal(row.token).text,raw);assert.equal(f.reader.exportMemoryInput(row.token).text,'unfinished in-memory {');
 f.store.setUserWithReceipt(entry,'next');assert.equal(f.reader.isCurrent(row.token),false);assert.equal(f.reader.exportMemoryInput(row.token).status,'unavailable');
});
test('actor ABA and retired source refuse private reads and captured exports before callbacks',()=>{
 const f=fixture();f.values.set(key('motif'),JSON.stringify({version:2,value:'original',_biolensDraftIntent:{version:1,origin:'user-edit'}}));const row=f.reader.read().records[0];f.reads.length=0;f.store.activateActor('other');f.store.activateActor('actor');assert.equal(f.reader.read().status,'unavailable');assert.equal(f.reader.exportOriginal(row.token).status,'unavailable');assert.deepEqual(f.reads,[]);
 const next=fixture();next.retire();assert.equal(next.reader.read().status,'unavailable');assert.deepEqual(next.reads,[]);
});
test('inaccessible storage does not prevent original current in-memory user input export',()=>{
 const f=fixture(),entry=f.store.acquire('workspace','optimization:tool:motif','input','default');f.store.setUserWithReceipt(entry,'original in-memory {');f.storage.getItem=()=>{throw Error('storage denied');};const result=f.reader.read(),row=result.records.find(row=>row.tool==='motif');assert.equal(row.status,'memory-only');assert.equal(row.exportable,false);assert.equal(f.reader.isCurrent(row.token),true);assert.equal(f.reader.exportMemoryInput(row.token).text,'original in-memory {');assert.equal(f.reader.exportOriginal(row.token).status,'unavailable');f.retire();assert.equal(f.reader.exportMemoryInput(row.token).status,'unavailable');
});
test('ordinary edit refreshes only its original wrapper; unchanged summaries do not reread or parse all other tools',()=>{
 const f=fixture(),entry=f.store.acquire('workspace','optimization:tool:motif','input','default');f.store.setUserWithReceipt(entry,'first');const first=f.reader.read().records.find(row=>row.tool==='motif');f.reads.length=0;
 assert.equal(f.reader.read().records.find(row=>row.tool==='motif'),first);assert.deepEqual(f.reads,[]);
 f.store.setUserWithReceipt(entry,'second');f.reads.length=0;const second=f.reader.read().records.find(row=>row.tool==='motif');assert.notEqual(second,first);assert.deepEqual(f.reads,[key('motif')]);assert.equal(f.reader.isCurrent(first.token),false);
 f.reads.length=0;assert.equal(f.reader.invalidateStorageKey('foreign-private-key'),false);f.reader.read();assert.deepEqual(f.reads,[]);
 f.values.set(key('codon'),JSON.stringify({version:2,value:'external unclassified'}));assert.equal(f.reader.invalidateStorageKey(key('codon')),true);const next=f.reader.read();assert.deepEqual(f.reads,[key('codon')]);assert.equal(next.records.find(row=>row.tool==='codon').status,'unclassified');
});
