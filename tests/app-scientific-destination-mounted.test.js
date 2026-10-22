import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useRef,useState,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {useWorkspaceCommands} from '../src/use-workspace-commands.js';
import {createWorkspaceMenuCommandHandlers,bindWorkspaceMenuCommands} from '../shared/workspace-menu-commands.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),start=source.indexOf('  const commandGeneration='),end=source.indexOf('  if (!work)',start);assert.ok(start>0&&end>start);
const body=source.slice(start,end),ids=['models.pretrained','models.train','models.generate','protein.existing','protein.similarity','protein.predict'];
async function mounted(run,{historical=false}={}){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let current;
 const calls=[],environment={useRef,useState,useLayoutEffect,useWorkspaceCommands,createWorkspaceMenuCommandHandlers,bindWorkspaceMenuCommands,menuCallbacks:{},tools:[],researchProjects:[],user:{id:'actor-A'},work:{id:'workspace-A',owner:'actor-A'},workRef:{current:{id:'workspace-A'}},statusIdentity:{current:{userId:'actor-A'}},loadGeneration:{current:4},committedDraftAcceptance:{current:{historyIndex:historical?3:null}},historyIndex:historical?3:null,authIdentity:{current:{phase:'verified'}},authPhase:'verified',readOnlyProject:historical,navigationPreview:null,busy:false,modal:'commands',setModal:value=>calls.push(['modal',value]),setPanel:value=>calls.push(['panel',value]),setMenuOpen:value=>calls.push(['menu',value]),setContextMenu:value=>calls.push(['context',value]),setNotice:value=>calls.push(['notice',value]),setDockOpen:value=>calls.push(['dock',value]),setAuthMode:value=>calls.push(['auth',value]),setCommandDesignKind:()=>{throw Error('unrelated scientific form change');},setCommandResearchKind:()=>{throw Error('unrelated scientific form change');},activatePanel:()=>{throw Error('generic panel activation would leave historical replay');},share:()=>{throw Error('no sharing from task focus');},capture:value=>{current=value;}};
 const Component=Function('environment',`return function View(){with(environment){${body};useLayoutEffect(()=>capture({commands:workspaceCommands,request:typeof scientificDestinationRequest==='undefined'?null:scientificDestinationRequest,retire:typeof retireScientificDestination==='undefined'?null:retireScientificDestination}));return null;}};`)(environment);
 const canvas={width:20,height:20},root=createRoot(canvas),render=async()=>act(async()=>root.render(React.createElement(Component)));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();await run({get current(){return current;},environment,calls,render,unmount:async()=>act(async()=>root.unmount())});}
 finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}
for(const id of ids)test(`actual App ${id} handler opens only its historical task and owned focus request`,()=>mounted(async f=>{
 const before=structuredClone({work:f.environment.work,historyIndex:f.environment.historyIndex});let outcome;await act(async()=>{outcome=f.current.commands.invoke(id);});assert.equal(outcome.executed,true);
 assert.equal(f.current.request.id,id);assert.equal(typeof f.current.request.token,'object');assert.equal(f.current.request.isCurrent(),true);
 assert.deepEqual(f.calls.filter(item=>item[0]==='panel'),[['panel',id.startsWith('models.')?'training':'alphafold']]);
 assert.ok(f.calls.some(item=>item[0]==='menu'&&item[1]===false));assert.ok(f.calls.some(item=>item[0]==='context'&&item[1]===null));
 assert.deepEqual({work:f.environment.work,historyIndex:f.environment.historyIndex},before,'task inspection does not exit replay or rewrite form/history');
},{historical:true}));
test('actual App command replacement, close, auth ABA and unmount retire original focus intent',()=>mounted(async f=>{
 await act(async()=>{f.current.commands.invoke(ids[0]);});const original=f.current.request;
 await act(async()=>{f.current.commands.invoke(ids[1]);});assert.equal(original.isCurrent(),false);assert.notEqual(f.current.request.token,original.token);
 const second=f.current.request;await act(async()=>{f.current.commands.invoke('view.dock');});assert.equal(second.isCurrent(),false);assert.equal(f.current.request,null);
 await act(async()=>{f.current.commands.invoke(ids[2]);});const closed=f.current.request;assert.equal(typeof f.current.retire,'function');await act(async()=>f.current.retire());assert.equal(closed.isCurrent(),false);
 await act(async()=>{f.current.commands.invoke(ids[3]);});const actorRequest=f.current.request,session=f.environment.authIdentity.current;f.environment.authIdentity.current={phase:'verified'};assert.equal(actorRequest.isCurrent(),false,'same-account new auth lifetime must retire synchronously');await f.render();f.environment.authIdentity.current=session;await f.render();assert.equal(actorRequest.isCurrent(),false,'ABA cannot revive request');
 await act(async()=>{f.current.commands.invoke(ids[4]);});const unmounted=f.current.request;await f.unmount();assert.equal(unmounted.isCurrent(),false);
}));
test('actual Drawer receives request and close retires it before old close semantics',()=>{
 assert.match(source,/<ScientificToolDrawer[\s\S]*?destinationRequest=\{scientificDestinationRequest\}/);
 assert.match(source,/onClose=\{\(\) => \{ retireScientificDestination\(\); setPanel\("explore"\)/);
 assert.match(source,/function activatePanel\(id\) \{\s*retireScientificDestination\(\);/);
});
