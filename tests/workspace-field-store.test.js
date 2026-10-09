import test from 'node:test';import assert from 'node:assert/strict';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
function memory(){const values=new Map();return {values,getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};}
const tick=()=>new Promise(resolve=>queueMicrotask(resolve));
test('queued pressure notifications cannot recreate statuses for evicted workspaces',async()=>{
  const storage=memory(),store=createWorkspaceFieldStore({storage:()=>storage,maxEntries:1,maxBytes:1});
  for(let index=0;index<1000;index++)store.acquire('pressure-'+index,'analysis','result','large');
  await tick();
  assert.equal(store.diagnostics().entries,1);assert.ok(store.diagnostics().statuses<=1);
});
test('long-session inactive cache and status maps remain bounded while saved drafts reload',()=>{
  const storage=memory(),store=createWorkspaceFieldStore({storage:()=>storage,maxEntries:12,maxBytes:3000});
  for(let index=0;index<1000;index++){const entry=store.acquire('w'+index,'optimization','input','');const off=store.subscribe(entry,()=>{}),statusOff=store.subscribeStatus('w'+index,()=>{});store.set(entry,'draft'+index);off();statusOff();}
  assert.ok(store.diagnostics().entries<=12);assert.ok(store.diagnostics().statuses<=12);assert.equal(store.diagnostics().statusListenerGroups,0);assert.equal(store.diagnostics().listeners,0);
  const restored=store.acquire('w0','optimization','input','example');assert.equal(store.value(restored),'draft0');
});
test('late setter after eviction and reopening reaches only the original workspace canonical subscriber',()=>{
  const store=createWorkspaceFieldStore({storage:()=>memory(),maxEntries:2});
  const old=store.acquire('A','analysis','result',null);store.acquire('B','analysis','result',null);store.acquire('C','analysis','result',null);
  const reopened=store.acquire('A','analysis','result',null);let a=0,b=0;store.subscribe(reopened,()=>a++);const other=store.acquire('B','analysis','result',null);store.subscribe(other,()=>b++);
  store.set(old,{run:'original-A'});assert.deepEqual(store.value(reopened),{run:'original-A'});assert.equal(a,1);assert.equal(b,0);assert.equal(store.value(other),null);
  const snapshot=store.value(reopened);assert.equal(store.value(reopened),snapshot);
});
test('active groups, submission identities and unsaved drafts remain protected with truthful pressure',async()=>{
  const storage=memory(),store=createWorkspaceFieldStore({storage:()=>storage,maxEntries:2,maxBytes:100});
  const busy=store.acquire('A','optimization','busy',false);store.set(busy,true);const output=store.acquire('A','optimization','result',null);store.set(output,'large-result'.repeat(20));
  const pending=store.acquire('B','submissions','alphafold3',null);store.set(pending,{requestId:'original-request'});store.sweep();await tick();assert.equal(store.value(busy),true);assert.equal(store.value(output),'large-result'.repeat(20));assert.match(store.status('A').message,/not an absolute memory guarantee/);assert.equal(store.diagnostics().pressure,true);
  store.set(busy,false);store.set(pending,null);store.sweep();await tick();assert.ok(store.diagnostics().entries<=2);assert.ok(store.diagnostics().bytes<=100);
  const failed=createWorkspaceFieldStore({storage:()=>({getItem:()=>null,setItem:()=>{throw new Error('quota');}}),maxEntries:1,maxBytes:20});
  const first=failed.acquire('one','optimization','input','');failed.set(first,'unsaved first draft');const second=failed.acquire('two','optimization','input','');failed.set(second,'unsaved second draft');failed.sweep();await tick();assert.equal(failed.value(first),'unsaved first draft');assert.equal(failed.value(second),'unsaved second draft');assert.equal(failed.status('one').state,'memory-only');assert.match(failed.status('one').message,/quota/);assert.match(failed.status('one').message,/protected/);
});
test('live listeners protect stable snapshots, replay isolation and persistence whitelist remain unchanged',()=>{
  const storage=memory(),store=createWorkspaceFieldStore({storage:()=>storage,maxEntries:1});const live=store.acquire('A','optimization','input','');store.set(live,'live draft');const off=store.subscribe(live,()=>{});
  const replay=store.acquire('A','optimization:replay','input','historical');store.set(replay,'replay text');assert.equal(store.value(live),'live draft');assert.equal(storage.values.size,1);off();
  const restored=createWorkspaceFieldStore({storage:()=>storage});assert.equal(restored.value(restored.acquire('A','optimization','input','')),'live draft');assert.equal(restored.value(restored.acquire('A','optimization:replay','input','historical')),'historical');
  const busy=restored.acquire('A','optimization','busy',false);restored.set(busy,true);assert.equal(storage.values.size,1);
  const owner=restored.acquire('A','optimization','ownership:codon',{});restored.set(owner,{protein:'user-supplied'});assert.equal(storage.values.size,2);
});
