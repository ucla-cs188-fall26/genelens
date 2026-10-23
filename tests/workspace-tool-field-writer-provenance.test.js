import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState} from 'react';
import {createRoot} from '@react-three/fiber';
import * as fields from '../src/use-workspace-field.js';
import {useAnalysisBinding} from '../src/use-analysis-binding.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {acquireToolField} from '../shared/tool-field-scope.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
let serial=0;
async function fixture(run,{generic=false,abandon=false}={}){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const actor=createVerifiedToolActor('writer-proof'),workspace='writer-proof-'+(++serial),owner={},sourceContext={sequenceRevision:'SIMULATED-r1'},originalSet=workspaceFieldStore.set;let value,root,sets=0;
 workspaceFieldStore.set=(...args)=>{sets++;return originalSet(...args);};
 function Probe(){const [input,setInput]=generic?useState('{"step":5}'):fields.useWorkspaceToolField(workspace,'optimization','primer','input','{"step":5}');const binding=useAnalysisBinding({workspaceId:workspace,kind:'primer',state:{sequence:'',genome:'custom',chrom:'SIMULATED'},selection:null,input,setInput,primerPresentation:{writer:setInput,owner,sourceContext}});value={input,setInput,binding};if(abandon)throw new Promise(()=>{});return null;}
 try{const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});const render=async()=>act(async()=>root.render(React.createElement(React.Suspense,{fallback:null},React.createElement(Probe))));await render();await run({get value(){return value;},actor,workspace,get sets(){return sets;},render,act});}
 finally{if(root)await act(async()=>root.unmount());workspaceFieldStore.set=originalSet;actor.retire();if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
test('unbranded generic React writer passed twice remains ordinary input, never receipt authority',()=>fixture(async f=>{
 const token={};await f.act(async()=>f.value.binding.edit('{"step":7}',false,{primerEditToken:token}));assert.equal(f.value.input,'{"step":7}');assert.equal(f.value.binding.readPrimerPresentationReceipt(f.value.input),null);
},{generic:true}));
test('actual tool writer provenance matches only exact entry and remains stable without invocation',()=>fixture(async f=>{
 assert.equal(typeof fields.workspaceToolFieldWriterMatches,'function');const writer=f.value.setInput,entry=acquireToolField(workspaceFieldStore,f.workspace,'optimization','primer','input','').entry,foreign=acquireToolField(workspaceFieldStore,f.workspace+'-foreign','optimization','primer','input','').entry,before=f.sets;
 assert.equal(fields.workspaceToolFieldWriterMatches(writer,entry),true);for(const other of [()=>{},writer.bind(null),(...args)=>writer(...args),Object.assign(()=>{},writer)])assert.equal(fields.workspaceToolFieldWriterMatches(other,entry),false);assert.equal(fields.workspaceToolFieldWriterMatches(writer,foreign),false);assert.equal(fields.workspaceToolFieldWriterMatches(writer,{...entry}),false);assert.equal(f.sets,before);await f.render();assert.equal(f.value.setInput,writer);assert.equal(f.sets,before);
 const token={};await f.act(async()=>f.value.binding.edit('{"step":7}',false,{primerEditToken:token}));assert.equal(f.value.binding.readPrimerPresentationReceipt(f.value.input)?.token,token);await f.act(async()=>f.actor.activate(null));assert.equal(fields.workspaceToolFieldWriterMatches(writer,entry),false);
}));
test('abandoned render constructs writer provenance without any input/ownership data publication',()=>fixture(async f=>{
 assert.equal(typeof f.value.setInput,'function');assert.equal(f.sets,0,'suspended uncommitted construction does not invoke writer or persist fields');
},{abandon:true}));
