import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState} from '../shared/model.js';
import {activateWorkspaceFieldActor,workspaceFieldStore} from '../src/workspace-field-owner.js';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
const require=createRequire(import.meta.url);let serial=0;

// Actual parent hooks and JSX wiring. Unrelated JSX children are symbolic;
// the proposed preparation leaf must be imported as its REAL implementation.
// This fixture does not execute that leaf's hooks; composed proof is a separate
// mandatory checkpoint before implementation freeze/native acceptance.
async function fixture(run){
 const keys=['window','localStorage','IS_REACT_ACT_ENVIRONMENT','__rarePreparation'],previous=Object.fromEntries(keys.map(k=>[k,globalThis[k]]));
 const storage=new Map(),posts=[],downloads=[],intents=[];let tree,root;
 const raw='{ "policy":"greedy", "config" : {"capacity":120,"months":12,"seed":42,"vendor":900719925474099312345}, "unknown":{"x":1,"x":2} }';
 const workspaceId=`rare-form-${++serial}`,actor='rare-form-actor';
 globalThis.window=new EventTarget();globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 globalThis.__rarePreparation={api:(path,body)=>{if(body!==undefined){posts.push({path,body});throw Error('Preparation must not submit');}return Promise.resolve(path.endsWith('/computation-policies')?{runs:[]}:[]);},download:(...args)=>downloads.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{async refresh(){}}};
 try{
  const file=new URL('../src/ResearchPanel.jsx',import.meta.url),compile=actualJsxCompiler();let source=await readFile(file,'utf8');
  const imports=[...source.matchAll(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g)];
  for(const match of imports.reverse()){
   const [full,binding,,path]=match;let replacement;
   if(path==='./RareResearchPreparationFields.jsx')replacement=`import ${binding} from ${JSON.stringify(await compile(new URL(path,file)))};`;
   else if(path.endsWith('.jsx'))replacement=`const ${binding}=()=>null;`;
   else if(path==='./api.js')replacement='const {api,download}=globalThis.__rarePreparation;';
   else if(path==='./use-workspace-jobs.js')replacement='const {useWorkspaceJobs,workspaceJobs}=globalThis.__rarePreparation;';
   else replacement=`import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,file).href:pathToFileURL(require.resolve(path)).href)};`;
   source=source.slice(0,match.index)+replacement+source.slice(match.index+full.length);
  }
  source+='\nfunction captureNode(type,props,...children){return {type,props,children};}export function Mounted(props){globalThis.__rarePreparation.tree=ResearchPanel(props);return null;}';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'captureNode'}),module=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}#rare-form-${serial}`);
  await act(async()=>activateWorkspaceFieldActor(actor));workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'research:tool:rare','input',null),raw);
  const state={...initialState(),genome:'custom',chrom:'SIMULATED',sequence:'ACGT',reference:'ACGT'};
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(module.Mounted,{state,workspaceId,actorId:actor,onInputIntent:()=>intents.push('input'),onRecord(){throw Error('Preparation cannot record');},onError:error=>{throw error;}})));
  const nodes=()=>{tree=globalThis.__rarePreparation.tree;const result=[];function visit(n){if(!n||typeof n!=='object')return;result.push(n);for(const c of n.children||[])for(const item of [c].flat(Infinity))visit(item);}visit(tree);return result;};
  await run({raw,posts,downloads,intents,nodes,field:()=>nodes().find(n=>n.type?.name==='RareResearchPreparationFields')});
 }finally{if(root)await act(async()=>root.unmount());await act(async()=>activateWorkspaceFieldActor(null));for(const key of keys){if(previous[key]===undefined)delete globalThis[key];else globalThis[key]=previous[key];}}
}

test('actual ResearchPanel exposes rare preparation with exact original supplied scenario text',()=>fixture(async f=>{
 const field=f.field();assert.ok(field,'rare common preparation route is required');
 assert.equal(field.props.input,f.raw);assert.equal(field.props.readOnly,false);
 assert.ok(f.nodes().some(n=>n.type==='textarea'&&n.props.id==='research-input'&&n.props.value===f.raw));
 assert.deepEqual(f.posts,[]);assert.deepEqual(f.intents,[]);
}));
test('actual ResearchPanel preparation callback preserves raw unknown bytes and original export without Run',()=>fixture(async f=>{
 const field=f.field();assert.ok(field,'actual structured leaf must be present');
 const next=f.raw.replace('"capacity":120','"capacity":120.5');
 await act(async()=>field.props.onChange(next));
 assert.equal(f.nodes().find(n=>n.type==='textarea'&&n.props.id==='research-input').props.value,next);
 const exporter=f.nodes().find(n=>n.type==='button'&&n.children.includes('Export input'));assert.ok(exporter);
 await act(async()=>exporter.props.onClick());assert.deepEqual(f.downloads,[['rare-input.json',next]]);assert.deepEqual(f.posts,[]);assert.equal(f.intents.length,1);
}));
