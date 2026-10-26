import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {createSavedRegionCopyOriginal} from '../src/saved-region-copy-original.js';
import {useRecoveryOverview} from '../src/recovery-overview-context.js';
import {ActionStatusText} from '../src/ActionStatus.js';
import {createActionStatus} from '../shared/action-status.js';
import * as journal from '../src/recovery-journal.js';
test('one provider updates badge groups and save wording while the original scene child does not rerender',async()=>{
 const identity={userId:'provider-actor',workspaceId:'provider-workspace'},actor=createVerifiedToolActor(identity.userId),prior=globalThis.localStorage,values=new Map();
 globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index]??null,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 let sceneRenders=0,message,overview;const calls=[],scope={owner:{},isCurrent:()=>true},status=createActionStatus(()=>identity),copy=createSavedRegionCopyOriginal({store:workspaceFieldStore,actor:identity.userId,workspaceId:identity.workspaceId}),commands={resolve:id=>({id,enabled:true,label:'Recovery & conflicts'}),invoke:id=>calls.push(id)},request={...identity,id:'provider-original',revision:0,type:'annotation',payload:{start:1,end:3,label:'Original'}};
 function Scene(){sceneRenders++;return null;}function Status(){message=ActionStatusText({store:status,identity,online:true});overview=useRecoveryOverview();return null;}
 try{await mountedChrome('RecoveryAttentionBadge',{commands},async({env})=>{
  assert.equal(sceneRenders,1);assert.match(message,/all changes saved/);assert.equal(env.nativeNodes().filter(node=>node.tag==='button').length,0);
  await act(async()=>{journal.enqueue(request);});assert.equal(sceneRenders,1);assert.equal(overview.snapshot.groups.saving.count,1);assert.match(message,/Original operations pending/);assert.doesNotMatch(message,/all changes saved/);
  await act(async()=>{journal.update(request,{status:'rejected',error:'Original rejection'});});const badge=env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)==='Review recovery');assert.ok(badge);assert.match(message,/Recovery requires attention/);await act(async()=>badge.props.onClick());assert.deepEqual(calls,['recovery.open']);assert.equal(sceneRenders,1);
 },{components:['RecoveryOverviewProvider'],wrap:(Badge,props,env)=>React.createElement(env.components.RecoveryOverviewProvider,{identity,scope,events:[],conflicts:[],savedCopy:copy},React.createElement(Scene),React.createElement(Status),React.createElement(Badge,props))});}
 finally{actor.retire();if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}
});
