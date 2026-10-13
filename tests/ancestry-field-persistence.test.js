import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
import {acquireToolField} from '../shared/tool-field-scope.js';

test('ancestry sample and declared panel survive store recreation under their exact workspace/tool owner',()=>{
  const data=new Map(),storage=()=>({getItem:key=>data.get(key)||null,setItem:(key,value)=>data.set(key,value)});
  const panel={schema:'biolens-ancestry-panel/1',id:'explicit-panel',version:'1',assembly:'hg38',source:'test',markerPolicy:'test',markers:[{id:'m',chrom:'chr1',start:0,reference:'A',alternate:'G'}],populations:[{name:'A',frequencies:{m:.2}},{name:'B',frequencies:{m:.8}}]};
  const fields=[['ancestrySample','Other',''],['ancestryPanel',panel,null]],original=createWorkspaceFieldStore({storage});
  for(const [name,value,initial] of fields)original.set(acquireToolField(original,'work-A','optimization','ancestry',name,initial).entry,value);
  const restored=createWorkspaceFieldStore({storage});
  for(const [name,value,initial] of fields){
    assert.deepEqual(restored.value(acquireToolField(restored,'work-A','optimization','ancestry',name,initial).entry),value);
    assert.deepEqual(restored.value(acquireToolField(restored,'work-B','optimization','ancestry',name,initial).entry),initial);
    assert.deepEqual(restored.value(acquireToolField(restored,'work-A','optimization','motif',name,initial).entry),initial);
    assert.deepEqual(restored.value(acquireToolField(restored,'work-A','optimization:replay:2','ancestry',name,initial).entry),initial);
  }
});

test('ancestry panel persistence failure remains visible and retains exact in-memory data',()=>{
  const storage=()=>({getItem:()=>null,setItem:()=>{throw new Error('storage blocked');}}),store=createWorkspaceFieldStore({storage}),panel={id:'panel'},entry=acquireToolField(store,'work','optimization','ancestry','ancestryPanel',null).entry;
  store.set(entry,panel);assert.equal(store.value(entry),panel);assert.equal(store.status('work').state,'memory-only');assert.match(store.status('work').message,/storage blocked/);
});
