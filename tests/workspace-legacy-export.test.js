import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';

function fixture(raw='{not JSON: exact private legacy bytes\n'){
  const key='biolens:tool-draft:v1:'+JSON.stringify(['W','alphafold','email']);
  const values=new Map([[key,raw]]);
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
  const store=createWorkspaceFieldStore({requireActor:true,storage:()=>storage});
  store.activateActor('A');store.acquire('W','alphafold','email','');
  return {store,values,key,raw,storage};
}

test('review contains metadata only and explicit export retains opaque original text without adoption',()=>{
  const f=fixture(),before=new Map(f.values),capture=f.store.captureLegacyDrafts('W');
  assert.equal(capture.status,'ready');assert.equal(capture.entries.length,1);
  assert.equal(capture.entries[0].panel,'alphafold');assert.equal(capture.entries[0].field,'email');
  assert.equal(JSON.stringify(capture).includes(f.raw),false);
  const result=f.store.exportLegacyDraft(capture,0);
  assert.equal(result.status,'ready');assert.equal(result.unowned,true);
  assert.equal(result.storageVersion,1);assert.equal(result.originalText,f.raw);
  assert.deepEqual(f.values,before);
  assert.equal(f.store.value(f.store.acquire('W','alphafold','email','')),'');
});

test('account changes, ABA, foreign captures and changed raw storage fail closed without export',()=>{
  const f=fixture(),capture=f.store.captureLegacyDrafts('W');
  f.store.activateActor('B');
  assert.equal(f.store.exportLegacyDraft(capture,0).status,'stale');
  f.store.activateActor('A');
  assert.equal(f.store.exportLegacyDraft(capture,0).status,'stale');
  f.store.acquire('W','alphafold','email','');
  const current=f.store.captureLegacyDrafts('W');f.values.set(f.key,'new unrelated original');
  assert.equal(f.store.exportLegacyDraft(current,0).status,'stale');
  assert.equal(f.store.exportLegacyDraft({...current},0).status,'stale');
  assert.equal(f.values.get(f.key),'new unrelated original');
  assert.equal(f.store.captureLegacyDrafts('foreign').entries.length,0);
});

test('oversized and inaccessible originals are explicitly unavailable and remain untouched',()=>{
  const f=fixture('x'.repeat(262145)),before=f.values.get(f.key);
  const capture=f.store.captureLegacyDrafts('W');
  assert.equal(capture.status,'partial');assert.equal(capture.entries.length,1);
  assert.equal(capture.entries[0].exportable,false);
  const result=f.store.exportLegacyDraft(capture,0);
  assert.equal(result.status,'unavailable');assert.equal(Object.hasOwn(result,'originalText'),false);
  assert.equal(f.values.get(f.key),before);
  const inaccessible=fixture();
  const beforeFailure=inaccessible.store.captureLegacyDrafts('W');
  inaccessible.storage.getItem=()=>{throw new Error('SIMULATED storage access denied');};
  const failedReview=inaccessible.store.captureLegacyDrafts('W');
  assert.equal(failedReview.status,'partial');assert.equal(failedReview.entries[0].exportable,false);
  assert.equal(inaccessible.store.exportLegacyDraft(beforeFailure,0).status,'unavailable');
  assert.equal(inaccessible.values.get(inaccessible.key),inaccessible.raw);
});

test('review limits disclose omitted entries and aggregate UTF-8 bytes without truncating originals',()=>{
  const values=new Map();
  for(let index=0;index<3;index++)values.set('biolens:tool-draft:v1:'+JSON.stringify(['W','panel-'+index,'email']),'😀');
  const before=new Map(values),store=createWorkspaceFieldStore({requireActor:true,maxEntries:2,maxBytes:4,storage:()=>({getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)})});
  store.activateActor('A');
  const unsubscribe=[];
  for(let index=0;index<3;index++)unsubscribe.push(store.subscribe(store.acquire('W','panel-'+index,'email',''),()=>{}));
  const capture=store.captureLegacyDrafts('W');
  assert.equal(capture.status,'partial');assert.equal(capture.detectedCount,3);
  assert.equal(capture.entries.length,2);assert.equal(capture.limits.retainedUtf8Bytes,4);
  assert.equal(capture.entries[0].codeUnits,2);assert.equal(capture.entries[0].utf8Bytes,4);
  assert.equal(capture.entries[0].exportable,true);assert.equal(capture.entries[1].exportable,false);
  assert.equal(store.exportLegacyDraft(capture,0).originalText,'😀');
  assert.deepEqual(values,before);unsubscribe.forEach(off=>off());
});

test('field byte limit is UTF-8 rather than a misleading character limit',()=>{
  const f=fixture('é'.repeat(131073)),capture=f.store.captureLegacyDrafts('W');
  assert.equal(capture.entries[0].codeUnits,131073);
  assert.equal(capture.entries[0].utf8Bytes,262146);
  assert.equal(capture.entries[0].exportable,false);
  assert.equal(f.store.exportLegacyDraft(capture,0).status,'unavailable');
  assert.equal(f.values.get(f.key),f.raw);
});

test('unverified review and noninteger indexes cannot expose original payload',()=>{
  const f=fixture();f.store.activateActor(null);
  assert.equal(f.store.captureLegacyDrafts('W').status,'unavailable');
  f.store.activateActor('A');f.store.acquire('W','alphafold','email','');
  const capture=f.store.captureLegacyDrafts('W');
  for(const index of [true,-1,0.5,'0',null,1]){
    const result=f.store.exportLegacyDraft(capture,index);
    assert.notEqual(result.status,'ready');assert.equal(Object.hasOwn(result,'originalText'),false);
  }
});
