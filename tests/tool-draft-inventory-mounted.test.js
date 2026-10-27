import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {workspaceFieldStore as store} from '../src/workspace-field-owner.js';
import {useWorkspaceToolField} from '../src/use-workspace-field.js';
import {useAnalysisBinding} from '../src/use-analysis-binding.js';
import {useRecoveryCenterSnapshot} from '../src/use-recovery-center-snapshot.js';
import {createSavedRegionCopyOriginal} from '../src/saved-region-copy-original.js';
test('actual default construction and background binding do not create recovery attention; actual user edit is delivered through the original shared inventory',async()=>{
 const identity={userId:'inventory-mounted-actor',workspaceId:'inventory-mounted-workspace'},actor=createVerifiedToolActor(identity.userId),prior=globalThis.localStorage,values=new Map();globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index]??null,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
 const scope={owner:{},isCurrent:()=>true},copy=createSavedRegionCopyOriginal({store,actor:identity.userId,workspaceId:identity.workspaceId}),state={genome:'custom',chrom:'SIMULATED',sequence:'ACGT',start:0,source:'SIMULATED',sequenceRevision:{id:'source'}};let current;
 try{await mountedChrome('RecoveryGroupNavigation',{},async()=>{
  assert.equal(current.overview.snapshot.status,'ready');assert.equal(current.overview.snapshot.attention,false);assert.equal(current.overview.snapshot.groups.retainedDrafts.count,0);
  const raw='{"sequence":"original unfinished';await act(async()=>current.binding.edit(raw));assert.equal(current.input,raw);assert.equal(current.overview.snapshot.groups.retainedDrafts.count,1);const row=current.overview.snapshot.groups.retainedDrafts.items[0];assert.equal(row.kind,'tool-input');assert.equal(row.status,'user-edit');assert.equal(JSON.parse(current.overview.exportToolInput(row.original.token).text).value,raw);
 },{useProps:()=>{const [input,setInput]=useWorkspaceToolField(identity.workspaceId,'optimization','motif','input','{"pattern":"ACGT"}');const binding=useAnalysisBinding({workspaceId:identity.workspaceId,kind:'motif',input,setInput,state});const overview=useRecoveryCenterSnapshot({identity,scope,events:[],conflicts:[],savedCopy:copy});current={input,binding,overview};return {overview};}});}finally{actor.retire();if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}
});
