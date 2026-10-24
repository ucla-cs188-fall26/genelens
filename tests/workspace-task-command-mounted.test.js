import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tools} from '../shared/examples.js';
import {researchProjects} from '../shared/research-examples.js';
import {historicalPanelScope} from '../shared/historical-tool-snapshot.js';
import {useWorkspaceField} from '../src/use-workspace-field.js';
import {activateWorkspaceFieldActor,workspaceFieldStore} from '../src/workspace-field-owner.js';

// Actual App task hooks and dispatch loops, mounted with the real actor-scoped
// store. Only panel presentation is controlled; no browser or science-run claim.
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),{parse}=createRequire(import.meta.url)('@babel/parser'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),declarations=new Map(),loops=[];
function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'){const name=node.id.type==='Identifier'?node.id.name:node.id.elements?.[0]?.name;if(name)declarations.set(name,node);}if(node.type==='ForOfStatement'&&/setCommand(?:Design|Research)Kind/.test(source.slice(node.start,node.end)))loops.push(node);for(const [key,value]of Object.entries(node))if(key!=='loc'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);}visit(ast);assert.equal(loops.length,2);
const names=['commandAnalysisState','commandDesignKind','commandResearchKind'],body=names.map(name=>{const node=declarations.get(name);assert.ok(node);return 'const '+source.slice(node.start,node.end)+';';}).join('\n')+'\nconst commandHandlers={};\n'+loops.map(node=>source.slice(node.start,node.end)).join('\n')+'\nreturn {commandHandlers,commandDesignKind,commandResearchKind};';
const actual=Function('useWorkspaceField','historicalPanelScope','tools','researchProjects','historyIndex','work','state','openPreparationPanel',body);

test('all actual 18 design and 3 research commands select retained task fields without replacing inputs/results or running science',async()=>{
 const previous={act:globalThis.IS_REACT_ACT_ENVIRONMENT,storage:globalThis.localStorage};globalThis.IS_REACT_ACT_ENVIRONMENT=true;const storage=new Map();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
 const canvas={width:20,height:20},root=createRoot(canvas),opened=[];let current,historyIndex=null;
 const state={analyses:[],researchRuns:[]},work={id:'task-command-mounted',state};
 function Host(){const value=actual(useWorkspaceField,historicalPanelScope,tools,researchProjects,historyIndex,work,state,panel=>opened.push(panel));useLayoutEffect(()=>{current=value;});return null;}
 try{
  activateWorkspaceFieldActor('task-command-actor');
  const ownedInput=workspaceFieldStore.acquire(work.id,'optimization:tool:crispr','input','{"manual":"KEEP"}'),ownedResult=workspaceFieldStore.acquire(work.id,'optimization:tool:crispr','result',{original:'KEEP'});workspaceFieldStore.set(ownedInput,'{"manual":"KEEP"}');workspaceFieldStore.set(ownedResult,{original:'KEEP'});
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Host)));
  for(const [id]of tools){await act(async()=>current.commandHandlers[`design.${id}`]());assert.equal(current.commandDesignKind,id);assert.equal(opened.at(-1),'analysis');}
  for(const [id]of researchProjects){await act(async()=>current.commandHandlers[`research.${id}`]());assert.equal(current.commandResearchKind,id);assert.equal(opened.at(-1),'research');}
  assert.equal(opened.length,21);assert.equal(workspaceFieldStore.value(ownedInput),'{"manual":"KEEP"}');assert.deepEqual(workspaceFieldStore.value(ownedResult),{original:'KEEP'});
  const liveKind=current.commandDesignKind;historyIndex=2;await act(async()=>root.render(React.createElement(Host)));await act(async()=>current.commandHandlers['design.primer']());assert.equal(current.commandDesignKind,'primer');
  historyIndex=null;await act(async()=>root.render(React.createElement(Host)));assert.equal(current.commandDesignKind,liveKind,'historical task choice does not replace live task');
  const destinations=[];function calls(node){if(!node||typeof node!=='object')return;if(node.type==='CallExpression')destinations.push(node.callee.name);for(const [key,value]of Object.entries(node))if(key!=='loc'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(calls):calls(value);}loops.forEach(calls);
  assert.deepEqual(destinations,['setCommandDesignKind','openPreparationPanel','setCommandResearchKind','openPreparationPanel'],'actual task dispatch only selects retained kind and opens presentation');
 }finally{await act(async()=>root.unmount());activateWorkspaceFieldActor(null);for(const [key,value]of Object.entries({IS_REACT_ACT_ENVIRONMENT:previous.act,localStorage:previous.storage})){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
});
