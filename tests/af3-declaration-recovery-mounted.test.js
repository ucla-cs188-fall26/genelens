// Actual panel/hooks and request boundary; captured native output, not browser DOM.
// Child tool UI and job monitoring are inert; no provider or scientific job runs.
import test from 'node:test';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
const require=createRequire(import.meta.url);let serial=0;
const text=x=>typeof x==='string'||typeof x==='number'?String(x):Array.isArray(x)?x.map(text).join(''):x?.children?text(x.children):'';
const nodes=x=>!x||typeof x!=='object'?[]:[x,...(x.children||[]).flatMap(nodes)];
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
async function mounted(run){
 const actorScope=createVerifiedToolActor("af3-fixture");
 const keys=['window','localStorage','IS_REACT_ACT_ENVIRONMENT','__afDeclaration'],prior=Object.fromEntries(keys.map(k=>[k,globalThis[k]]));
 const storage=new Map(),requests=[],calls=[],errors=[];let root;
 globalThis.window=new EventTarget();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const service={api:(path,body)=>{calls.push({path,body});if(path==='/alphafold/config'){const request=deferred();requests.push(request);return request.promise;}return Promise.resolve([]);},download(){},useWorkspaceJobs:()=>({jobs:[],similarity:[]}),workspaceJobs:{ensure(){},async refresh(){}}};globalThis.__afDeclaration=service;
 let props={work:{id:'declaration-'+(++serial),state:{name:'Original draft',sequence:'ACGT'},structureEvidence:[],structureCorrespondences:[]},readOnly:false,onError:e=>errors.push(e)};
 try{
  const url=new URL('../src/AlphaFoldPanel.jsx',import.meta.url);let source=await readFile(url,'utf8');
  source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
   if(path.endsWith('.jsx'))return `const ${binding}=()=>null;`;
   if(path==='./api.js')return 'const {api,download}=globalThis.__afDeclaration;';
   if(path==='./use-workspace-jobs.js')return 'const {useWorkspaceJobs,workspaceJobs}=globalThis.__afDeclaration;';
   return `import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`;
  });
  source+='\nconst owner=globalThis.__afDeclaration;function capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}export function Mounted(props){owner.tree=AlphaFoldPanel(props);return null;}';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#declaration-'+serial);
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Mounted,props)));};await render({});
  const find=p=>nodes(service.tree).find(p),button=name=>find(n=>n.type==='button'&&text(n).replace(/\s+/g,' ').trim()===name),readiness=()=>text(find(n=>n.props['aria-label']==='AF3 new submission readiness'));
  await run({requests,calls,errors,render,props:()=>props,find,button,readiness,settle:async(index,value,reject=false)=>act(async()=>requests[index][reject?'reject':'resolve'](value))});
 }finally{try{for(const request of requests)request.resolve({configured:false});if(root)await act(async()=>root.unmount());}finally{actorScope.retire();for(const key of keys)if(prior[key]===undefined)delete globalThis[key];else globalThis[key]=prior[key];}}
}
test('failed AF3 declaration read is terminal and explicitly retryable without replacing draft or submitting',()=>mounted(async f=>{
 assert.match(f.readiness(),/Checking backend declaration/);assert.equal(f.requests.length,1);
 await act(async()=>f.find(n=>n.props.id==='af-sequence').props.onChange({target:{value:'TTAA'}}));
 await f.settle(0,new Error('Declaration temporarily unreachable'),true);
 assert.doesNotMatch(f.readiness(),/Checking backend declaration/,'terminal failure must not masquerade as pending');
 assert.match(f.readiness(),/unavailable|failed/i);
 const retry=f.button('Retry backend declaration');assert.ok(retry,'explicit declaration retry');assert.equal(Boolean(retry.props.disabled),false);
 await act(async()=>{retry.props.onClick();});assert.equal(f.requests.length,2);
 await f.settle(1,{configured:false,submissionReady:false,capabilityStatus:'missing'});
 assert.match(f.readiness(),/No backend configured/);assert.equal(f.find(n=>n.props.id==='af-sequence').props.value,'TTAA');
 assert.equal(f.find(n=>n.props.id==='af3-transmission-consent').props.checked,false);assert.equal(f.button('Submit AlphaFold3 job').props.disabled,true);
 assert.equal(f.calls.filter(c=>c.body!==undefined).length,0);
}));
test('retired workspace declaration completion cannot replace the current owner declaration',()=>mounted(async f=>{
 const original=f.props().work;await f.render({work:{...original,id:original.id+'-next'}});assert.equal(f.requests.length,2);
 await f.settle(1,{configured:false,submissionReady:false,capabilityStatus:'missing'});const current=f.readiness();
 await f.settle(0,{configured:true,submissionReady:false,capabilityStatus:'unverified'});assert.equal(f.readiness(),current);assert.match(current,/No backend configured/);
 assert.equal(f.calls.filter(c=>c.body!==undefined).length,0);
}));
test('retry is single-use and retired owner/ABA callbacks cannot initiate reads',()=>mounted(async f=>{
 await f.settle(0,new Error('temporary'),true);const retry=f.button('Retry backend declaration');assert.ok(retry);
 await act(async()=>{retry.props.onClick();retry.props.onClick();});assert.equal(f.requests.length,2,'one explicit retry, no overlapping request');
 const original=f.props().work;await f.render({work:{...original,id:original.id+'-other'}});assert.equal(f.requests.length,3);
 await f.settle(2,{configured:false});await f.render({work:original});assert.equal(f.requests.length,4);
 await act(async()=>retry.props.onClick());assert.equal(f.requests.length,4,'ABA does not revive a retired handler');
 await f.settle(1,{configured:true,submissionReady:false});assert.match(f.readiness(),/Checking backend declaration/,'old retry result cannot publish into pending current owner');
 await f.settle(3,{configured:false});assert.match(f.readiness(),/No backend configured/);assert.equal(f.calls.filter(c=>c.body!==undefined).length,0);
}));
test('entering historical replay retires pending declaration and offers no retry or submission',()=>mounted(async f=>{
 await f.render({readOnly:true,replaySnapshot:{key:'historic',revision:0,at:0}});
 await f.settle(0,new Error('late live failure'),true);
 assert.match(f.readiness(),/not retrieved in historical replay/);assert.equal(f.errors.length,0);assert.equal(f.button('Retry backend declaration'),undefined);
 assert.equal(f.requests.length,1);assert.equal(f.button('Submit AlphaFold3 job').props.disabled,true);assert.equal(f.calls.filter(c=>c.body!==undefined).length,0);
}));
