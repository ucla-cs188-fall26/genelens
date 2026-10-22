import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useRef,useState,useLayoutEffect,useMemo} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {useWorkspaceCommands} from '../src/use-workspace-commands.js';
import {createWorkspaceMenuCommandHandlers,bindWorkspaceMenuCommands} from '../shared/workspace-menu-commands.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),{parse}=createRequire(import.meta.url)('@babel/parser'),nodes=[];
function visit(node){if(!node||typeof node!=='object')return;if(node.type)nodes.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}
visit(parse(source,{sourceType:'module',plugins:['jsx']}));
const declaration=name=>{const matches=nodes.filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name===name));assert.equal(matches.length,1);return matches[0];};
const start=declaration('commandGeneration').start,end=declaration('boundMenuCommands').end;assert.ok(start>0&&end>start);
const body=['scientificDestinationEpoch','scientificTaskOwner','shownPanel','toolOpen'].map(name=>{const node=declaration(name);return source.slice(node.start,node.end);}).join('\n')+'\n'+source.slice(start,end),ids=['models.pretrained','models.train','models.generate','protein.existing','protein.similarity','protein.predict'];
const drawer=nodes.find(node=>node.type==='JSXOpeningElement'&&node.name.name==='ScientificToolDrawer'),closeNode=drawer.attributes.find(item=>item.name?.name==='onClose').value.expression,closeSource=source.slice(closeNode.start,closeNode.end);
async function mounted(run,{historical=false,savedPanel='explore'}={}){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let current;
 const calls=[],environment={useRef,useState,useLayoutEffect,useWorkspaceCommands,createWorkspaceMenuCommandHandlers,bindWorkspaceMenuCommands,menuCallbacks:{},tools:[],researchProjects:[],user:{id:'actor-A'},work:{id:'workspace-A',owner:'actor-A'},workRef:{current:{id:'workspace-A'}},statusIdentity:{current:{userId:'actor-A'}},loadGeneration:{current:4},committedDraftAcceptance:{current:{historyIndex:historical?3:null}},historyIndex:historical?3:null,authIdentity:{current:{phase:'verified'}},authPhase:'verified',readOnlyProject:historical,navigationPreview:null,busy:false,modal:'commands',setModal:value=>calls.push(['modal',value]),setPanel:value=>calls.push(['panel',value]),setMenuOpen:value=>calls.push(['menu',value]),setContextMenu:value=>calls.push(['context',value]),setNotice:value=>calls.push(['notice',value]),setDockOpen:value=>calls.push(['dock',value]),setAuthMode:value=>calls.push(['auth',value]),setCommandDesignKind:()=>{throw Error('unrelated scientific form change');},setCommandResearchKind:()=>{throw Error('unrelated scientific form change');},activatePanel:()=>{throw Error('generic panel activation would leave historical replay');},share:()=>{throw Error('no sharing from task focus');},capture:value=>{current=value;}};
 Object.assign(environment,{useMemo,panel:'explore',state:{view:{panel:savedPanel}},layout:'studio',dockOpen:false,propertiesOpen:false,menuOpen:false,activeStrand:'+',shownView:{theme:'dark',reducedMotion:false},automationOpen:false,action:async(...args)=>calls.push(['action',...args])});
 const Component=Function('environment',`return function View(){with(environment){${body};useLayoutEffect(()=>capture({commands:workspaceCommands,request:scientificDestinationRequest,retire:retireScientificDestination,shownPanel,toolOpen,close:${closeSource}}));return null;}};`)(environment);
 const canvas={width:20,height:20},root=createRoot(canvas),render=async()=>act(async()=>root.render(React.createElement(Component)));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();await run({get current(){return current;},environment,calls,render,unmount:async()=>act(async()=>root.unmount())});}
 finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}
for(const id of ids)test(`actual App ${id} handler opens only its historical task and owned focus request`,()=>mounted(async f=>{
 const before=structuredClone({work:f.environment.work,historyIndex:f.environment.historyIndex});let outcome;await act(async()=>{outcome=f.current.commands.invoke(id);});assert.equal(outcome.executed,true);
 assert.equal(f.current.request.id,id);assert.equal(typeof f.current.request.token,'object');assert.equal(f.current.request.isCurrent(),true);
 assert.equal(f.current.shownPanel,id.startsWith('models.')?'training':'alphafold');assert.equal(f.current.toolOpen,true,'actual historical shownPanel must open the real Drawer');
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
 const drawers=nodes.filter(node=>node.type==='JSXOpeningElement'&&node.name.name==='ScientificToolDrawer');assert.equal(drawers.length,1);
 const attribute=name=>drawers[0].attributes.find(item=>item.name?.name===name).value.expression;
 assert.equal(attribute('destinationRequest').name,'scientificDestinationRequest');
 assert.equal(attribute('open').name,'toolOpen');assert.equal(attribute('shownPanel').name,'shownPanel');
 const close=attribute('onClose').body.body;assert.equal(close[0].expression.callee.name,'retireScientificDestination');assert.equal(close[1].expression.callee.name,'showScientificTaskPanel');assert.equal(close[1].expression.arguments[0].value,'explore');
 const activation=nodes.find(node=>node.type==='FunctionDeclaration'&&node.id.name==='activatePanel');assert.equal(activation.body.body[0].expression.callee.name,'retireScientificDestination');
});
test('actual close hides historical saved tool panel without changing replay or stored panel',()=>mounted(async f=>{
 assert.equal(f.current.shownPanel,'training');assert.equal(f.current.toolOpen,true);
 await act(async()=>{f.current.commands.invoke('protein.predict');});const request=f.current.request;assert.equal(f.current.shownPanel,'alphafold');
 await act(async()=>f.current.close());assert.equal(request.isCurrent(),false);assert.equal(f.current.request,null);assert.equal(f.current.shownPanel,'explore');assert.equal(f.current.toolOpen,false);
 assert.equal(f.environment.historyIndex,3);assert.equal(f.environment.state.view.panel,'training');
 f.environment.authIdentity.current={phase:'verified'};await f.render();assert.equal(f.current.shownPanel,'training','retired local override must not affect the next owner');
},{historical:true,savedPanel:'training'}));
