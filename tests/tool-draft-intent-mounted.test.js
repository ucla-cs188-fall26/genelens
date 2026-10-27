import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {workspaceFieldStore as store} from '../src/workspace-field-owner.js';
import {useWorkspaceToolField} from '../src/use-workspace-field.js';
import {useAnalysisBinding} from '../src/use-analysis-binding.js';
import {acquireToolField} from '../shared/tool-field-scope.js';
test('actual binding edit classifies its exact original input; default effects, history replacement and retired actor do not acquire user intent',async()=>{
 const prior=globalThis.localStorage,values=new Map();globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
 const actor=createVerifiedToolActor('draft-intent-actor'),workspaceId='draft-intent-workspace';let current;
 try{await mountedChrome('ToolDraftStatus',{},async f=>{
  const entry=acquireToolField(store,workspaceId,'optimization','motif','input','').entry;
  assert.equal(store.draftIntent(entry),'unclassified');assert.doesNotMatch(f.env.nativeNodes().filter(node=>node.tag==='p').map(chromeText).join(' '),/Detected 1 user-edited/);
  const raw='{"sequence":"ACGT","future":9007199254740993,"duplicate":1,"duplicate":2';
  await act(async()=>current.binding.edit(raw));assert.equal(current.input,raw);assert.equal(store.draftIntent(entry),'user-edit');assert.equal(JSON.parse(values.get(entry.storageKey)).value,raw);assert.match(f.env.nativeNodes().filter(node=>node.tag==='p').map(chromeText).join(' '),/Detected 1 user-edited tool input/);
  await act(async()=>current.setInput('historical input'));assert.equal(store.draftIntent(entry),'automatic');assert.doesNotMatch(f.env.nativeNodes().filter(node=>node.tag==='p').map(chromeText).join(' '),/Detected 1 user-edited/);
  const old=current.binding.edit,text=values.get(entry.storageKey);await act(async()=>actor.retire());await act(async()=>old('retired edit'));assert.equal(values.get(entry.storageKey),text);
 },{useProps:()=>{const [input,setInput]=useWorkspaceToolField(workspaceId,'optimization','motif','input','default');const binding=useAnalysisBinding({workspaceId,kind:'motif',input,setInput,state:{},enabled:false});current={input,setInput,binding};return {workspaceId};}});}finally{actor.retire();if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}
});

