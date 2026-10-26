import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {useRecoveryCenterSnapshot} from '../src/use-recovery-center-snapshot.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {createSavedRegionCopyOriginal} from '../src/saved-region-copy-original.js';
import * as journal from '../src/recovery-journal.js';
const identity={userId:'recovery-center-actor',workspaceId:'recovery-center-workspace'};
async function fixture(run){
 const actor=createVerifiedToolActor(identity.userId),previous=globalThis.localStorage,values=new Map();globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index]??null,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 let live=true,overview;const scope={owner:{},isCurrent:()=>live},copy=createSavedRegionCopyOriginal({store:workspaceFieldStore,actor:identity.userId,workspaceId:identity.workspaceId}),actions=[];
 try{return await mountedChrome('RecoveryGroupNavigation',{},async f=>{await run({...f,values,copy,actions,scope,get overview(){return overview;},retire:()=>{live=false;}});},{useProps:()=>{overview=useRecoveryCenterSnapshot({identity,scope,events:[],conflicts:[],savedCopy:copy});return {overview,onAction:item=>actions.push(item)};}});}finally{actor.retire();if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
}
const request={...identity,id:'original',revision:0,type:'annotation',payload:{start:1,end:3,label:'Original draft'}};
const button=(env,label)=>env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)===label);
test('actual collector reads known sources and same-count journal transitions update attention',()=>fixture(async f=>{
 assert.equal(f.overview.snapshot.status,'ready');assert.equal(f.overview.snapshot.attention,false);
 await act(async()=>{journal.enqueue(request);});assert.equal(f.overview.snapshot.groups.saving.count,1);assert.equal(f.overview.snapshot.groups.needsAttention.count,0);
 await act(async()=>{journal.update(request,{status:'rejected',error:'Original rejected'});});assert.equal(f.overview.snapshot.groups.saving.count,0);assert.equal(f.overview.snapshot.groups.needsAttention.count,1);assert.equal(f.overview.snapshot.groups.needsAttention.items[0].original.request.payload.label,'Original draft');
}));
test('actual private copy subscription adds its original without any automatic transport',()=>fixture(async f=>{
 await act(async()=>{f.copy.prepare({revision:3,index:7,sequenceRevisionId:'retained-original'},'original-copy-id');});
 assert.equal(f.overview.snapshot.groups.needsAttention.items.some(item=>item.kind==='saved-region-copy'),true);assert.equal(f.overview.snapshot.groups.saving.count,0);
}));
test('a captured group action cannot borrow a retired read scope',()=>fixture(async f=>{
 await act(async()=>{journal.enqueue(request);journal.update(request,{status:'rejected',error:'Original rejected'});});const action=button(f.env,'Export original for review');assert.ok(action);f.retire();await act(async()=>action.props.onClick());assert.deepEqual(f.actions,[]);
}));
