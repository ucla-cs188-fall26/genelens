import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {useRetainedWorkspaceUndo} from '../src/use-retained-workspace-undo.js';
import * as recoveryJournal from '../src/recovery-journal.js';
import {api} from '../src/api.js';
import {initialState,applyAction,inverseAction} from '../shared/model.js';
import {createWorkspaceRevisionCommands} from '../src/workspace-revision-commands.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),nodes=[];
function walk(node){if(!node||typeof node!=='object')return;if(node.type)nodes.push(node);for(const child of Object.values(node))if(Array.isArray(child))child.forEach(walk);else if(child&&typeof child==='object')walk(child);}
walk(createRequire(import.meta.url)('@babel/parser').parse(source,{sourceType:'module',plugins:['jsx']}));
const declarations=['undoSourceEvent','undoLifetime','retainedUndo'].map(name=>{const matches=nodes.filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name===name));assert.equal(matches.length,1);return source.slice(matches[0].start,matches[0].end);}).join('\n');

test('actual App adapter retains target, reconciles original ACK, and retires auth/source/ABA callbacks',async()=>{
 const names=['IS_REACT_ACT_ENVIRONMENT','localStorage','navigator','fetch'],previous=new Map(names.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 const values=new Map(),requests=[],notices=[];let capture;
 const initial=initialState(),load={id:'load-A',userId:'actor',revision:1,type:'load',payload:{genome:'custom',chrom:'source',start:0,sequence:'AACG',source:'SIMULATED'}};
 const loaded=applyAction(initial,load),edit={id:'target',userId:'actor',revision:2,type:'edit',payload:{start:0,end:1,sequence:'T',transactionId:'typing'},inverse:inverseAction(loaded,{type:'edit',payload:{start:0,end:1,sequence:'T'}})};
 const work={id:'work',owner:'actor',initial,events:[load],revision:1,state:loaded};
 const env={useMemo,useRetainedWorkspaceUndo,api,recoveryJournal,work,user:{id:'actor'},authIdentity:{current:{phase:'verified',userId:'actor'}},loadGeneration:{current:1},historyIndex:null,readOnlyProject:false,workRef:{current:work},statusIdentity:{current:{userId:'actor'}},committedDraftAcceptance:{current:{historyIndex:null}},draftPending:true,canDispatchWorkspaceRecovery:()=>true,isSyncPaused:()=>false,setNotice:message=>notices.push(message),setRecoveryCount(){},accept:workspace=>{env.workRef.current=workspace;env.work=workspace;},capture:value=>{capture=value;},useLayoutEffect};
 for(const [key,value]of Object.entries({IS_REACT_ACT_ENVIRONMENT:true,navigator:{onLine:true},localStorage:{get length(){return values.size;},key:index=>[...values.keys()][index],getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)},fetch:async(url,options)=>{const body=JSON.parse(options.body);requests.push({url,body});assert.equal(url,'/api/workspaces/work/undo');return {ok:true,json:async()=>({event:{id:body.id,userId:'actor',undoOf:'target',retainedUndo:{schema:'biolens-undo-intent/1',request:{revision:body.revision,redo:body.redo,payload:body.payload}}}})};}}))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
 const View=Function('env',`return function View(){with(env){${declarations};useLayoutEffect(()=>capture(retainedUndo));return null;}}`)(env);
 const root=createRoot({width:20,height:20}),render=async()=>act(async()=>{root.render(React.createElement(React.StrictMode,null,React.createElement(View)));await new Promise(resolve=>setImmediate(resolve));});
 try{
  await root.configure({gl:{render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();
  capture.registerUndoTargetProvider(()=>({targetOperationIds:['target'],transactionId:'typing',baselineRevision:1,display:{strand:'-',selection:{start:0,end:1}}}),{});
  const globalCommands=createWorkspaceRevisionCommands({...env,bookmarkNameIntent:{current:0},retainedUndo:capture,isCurrentInteraction:()=>true});
  await act(async()=>{assert.equal(globalCommands.undo().status,'waiting-for-target');assert.equal(capture.request().count,2);await new Promise(resolve=>setImmediate(resolve));});
  assert.equal(requests.length,0);assert.equal(recoveryJournal.list({workspaceId:'work',userId:'actor'}).length,1);assert.ok(notices.some(message=>/2 presses coalesced/.test(message)));
  env.work={...work,events:[load,edit],revision:2,state:applyAction(loaded,edit)};env.workRef.current=env.work;env.draftPending=false;await render();
  assert.equal(requests.length,1);assert.deepEqual(requests[0].body.payload.targetOperationIds,['target']);assert.equal(requests[0].body.payload.display.strand,'-');assert.equal(recoveryJournal.list({workspaceId:'work',userId:'actor'}).length,0);
  const old=capture.request;env.authIdentity.current={phase:'pending',userId:null};assert.equal(old().status,'unavailable');await render();env.authIdentity.current={phase:'verified',userId:'actor'};await render();assert.equal(old().status,'unavailable','verified ABA must not revive old controller');
  const beforeSource=capture.request;env.work={...env.work,events:[...env.work.events,{...load,id:'load-B',revision:3}],revision:3};env.workRef.current=env.work;assert.equal(beforeSource().status,'unavailable','synchronous canonical load retires old source even before React commit');await render();assert.equal(beforeSource().status,'unavailable');
  await act(async()=>root.unmount());assert.equal(capture.request().status,'unavailable');assert.equal(requests.length,1);
  for(const name of ['WorkspaceSequenceLens','WorkspaceSequenceDock']){const element=nodes.find(node=>node.type==='JSXOpeningElement'&&node.name.name===name);assert.ok(element.attributes.some(attribute=>attribute.name?.name==='registerUndoTargetProvider'&&source.slice(attribute.value.expression.start,attribute.value.expression.end)==='retainedUndo.registerUndoTargetProvider'));}
  assert.match(source,/readUndoDispatchers:\(\)=>retainedUndo\.readDispatchers\(\)/);
  const revisionFactory=nodes.find(node=>node.type==='CallExpression'&&node.callee.name==='createWorkspaceRevisionCommands'&&node.arguments[0]?.type==='ObjectExpression');assert.ok(revisionFactory.arguments[0].properties.some(property=>property.key.name==='retainedUndo'));
 }finally{try{await act(async()=>root.unmount());}catch{}for(const [key,descriptor]of previous){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}
});
