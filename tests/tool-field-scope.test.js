import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
import {acquireToolField,writeToolFields,toolFieldScope,createToolOwnerGuard} from '../shared/tool-field-scope.js';
function fixture(){const saved=new Map();const storage=()=>({getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)});return {saved,storage,store:createWorkspaceFieldStore({storage})};}
function field(store,workspace,panel,kind,name,initial){const {entry,migration}=acquireToolField(store,workspace,panel,kind,name,initial);for(const item of [migration,entry])if(item.persist&&!item.saved)store.set(item,store.value(item));return entry;}
test('actual initializer provenance distinguishes a constructed default from a retained legacy input without comparing their text',()=>{
 const fresh=fixture(),defaultField=acquireToolField(fresh.store,'A','optimization','motif','input','same text');assert.equal(defaultField.initialOrigin,'default');assert.equal(acquireToolField(fresh.store,'A','optimization','motif','input','same text').initialOrigin,'default');
 const legacy=fixture(),old=legacy.store.acquire('A','optimization','input','same text');legacy.store.set(old,'same text');const migrated=acquireToolField(legacy.store,'A','optimization','motif','input','same text');assert.equal(migrated.initialOrigin,'unclassified');assert.equal(legacy.store.value(migrated.entry),'same text');
});
test('late inspection cannot reclaim unmounted or switched tool, including StrictMode setup replay',()=>{
  const guard=createToolOwnerGuard('A:motif');assert.equal(guard.matches('A:motif'),false);guard.mount();assert.equal(guard.matches('A:motif'),true);guard.unmount();assert.equal(guard.matches('A:motif'),false);guard.mount();assert.equal(guard.matches('A:motif'),true);guard.owner='B:motif';assert.equal(guard.matches('A:motif'),false);guard.owner='A:codon';assert.equal(guard.matches('A:motif'),false);guard.unmount();assert.equal(guard.matches('A:codon'),false);
});
test('legacy draft migrates only to original active kind across switches and reload',()=>{
  const f=fixture(),store=f.store;store.set(store.acquire('A','optimization','kind','motif'),'motif');store.set(store.acquire('A','optimization','input',''),'manual-TTAA');
  const motif=field(store,'A','optimization','motif','input','example-motif');assert.equal(store.value(motif),'manual-TTAA');
  const codon=field(store,'A','optimization','codon','input','example-codon');assert.equal(store.value(codon),'example-codon');store.set(codon,'manual-codon');
  store.set(store.acquire('A','optimization','kind','motif'),'codon');
  const reopened=createWorkspaceFieldStore({storage:f.storage});assert.equal(reopened.value(field(reopened,'A','optimization','codon','input','default')),'manual-codon');assert.equal(reopened.value(field(reopened,'A','optimization','motif','input','default')),'manual-TTAA');assert.equal(reopened.value(field(reopened,'A','optimization','primer','input','primer-default')),'primer-default');
});
test('late result setters remain original tool/workspace and keep executed input separate from edited draft',()=>{
  const {store}=fixture(),result=field(store,'A','optimization','motif','result',null),manifest=field(store,'A','optimization','motif','runManifest',null);
  writeToolFields(store,'A','optimization','motif',{input:'new-draft',resultInput:{pattern:'old-input'}});writeToolFields(store,'A','optimization','codon',{input:'codon-draft',result:{id:'codon-result'}});writeToolFields(store,'B','optimization','motif',{input:'other-workspace',result:{id:'B-result'}});
  store.set(result,{id:'late-A-motif'});store.set(manifest,{id:'original-run',inputs:{pattern:'old-input'}});
  assert.equal(store.value(field(store,'A','optimization','motif','input','')),'new-draft');assert.equal(store.value(field(store,'A','optimization','motif','result',null)).id,'late-A-motif');assert.deepEqual(store.value(field(store,'A','optimization','motif','runManifest',null)).inputs,{pattern:'old-input'});assert.equal(store.value(field(store,'A','optimization','codon','result',null)).id,'codon-result');assert.equal(store.value(field(store,'B','optimization','motif','result',null)).id,'B-result');
});
test('explicit restoration writes destination scope without overwriting current tool; research uses same isolation',()=>{
  const {store}=fixture();for(const panel of ['optimization','research']){
    const original=field(store,'A',panel,'first','input','first-draft');writeToolFields(store,'A',panel,'second',{input:'historical-input',runManifest:{id:'saved'},result:{id:'saved-output'}});
    assert.equal(store.value(original),'first-draft');assert.equal(store.value(field(store,'A',panel,'second','input','second-example')),'historical-input');assert.equal(store.value(field(store,'A',panel,'second','runManifest',null)).id,'saved');
  }
});
test('replay fields neither read nor persist live drafts; existing ownership stays per tool',()=>{
  const {store,saved}=fixture();const owner=store.acquire('A','optimization','ownership:motif',{});store.set(owner,{pattern:'user-supplied'});
  store.set(field(store,'A','optimization','motif','input','live'),'owned-live');store.set(field(store,'A','optimization:replay','motif','input','historical'),'replay-edit');
  assert.equal(store.value(field(store,'A','optimization','motif','input','')),'owned-live');assert.equal([...saved.keys()].some(key=>key.includes(':replay')),false);assert.deepEqual(store.value(owner),{pattern:'user-supplied'});assert.notEqual(toolFieldScope('optimization','motif'),toolFieldScope('research','motif'));
});
