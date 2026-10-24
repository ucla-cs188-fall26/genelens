import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect,useSyncExternalStore} from 'react';
import {createRoot} from '@react-three/fiber';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {createWorkspaceJobService} from '../src/workspace-jobs.js';
import {ScientificDestinationProvider} from '../src/scientific-destination-context.js';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';

const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
const text=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(text).join(''):value?.props?text(value.props.children):'';
async function fixture(run,{models=[],historical=false,post=null,computations=[]}={}){
 const id=++serial,key='__modelsChooser'+id,actorId='SIMULATED-model-actor-'+id,actor=createVerifiedToolActor(actorId),host=createMountedNativeHost(),requests=[],writes=[],errors=[],downloads=[],focuses=[],storage=new Map();
 const prior={act:globalThis.IS_REACT_ACT_ENVIRONMENT,window:globalThis.window,storage:globalThis.localStorage};
 const state=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'SIMULATED',start:0,sequence:'ACGT',source:'SIMULATED',tracks:[]}}),work={id:'SIMULATED-models-'+id,state,structureEvidence:[]},before=structuredClone(work);
 let root,Panel,request=null,onAdmitted=null;const owner={};
 function Admission({children,request}){useLayoutEffect(()=>{const callback=onAdmitted;onAdmitted=null;callback?.();},[request]);return children;}
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.window=new EventTarget();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
 const api=async(path,body)=>{requests.push({path,body});if(body!==undefined){writes.push({path,body});if(post)return post(path,body);throw Error('No computation authorized in task-choice fixture');}if(path.endsWith('/models'))return models;if(path.endsWith('/computation-policies'))return {policies:[],runs:computations};return [];};
 const service=createWorkspaceJobService({request:api,schedule:()=>({}),unschedule(){}});
 function Native({tag,...props}){useLayoutEffect(()=>{const ref=props.ref;if(!ref)return;const node=host.nodes.find(node=>node.props.ref===ref);assert.ok(node,'actual native field ref mounted');node.isConnected=true;node.disabled=props.disabled;node.focus=()=>focuses.push(node.props.id||node.props['data-scientific-destination']);const release=typeof ref==='function'?ref(node):(ref.current=node,undefined);return()=>{node.isConnected=false;if(typeof release==='function')release();else if(typeof ref==='function')ref(null);else ref.current=null;};});return host.create(tag,props);}
 const native=(type,props,...children)=>React.createElement(typeof type==='string'?Native:type,typeof type==='string'?{...props,tag:type}:props,...children);
 globalThis[key]={api,native,download:(...args)=>downloads.push(args),workspaceJobs:service,useWorkspaceJobs:workspace=>useSyncExternalStore(listener=>service.subscribe(workspace,listener),()=>service.snapshot(workspace))};
 async function compile(url){let source=await readFile(url,'utf8'),changes=[];for(const node of parse(source,{sourceType:'module',plugins:['jsx']}).program.body.filter(node=>node.type==='ImportDeclaration')){
  const path=node.source.value;let replacement;
  if(path==='lucide-react')replacement=node.specifiers.map(item=>`const ${item.local.name}=()=>null;`).join('');
  else if(path==='./api.js')replacement=`const {api,download}=globalThis[${JSON.stringify(key)}];`;
  else if(path==='./use-workspace-jobs.js')replacement=`const {workspaceJobs,useWorkspaceJobs}=globalThis[${JSON.stringify(key)}];`;
  else if(path.endsWith('.jsx')&&!['./TrainingDatasetPreview.jsx','./JobMonitoringControls.jsx','./ToolDraftStatus.jsx','./LegacyToolDraftRecovery.jsx','./RecoveredComputationRuns.jsx','./GenerationRecoveryQuarantines.jsx'].includes(path))replacement=node.specifiers.map(item=>`const ${item.local.name}=()=>null;`).join('');
  if(replacement!==undefined){changes.push({start:node.start,end:node.end,value:replacement});continue;}
  const target=path.startsWith('.')?new URL(path,url):null,href=target?(path.endsWith('.jsx')?await compile(target):target.href):pathToFileURL(require.resolve(path)).href;changes.push({start:node.source.start,end:node.source.end,value:JSON.stringify(href)});
 }for(const change of changes.sort((a,b)=>b.start-a.start))source=source.slice(0,change.start)+change.value+source.slice(change.end);source+=`\nconst native=globalThis[${JSON.stringify(key)}].native;`;return 'data:text/javascript;base64,'+Buffer.from((await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native'})).code).toString('base64');}
 try{
  Panel=(await import(await compile(new URL('../src/TrainingPanel.jsx',import.meta.url)))).default;const canvas={width:10,height:10};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  const render=async()=>act(async()=>root.render(React.createElement(Admission,{request},React.createElement(ScientificDestinationProvider,{request,owner,open:true,panel:'training'},React.createElement(Panel,{work,userId:actorId,readOnly:historical,replaySnapshot:historical?{key:'SIMULATED-past',revision:0,at:1}:null,onError:error=>errors.push(error),onCreate(){throw Error('No DNA creation authorized');}})))));
  const button=label=>host.nodes.find(node=>node.tag==='button'&&text(node.props.children).replace(/\s+/g,' ').trim()===label),field=id=>host.nodes.find(node=>node.props.id===id);
  if(computations.length)await service.refresh(work.id);
  await render();await run({snapshot:()=>service.snapshot(work.id),button,field,nodes:()=>host.nodes,requests,writes,errors,downloads,focuses,work,before,act,render,text:()=>host.nodes.map(node=>text(node.props.children)).join('\n'),arrive:async(id,current=()=>true,afterAdmission=null)=>{request={id,token:{},isCurrent:current};onAdmitted=afterAdmission;await render();},unmount:async()=>{await act(async()=>root.unmount());root=null;}});
 }finally{if(root)await act(async()=>root.unmount());service.dispose();actor.retire();delete globalThis[key];for(const [key,value]of Object.entries({IS_REACT_ACT_ENVIRONMENT:prior.act,window:prior.window,localStorage:prior.storage}))if(value===undefined)delete globalThis[key];else globalThis[key]=value;}
}

test('actual Models task choice is explicit while all original field controllers and local drafts stay mounted',()=>fixture(async f=>{
 const prompt=f.field('pretrained-prompt'),config=f.field('training-config');assert.ok(prompt);assert.ok(config);assert.equal(f.writes.length,0);
 assert.ok(f.button('Use pretrained'),'explicit task choice is missing');assert.ok(f.button('Train'));assert.ok(f.button('Generate'));
 const reads=structuredClone(f.requests);await f.act(async()=>f.button('Train').props.onClick());assert.ok(f.field('pretrained-prompt')===prompt);assert.ok(f.field('training-config')===config);assert.deepEqual(f.requests,reads);assert.deepEqual(f.work,f.before);
}));

test('actual train command keeps original field focus and identifies its selected task without new computation',()=>fixture(async f=>{
 await f.arrive('models.train');assert.deepEqual(f.focuses,['training-config']);assert.equal(f.writes.length,0);
 assert.equal(f.button('Train')?.props['aria-pressed'],true,'actual command lacks a visible selected-task state');
}));

test('actual active model blocks pretrained execution with the exact current cancellation reason',()=>fixture(async f=>{
 const run=f.button('Run pretrained model');assert.ok(run);assert.equal(run.props.disabled,true);assert.deepEqual(f.writes,[]);
 assert.ok(run.props['aria-describedby'],'disabled computation lacks its current blocking-operation reason');
 assert.match(f.text(),/SIMULATED-cancelling-run.*cancelling|cancelling.*SIMULATED-cancelling-run/);
},{models:[{id:'SIMULATED-cancelling-run',status:'cancelling',createdAt:1}]}));

test('historical Models excludes an actual cached live pretrained ledger and its live inspection/monitor actions',()=>fixture(async f=>{
 assert.equal(f.snapshot().computations.length,1,'real job service contains a live cached computation');
 assert.equal(f.snapshot().computations[0].id,'SIMULATED-live-pretrained');
 const reads=structuredClone(f.requests);assert.deepEqual(f.writes,[]);
 assert.doesNotMatch(f.text(),/SIMULATED-live-pretrained/,'historical view must not expose current pretrained ledger rows');
 assert.equal(f.button('Inspect recorded output'),undefined);
 assert.ok(f.nodes().filter(node=>node.tag==='button'&&['Stop monitoring','Resume monitoring'].includes(text(node.props.children))).every(node=>node.props.disabled===true),'only original disabled historical monitoring controls may remain');
 assert.deepEqual(f.requests,reads);assert.deepEqual(f.work,f.before);
},{historical:true,computations:[{id:'SIMULATED-live-pretrained',action:'pretrained',status:'completed',createdAt:1}]}));
