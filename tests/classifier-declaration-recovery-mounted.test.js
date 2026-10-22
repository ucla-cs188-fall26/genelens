// Actual panel/hooks/fields and metadata request boundary; child tool UIs inert.
// No Python/inference, provider request, genotype preparation or policy grant.
import test from 'node:test';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState} from '../shared/model.js';
import {ancestryClassifierMetadata} from '../server/ancestry-classifier.js';
const require=createRequire(import.meta.url);let serial=0;
const text=x=>typeof x==='string'||typeof x==='number'?String(x):Array.isArray(x)?x.map(text).join(''):text(x?.children||[]),nodes=x=>!x||typeof x!=='object'?[]:[x,...(x.children||[]).flatMap(nodes)];
async function mounted(run){
 const actorScope=createVerifiedToolActor("classifier-fixture");
 const keys=['window','localStorage','IS_REACT_ACT_ENVIRONMENT','__classifierRead'],prior=Object.fromEntries(keys.map(key=>[key,globalThis[key]])),storage=new Map(),reads=[],calls=[],errors=[];let root;
 globalThis.window=new EventTarget();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const services={api:(path,body)=>{calls.push({path,body});if(path==='/ancestry/classifier')return new Promise((resolve,reject)=>reads.push({resolve,reject}));return Promise.resolve([]);},download(){},useWorkspaceJobs:()=>({jobs:[],runs:[]}),workspaceJobs:{ensure(){},async refresh(){}}};globalThis.__classifierRead=services;
 let props={state:{...initialState(),genome:'custom',chrom:'SIMULATED',start:0,end:4,sequence:'ACGT',reference:'ACGT'},workspaceId:'classifier-read-'+(++serial),selection:null,onError:error=>errors.push(error),onRecord(){}};
 try{
  const url=new URL('../src/OptimizationPanel.jsx',import.meta.url);let source=await readFile(url,'utf8');
  source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
   if(path.endsWith('.jsx'))return `const ${binding}=()=>null;`;
   if(path==='./api.js')return 'const {api,download}=globalThis.__classifierRead;';
   if(path==='./use-workspace-jobs.js')return 'const {useWorkspaceJobs,workspaceJobs}=globalThis.__classifierRead;';
   return `import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`;
  });
  source+='\nconst owner=globalThis.__classifierRead;function capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}export function Mounted(props){owner.tree=OptimizationPanel(props);return null;}';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#classifier-read-'+serial);
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Mounted,props)));};await render({});
  const find=predicate=>nodes(services.tree).find(predicate),button=name=>find(node=>node.type==='button'&&text(node).replace(/\s+/g,' ').trim()===name);
  await act(async()=>button('Genetic ancestry classifier').props.onClick());assert.equal(reads.length,1);
  await run({reads,calls,errors,render,unmount:async()=>{await act(async()=>root.unmount());root=null;},props:()=>props,find,button,text:()=>text(services.tree),settle:async(index,value,reject=false)=>act(async()=>reads[index][reject?'reject':'resolve'](value))});
 }finally{try{for(const read of reads)read.reject(Error('fixture retired'));if(root)await act(async()=>root.unmount());}finally{actorScope.retire();for(const key of keys)if(prior[key]===undefined)delete globalThis[key];else globalThis[key]=prior[key];}}
}
test('classifier declaration failure can retry the same metadata without editing input or submitting inference',()=>mounted(async f=>{
 const state=structuredClone(f.props().state);assert.match(f.text(),/Loading declared classifier metadata/);await f.settle(0,new Error('SIMULATED classifier declaration temporarily offline'),true);assert.match(f.text(),/Classifier unavailable/);
 const editor=()=>f.find(node=>node.type==='textarea'&&node.props.id==='solver-input'),draft=JSON.stringify({schema:'biolens-ancestry-classifier-input/1',sample:'explicit draft retained',assembly:'hg19',genotypes:[]});
 await act(async()=>editor().props.onChange({target:{value:draft}}));const policy=()=>f.find(node=>typeof node.type==='function'&&node.props.action==='optimization'),beforePolicy=structuredClone(policy().props.input);
 const retry=f.button('Retry classifier metadata');assert.ok(retry,'same-source explicit metadata recovery');assert.equal(Boolean(retry.props.disabled),false);await act(async()=>{retry.props.onClick();});assert.equal(f.reads.length,2);assert.equal(editor().props.value,draft);
 const metadata=await ancestryClassifierMetadata();await f.settle(1,metadata);assert.ok(f.text().includes(`${metadata.model.id} v${metadata.model.version}`));assert.ok(f.text().includes('23770 declared GRCh37 markers'));assert.equal(editor().props.value,draft);assert.deepEqual(policy().props.input,beforePolicy);assert.equal(f.button('Run optimization').props.disabled,true,'empty genotypes remain scientifically ineligible');assert.deepEqual(f.props().state,state);assert.ok(f.calls.every(call=>call.body===undefined));
}));
test('leaving classifier task retires a late failed metadata read without live replay requests',()=>mounted(async f=>{
 await f.render({readOnly:true,replayRevision:0});await f.settle(0,new Error('late live read'),true);assert.equal(f.reads.length,1);assert.doesNotMatch(f.text(),/late live read/);assert.equal(f.button('Retry classifier metadata'),undefined);assert.ok(f.calls.every(call=>call.body===undefined));
}));
test('classifier retry is single-use and retired controls cannot restart a newer failed read',()=>mounted(async f=>{
 await f.settle(0,new Error('first failure'),true);const old=f.button('Retry classifier metadata');assert.ok(old);
 await act(async()=>{old.props.onClick();old.props.onClick();});assert.equal(f.reads.length,2);
 await f.settle(1,new Error('second failure'),true);await act(async()=>old.props.onClick());assert.equal(f.reads.length,2,'old failure control owns only its original attempt');
 const current=f.button('Retry classifier metadata');await f.unmount();await act(async()=>current.props.onClick());assert.equal(f.reads.length,2);assert.ok(f.calls.every(call=>call.body===undefined));
}));
test('same-kind workspace ABA retires old metadata success and failure without losing saved manual input',()=>mounted(async f=>{
 const a=f.props().workspaceId,draft=JSON.stringify({schema:'biolens-ancestry-classifier-input/1',sample:'retained A',assembly:'hg19',genotypes:[]});
 await act(async()=>f.find(node=>node.props.id==='solver-input').props.onChange({target:{value:draft}}));
 await f.render({workspaceId:a+'-B'});await act(async()=>f.button('Genetic ancestry classifier').props.onClick());assert.equal(f.reads.length,2);
 await f.render({workspaceId:a});assert.equal(f.reads.length,3,'same stored classifier task needs current workspace read owner');assert.equal(f.find(node=>node.props.id==='solver-input').props.value,draft);
 const metadata=await ancestryClassifierMetadata();await f.settle(1,metadata);assert.match(f.text(),/Loading declared classifier metadata/);await f.settle(0,new Error('late A original'),true);assert.doesNotMatch(f.text(),/late A original/);
 await f.settle(2,metadata);assert.ok(f.text().includes(metadata.model.id));assert.equal(f.find(node=>node.props.id==='solver-input').props.value,draft);assert.ok(f.calls.every(call=>call.body===undefined));
}));
