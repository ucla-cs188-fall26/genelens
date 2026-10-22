// Actual ResearchPanel hooks and workspace fields; only unrelated child JSX and
// job monitoring are inert. This is not DOM, server, solver or native evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState} from '../shared/model.js';
import {researchArtifactEntry,researchArtifactUrl} from '../shared/research-artifact-catalog.js';
const require=createRequire(import.meta.url);let serial=0;
const text=x=>typeof x==='string'||typeof x==='number'?String(x):Array.isArray(x)?x.map(text).join(''):text(x?.children||[]);
const nodes=x=>!x||typeof x!=='object'?[]:[x,...(x.children||[]).flatMap(nodes)];
function published(){const {set,name}=researchArtifactEntry('rare-v4-f6877fd','rare_manifest.json');return [{...set,setId:set.id,name,url:researchArtifactUrl(set,name),manifestUrl:researchArtifactUrl(set,set.manifest),valueKind:'simulated'}];}
async function mounted(run){
 const keys=['window','localStorage','IS_REACT_ACT_ENVIRONMENT','__researchRead'],prior=Object.fromEntries(keys.map(key=>[key,globalThis[key]])),storage=new Map(),reads=[],calls=[],errors=[];let root;
 globalThis.window=new EventTarget();globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const services={api:(path,body)=>{calls.push({path,body});if(path==='/research/artifacts')return new Promise((resolve,reject)=>reads.push({resolve,reject}));return Promise.resolve([]);},download(){},useWorkspaceJobs:()=>({jobs:[],runs:[]}),workspaceJobs:{ensure(){},async refresh(){}}};globalThis.__researchRead=services;
 let props={state:{...initialState(),genome:'custom',chrom:'SIMULATED',start:0,end:4,sequence:'ACGT',reference:'ACGT'},workspaceId:'research-read-'+(++serial),actorId:'actor-A',onError:error=>errors.push(error),onRecord(){throw Error('Metadata read must not record science');}};
 try{
  const url=new URL('../src/ResearchPanel.jsx',import.meta.url);let source=await readFile(url,'utf8');
  source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
   if(path.endsWith('.jsx'))return `const ${binding}=()=>null;`;
   if(path==='./api.js')return 'const {api,download}=globalThis.__researchRead;';
   if(path==='./use-workspace-jobs.js')return 'const {useWorkspaceJobs,workspaceJobs}=globalThis.__researchRead;';
   return `import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`;
  });
  source+='\nconst owner=globalThis.__researchRead;function capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}export function Mounted(props){owner.tree=ResearchPanel(props);return null;}';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#research-read-'+serial);
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Mounted,props)));};await render({});
  const find=predicate=>nodes(services.tree).find(predicate),section=()=>find(n=>n.props.className==='benchmark-section'),button=name=>nodes(section()).find(n=>n.type==='button'&&text(n).replace(/\s+/g,' ').trim()===name);
  await run({reads,calls,errors,render,unmount:async()=>{await act(async()=>root.unmount());root=null;},props:()=>props,find,button,text:()=>text(section()).replace(/\s+/g,' ').trim(),settle:async(index,value,reject=false)=>act(async()=>reads[index][reject?'reject':'resolve'](value))});
 }finally{try{for(const read of reads)read.reject(Error('fixture retired'));if(root)await act(async()=>root.unmount());}finally{for(const key of keys)if(prior[key]===undefined)delete globalThis[key];else globalThis[key]=prior[key];}}
}
test('published synthetic artifact read has local pending/failure and same-source GET retry preserving manual input',()=>mounted(async f=>{
 const before=structuredClone(f.props().state),editor=()=>f.find(n=>n.type==='textarea'&&n.props.className==='json-editor'),draft=JSON.stringify({SIMULATED:'manual research draft retained'});
 await act(async()=>editor().props.onChange({target:{value:draft}}));assert.equal(f.reads.length,1);assert.match(f.text(),/Published synthetic experiment snapshots, not patient observations/);
 assert.match(f.text(),/Loading.*artifact/i,'pending is not an empty catalog');
 await f.settle(0,Error('SIMULATED catalog offline'),true);assert.match(f.text(),/SIMULATED catalog offline/);const retry=f.button('Retry artifact catalog');assert.ok(retry,'explicit same-source catalog retry');
 await act(async()=>{retry.props.onClick();retry.props.onClick();});assert.equal(f.reads.length,2,'one failure control starts at most one read');await f.settle(1,published());
 assert.match(f.text(),/cumulative-evidence-review-v2/);assert.equal(editor().props.value,draft);assert.deepEqual(f.props().state,before);assert.ok(f.calls.every(c=>c.body===undefined));
 await act(async()=>retry.props.onClick());assert.equal(f.reads.length,2,'retired retry cannot restart completed read');
}));
test('settled empty catalog is explicit rather than pending or a claim of zero scientific evidence',()=>mounted(async f=>{
 await f.settle(0,[]);assert.match(f.text(),/No published.*artifact|artifact catalog is empty/i);assert.doesNotMatch(f.text(),/Loading.*artifact/i);assert.match(f.text(),/not patient observations/);assert.ok(f.calls.every(c=>c.body===undefined));
}));
test('actor ABA and unmount retire catalog successes and errors without scientific writes',()=>mounted(async f=>{
 await f.render({actorId:'actor-B'});await f.render({actorId:'actor-A'});assert.equal(f.reads.length,3,'returning actor gets a new current read, not old A authority');
 await f.settle(0,published());assert.doesNotMatch(f.text(),/cumulative-evidence-review-v2/);await f.settle(1,Error('retired B failure'),true);assert.deepEqual(f.errors,[]);
 await f.unmount();await f.settle(2,Error('unmounted failure'),true);assert.deepEqual(f.errors,[]);assert.ok(f.calls.every(c=>c.body===undefined));
}));
