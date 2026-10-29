import test from 'node:test';
import assert from 'node:assert/strict';
import React,{useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {initialState} from '../shared/model.js';
import {tools} from '../shared/examples.js';
import {researchProjects} from '../shared/research-examples.js';
import {historicalPanelScope} from '../shared/historical-tool-snapshot.js';
import {useWorkspaceField} from '../src/use-workspace-field.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {mountedProviderUI} from './helpers/provider-ui-mounted.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),declarations=new Map(),loops=[];
function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'){const name=node.id.type==='Identifier'?node.id.name:node.id.elements?.[0]?.name;if(name)declarations.set(name,node);}if(node.type==='ForOfStatement'&&/setCommand(?:Design|Research)Kind/.test(source.slice(node.start,node.end)))loops.push(node);for(const [key,value]of Object.entries(node))if(key!=='loc'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);}visit(parse(source,{sourceType:'module',plugins:['jsx']}));
const body=['commandAnalysisState','commandDesignKind','commandResearchKind'].map(name=>'const '+source.slice(declarations.get(name).start,declarations.get(name).end)+';').join('\n')+'\nconst commandHandlers={};\n'+loops.map(node=>source.slice(node.start,node.end)).join('\n')+'\nreturn commandHandlers;';
const commands=Function('useWorkspaceField','historicalPanelScope','tools','researchProjects','historyIndex','work','state','openPreparationPanel',body);
for(const [file,panel,kind,draftKind,collection,prefix] of [['OptimizationPanel.jsx','optimization','codon','crispr','analyses','design'],['ResearchPanel.jsx','research','tissue','rare','researchRuns','research']])test(file+' current mode strip and actual same-private-kind command both return to original draft',async()=>{
 const actor='same-kind-command-'+panel,workspaceId=actor,input={sequence:'GCT',protein:'A',geneticCode:1,config:{cases:10,months:1}},result={status:'Original output',metrics:{}},manifest=finishAnalysisRun(await createAnalysisRun({module:kind,input,workspaceId,scope:'scenario'})),record={id:'saved-original',kind,input,result,manifest},state={...initialState(),[collection]:[record]},intents=[];
 await mountedProviderUI(file,{workspaceId,annotationUserId:actor,actorId:actor,state,onInputIntent:()=>intents.push('intent'),onError(){}},{realWorkspaceFields:true,api:async()=>[],useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{refresh(){}}},async f=>{
  const inspect=()=>f.find(node=>node.props?.key===record.id).props.onClick();await f.act(async()=>inspect());const before=intents.length;
  await f.act(async()=>f.find(node=>node.type==='button'&&node.props.key===kind).props.onClick());assert.equal(intents.length,before,'Current displayed mode click emits no extra input intent');assert.ok(workspaceFieldStore.inspectDeclaredField(workspaceId,panel,'recordInspection').value);
  await f.act(async()=>f.find(node=>node.type==='button'&&node.props.key===draftKind).props.onClick());assert.equal(workspaceFieldStore.inspectDeclaredField(workspaceId,panel,'kind').value,draftKind);assert.equal(workspaceFieldStore.inspectDeclaredField(workspaceId,panel,'recordInspection').value,null,'Current native original-draft mode returns before same-value setter');
  await f.act(async()=>inspect());let current;const canvas={width:20,height:20},root=createRoot(canvas),opened=[],work={id:workspaceId,state};function Host(){const handlers=commands(useWorkspaceField,historicalPanelScope,tools,researchProjects,null,work,state,value=>opened.push(value));useLayoutEffect(()=>{current=handlers;});return null;}
  try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await f.act(async()=>root.render(React.createElement(Host)));await f.act(async()=>current[prefix+'.'+draftKind]());assert.equal(workspaceFieldStore.inspectDeclaredField(workspaceId,panel,'kind').value,draftKind);assert.equal(workspaceFieldStore.inspectDeclaredField(workspaceId,panel,'recordInspection').value,null,'Actual same-value command explicitly returns to current draft');assert.equal(opened.at(-1),panel==='optimization'?'analysis':'research');
   const sameManifest=finishAnalysisRun(await createAnalysisRun({module:draftKind,input,workspaceId,scope:'scenario'})),sameRecord={...record,id:'same-private-kind-record',kind:draftKind,manifest:sameManifest};
   await f.act(async()=>{workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,panel,'ownership:'+draftKind,{}),{$dataset:'user-supplied'});workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,panel+':tool:'+draftKind,'input',''),JSON.stringify(input,null,2));});await f.render({state:{...state,[collection]:[record,sameRecord]}});
   await f.act(async()=>f.find(node=>node.props?.key===sameRecord.id).props.onClick());const historyCurrent=f.find(node=>typeof node.type==='function'&&node.type.name==='RecoveredComputationRuns').props.onInspectStart();assert.equal(historyCurrent(),true);
   await f.act(async()=>current[prefix+'.'+draftKind]());assert.equal(workspaceFieldStore.inspectDeclaredField(workspaceId,panel,'recordInspection').value,null);assert.equal(historyCurrent(),false,'Explicit same-mode command retires original recovered-read intent even when displayed kind and input bytes stay identical');
  }finally{await f.act(async()=>root.unmount());}
 });
});
