import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
import {isAF3SeedDraftValue,validAF3SeedDraft} from '../shared/af3-seed-draft.js';
test('actual DOM seed text survives original actor-field reload through explicit seed receiver without altering original bytes',()=>{
 const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)},first=createWorkspaceFieldStore({requireActor:true,storage:()=>storage});first.activateActor('actor');const seed=first.acquire('workspace','alphafold','seed',1);first.set(seed,'007');const original=values.get(seed.storageKey);
 const restored=createWorkspaceFieldStore({requireActor:true,storage:()=>storage});restored.activateActor('actor');const receiver=restored.acquire('workspace','alphafold','seed',1,validAF3SeedDraft);assert.equal(restored.value(receiver),'007');assert.equal(values.get(seed.storageKey),original);
 const other=createWorkspaceFieldStore({requireActor:true,storage:()=>storage});other.activateActor('actor');assert.equal(other.value(other.acquire('workspace','alphafold','seed',1)),1,'generic receivers retain their existing type contract');
});
test('only finite original seed integer syntax qualifies; no empty-string to zero conversion',()=>{
 for(const value of [0,1,2147483647,'007','1e2','0'])assert.equal(validAF3SeedDraft(value),true,String(value));
 for(const value of ['', ' ', '-', '1.5', -1,2147483648,NaN,Infinity,{},null])assert.equal(validAF3SeedDraft(value),false,String(value));
});
test('uncommitted original invalid seed text is still a draft value, never replaced with a valid default during restore',()=>{
 for(const raw of ['', '-', '1.5']){const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)},store=createWorkspaceFieldStore({requireActor:true,storage:()=>storage});store.activateActor('actor');const key='biolens:tool-draft:v2:'+JSON.stringify(['actor','workspace','alphafold','seed']);values.set(key,JSON.stringify({version:2,value:raw}));const original=values.get(key),entry=store.acquire('workspace','alphafold','seed',1,isAF3SeedDraftValue);assert.equal(store.value(entry),raw);assert.equal(validAF3SeedDraft(store.value(entry)),false);assert.equal(values.get(key),original);}
});
