import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {mountedProviderUI} from './helpers/provider-ui-mounted.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
const deferred=()=>{let reject;return {promise:new Promise((_,no)=>{reject=no;}),reject:error=>reject(error)};};
for(const panel of ['TrainingPanel','AlphaFoldPanel'])for(const boundary of ['old-entry','pending-error'])test(`actual ${panel} local file import refuses ${boundary} after actor replacement`,async()=>{
 const actor='file-actor-'+panel+'-'+boundary,errors=[];let reads=0;
 const previousWindow=globalThis.window;globalThis.window=new EventTarget();
 const work={id:actor,state:initialState(),structureEvidence:[]};
 try{await mountedProviderUI(panel+'.jsx',{actorId:actor,userId:actor,work,readOnly:false,mutationsAllowed:false,onError:error=>errors.push(error),onCreate(){}},{realWorkspaceFields:true,api:async()=>[],download(){},workspaceJobs:{ensure(){},async refresh(){}},useWorkspaceJobs:()=>({models:[],computations:[],jobs:[],similarity:[]})},async f=>{
  const file=f.find(node=>node.type==='input'&&node.props.type==='file');assert.ok(file,'Actual ordinary file-import control');
  const prior=file.props.onChange,pending=deferred(),event={target:{files:[{size:10,text(){reads++;return boundary==='old-entry'?Promise.resolve('{}'):pending.promise;}}]}};
  let reading;if(boundary==='pending-error')reading=prior(event);
  await f.act(async()=>activateWorkspaceFieldActor(actor+'-replacement'));
  if(boundary==='old-entry'){await f.act(async()=>prior(event));assert.equal(reads,0,'Retired account entry must not read a new file.');}
  else{pending.reject(Error('retired account file failed'));await f.act(async()=>reading);assert.deepEqual(errors,[],'Retired account errors must not reach the replacement surface.');}
 });}finally{if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;}
});
for(const panel of ['TrainingPanel','AlphaFoldPanel'])test(`actual ${panel} current viewer-local import retains supplied raw bytes`,async()=>{
 const actor='file-positive-'+panel,previousWindow=globalThis.window;globalThis.window=new EventTarget();
 const raw=panel==='TrainingPanel'?'{ "pairs":[], "opaque":900719925474099312345, "duplicate":1, "duplicate":2 }':'>supplied\nACGT\n';
 try{await mountedProviderUI(panel+'.jsx',{actorId:actor,userId:actor,work:{id:actor,state:initialState(),structureEvidence:[]},readOnly:false,mutationsAllowed:false,onError:error=>assert.fail(error),onCreate(){}},{realWorkspaceFields:true,api:async()=>[],download(){},workspaceJobs:{ensure(){},async refresh(){}},useWorkspaceJobs:()=>({models:[],computations:[],jobs:[],similarity:[]})},async f=>{
  await f.act(async()=>f.find(node=>node.type==='input'&&node.props.type==='file').props.onChange({target:{files:[{size:raw.length,text:async()=>raw}]}}));
  assert.ok(f.find(node=>node.type==='textarea'&&node.props.value===raw),'Current local authoring retains exact unknown/large/duplicate/FASTA text bytes.');
 });}finally{if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;}
});
