import test from 'node:test';
import assert from 'node:assert/strict';
import React,{useInsertionEffect,useMemo,useRef} from 'react';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {useEditorDraftAcceptance} from '../src/workspace-editor-controller.js';
import {useRecoveryOverview} from '../src/recovery-overview-context.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {createSavedRegionCopyOriginal} from '../src/saved-region-copy-original.js';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
import {workspaceHasMember} from '../shared/workspace-membership.js';
import {initialState,applyAction} from '../shared/model.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']});let declaration;
function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id?.name==='recoveryReadScope')declaration=node;for(const [key,value]of Object.entries(node))if(!['loc','start','end'].includes(key)){if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}}
visit(ast);assert.ok(declaration);const originalScope=Function('env','with(env){return ('+source.slice(declaration.init.start,declaration.init.end)+');}');
for(const [initialHistory,nextHistory] of [[null,1],[1,null]])test('actual parent editor commit and child recovery readiness '+initialHistory+' -> '+nextHistory,async()=>{
 const previous=globalThis.localStorage,values=new Map();globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index]??null,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 const identity={userId:'commit-order-'+String(initialHistory),workspaceId:'recovery-order-'+String(initialHistory)},actor=createVerifiedToolActor(identity.userId),load={id:'load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-order',start:100,sequence:'AACCGGTT',tracks:[]}},view={id:'view',type:'view',payload:{panel:'history'}},state=[load,view].reduce(applyAction,initialState()),work={id:identity.workspaceId,owner:identity.userId,members:[identity.userId],roles:{[identity.userId]:'owner'},revision:2,events:[load,view],state,conflicts:[]},workRef={current:work},session={phase:'verified',userId:identity.userId},authIdentity={current:session},statusIdentity={current:{userId:identity.userId}},loadGeneration={current:1},copy=createSavedRegionCopyOriginal({store:workspaceFieldStore,actor:identity.userId,workspaceId:identity.workspaceId});let overview,committed;
 function Probe(){overview=useRecoveryOverview();return null;}
 function Parent({Provider,historyIndex,includeCollector}){
  const {committedDraftAcceptance}=useEditorDraftAcceptance({work,historyIndex,workRef,automaticPublisher:{},setLocalDraft(){assert.fail('inventory read cannot write an editor draft');}});committed=committedDraftAcceptance;
  const owner=useMemo(()=>({}),[historyIndex]),committedOwner=useRef(null),guard=useMemo(()=>createSettingsSourceGuard(work),[owner]);useInsertionEffect(()=>{committedOwner.current=owner;return()=>{if(committedOwner.current===owner)committedOwner.current=null;};},[owner]);
  const scope=originalScope({recoveryReadOwner:owner,committedRecoveryReadOwner:committedOwner,recoveryReadActor:identity.userId,recoveryReadWorkspace:work.id,authPhase:'verified',authIdentity,recoveryReadSession:session,statusIdentity,workRef,workspaceHasMember,loadGeneration,recoveryReadGeneration:1,committedDraftAcceptance,historyIndex,recoveryReadSourceGuard:guard});
  return includeCollector?React.createElement(Provider,{identity,scope,events:work.events,conflicts:work.conflicts,savedCopy:copy,readCurrentWork:()=>workRef.current},React.createElement(Probe)):null;
 }
 try{await mountedChrome('RecoveryOverviewProvider',{historyIndex:initialHistory,includeCollector:false},async ui=>{
  // Mirror App's editor hook boot before its authenticated workspace collector.
  await ui.render({includeCollector:true});assert.equal(committed.current.historyIndex,initialHistory);assert.equal(overview.snapshot.status,'ready');const phases=[];
  await ui.render({historyIndex:nextHistory});phases.push({phase:'transition',committedHistory:committed.current.historyIndex,status:overview.snapshot.status});await ui.render({unrelatedTick:1});phases.push({phase:'settled unrelated render',committedHistory:committed.current.historyIndex,status:overview.snapshot.status});
  assert.deepEqual(phases,[{phase:'transition',committedHistory:nextHistory,status:'ready'},{phase:'settled unrelated render',committedHistory:nextHistory,status:'ready'}]);
 },{wrap:(Provider,props)=>React.createElement(Parent,{Provider,...props})});}finally{actor.retire();if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});
