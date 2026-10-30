import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {workspaceFieldStore as store} from '../src/workspace-field-owner.js';
import {createSavedRegionCopyOriginal} from '../src/saved-region-copy-original.js';
import {createActionStatus} from '../shared/action-status.js';
import {createNavigationViewTiming} from '../shared/navigation-view-timing.js';
import {resolveWorkspaceCommand,dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(app,{sourceType:'module',plugins:['jsx']});let opening;
function visit(node){if(!node||typeof node!=='object')return;if(node.type==='JSXOpeningElement'&&node.name?.name==='WorkspaceStatusDialog')opening=node;for(const [key,value]of Object.entries(node))if(!['loc','start','end'].includes(key)){if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}}
visit(ast);assert.ok(opening);const commandProp=opening.attributes.find(item=>item.name?.name==='commands');
for(const action of ['availability','activation'])test('actual App status dialog retained-input recovery '+action,async()=>{
 const previous=globalThis.localStorage,values=new Map();globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index]??null,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 const identity={userId:'status-handoff-'+action,workspaceId:'status-dialog-'+action},actor=createVerifiedToolActor(identity.userId),owner={},calls=[],context={ownerToken:owner,canEdit:false,readOnly:true},handlers={'recovery.open':()=>calls.push('recovery.open')},commands={resolve:id=>resolveWorkspaceCommand(id,context,handlers),invoke:id=>dispatchWorkspaceCommand(id,{readContext:()=>context,readHandlers:()=>handlers,expectedOwner:owner})},copy=createSavedRegionCopyOriginal({store,actor:identity.userId,workspaceId:identity.workspaceId});
 const field=store.acquire(identity.workspaceId,'optimization:tool:motif','input','{}');store.setUserWithReceipt(field,'{ "unfinished":');const originalStored=values.get(field.storageKey),sourceCommands=commandProp?Function('workspaceCommands','return ('+app.slice(commandProp.value.expression.start,commandProp.value.expression.end)+');')(commands):undefined;
 const statusProps={actionStatus:createActionStatus(()=>identity),statusIdentity:identity,viewDirty:{current:false},online:true,syncPaused:false,canToggleSync:false,genome:'custom',chrom:'SIMULATED-status',sequenceLength:8},timing=createNavigationViewTiming({source:'custom-working',isCurrent:()=>true});
 try{await mountedChrome('WorkspaceStatusDialog',{statusProps,timing,commands:sourceCommands,onClose(){}},async({env})=>{
  assert.equal(commands.resolve('recovery.open').enabled,true,'same original read-only registry permits recovery inspection');const button=env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)==='Retained recovery data');assert.ok(button,'actual retained-input collector produces original badge');
  if(action==='availability')assert.equal(button.props['aria-disabled'],false,'status dialog must retain the same original connected recovery command');
  else{assert.doesNotThrow(()=>button.props.onClick(),'an ordinary activated command must not dereference an absent delegate');assert.deepEqual(calls,['recovery.open']);context.ownerToken={};const result=button.props.onClick();assert.equal(result.executed,false,'retired original registry owner still rejects dispatch');assert.deepEqual(calls,['recovery.open']);}
  assert.equal(store.value(field),'{ "unfinished":');assert.equal(values.get(field.storageKey),originalStored,'dialog and command preserve original private bytes');assert.equal(context.canEdit,false,'recovery inspection cannot grant editing permission');
 },{components:['RecoveryOverviewProvider'],wrap:(Dialog,props,env)=>React.createElement(env.components.RecoveryOverviewProvider,{identity,scope:{owner:{},isCurrent:()=>true},events:[],conflicts:[],savedCopy:copy},React.createElement(Dialog,props))});}finally{timing.dispose();actor.retire();if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});
