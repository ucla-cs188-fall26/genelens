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
async function fixture(run,{compose=false,allowExplicitRun=false}={}){
 const keys=['window','localStorage','IS_REACT_ACT_ENVIRONMENT','__rarePreparation'],previous=Object.fromEntries(keys.map(k=>[k,globalThis[k]]));
 const storage=new Map(),posts=[],downloads=[],intents=[],records=[],gets=[];let tree,root;
 const raw='{ "policy":"greedy", "config" : {"capacity":120,"months":12,"seed":42,"vendor":900719925474099312345}, "unknown":{"x":1,"x":2} }';
 const workspaceId=`rare-form-${++serial}`,actor='rare-form-actor';
 globalThis.window=new EventTarget();globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 globalThis.__rarePreparation={api:(path,body)=>{if(body!==undefined){posts.push({path,body});if(!allowExplicitRun)throw Error('Preparation must not submit');return Promise.resolve({metrics:{data_source:'SIMULATED'}});}gets.push(path);return Promise.resolve(path.endsWith('/computation-policies')?{runs:[]}:[]);},download:(...args)=>downloads.push(args),useWorkspaceJobs:()=>({computations:[]}),workspaceJobs:{async refresh(){}}};
 try{
  const file=new URL('../src/ResearchPanel.jsx',import.meta.url),compile=actualJsxCompiler();let source=await readFile(file,'utf8');
  let leafURL;
  if(compose){
   const leafFile=new URL('../src/RareResearchPreparationFields.jsx',import.meta.url);let leaf=await readFile(leafFile,'utf8');
   leaf=leaf.replace(/from (['"])react\1/g,`from '${pathToFileURL(require.resolve('react')).href}'`).replace(/from (['"])(\.\.?\/[^'"]+\.js)\1/g,(_,quote,path)=>`from '${new URL(path,leafFile).href}'`).replace('return <fieldset','globalThis.__rarePreparation.leafTree=(<fieldset').replace('</fieldset>;','</fieldset>);return null;');
   const transformed=await transform(leaf,{loader:'jsx',format:'esm'});leafURL=`data:text/javascript;base64,${Buffer.from(transformed.code).toString('base64')}`;
  }
  const imports=[...source.matchAll(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g)];
  for(const match of imports.reverse()){
   const [full,binding,,path]=match;let replacement;
   if(path==='./RareResearchPreparationFields.jsx')replacement=`import ${binding} from ${JSON.stringify(leafURL||await compile(new URL(path,file)))};`;
   else if(path.endsWith('.jsx'))replacement=`const ${binding}=()=>null;`;
   else if(path==='./api.js')replacement='const {api,download}=globalThis.__rarePreparation;';
   else if(path==='./use-workspace-jobs.js')replacement='const {useWorkspaceJobs,workspaceJobs}=globalThis.__rarePreparation;';
   else replacement=`import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,file).href:pathToFileURL(require.resolve(path)).href)};`;
   source=source.slice(0,match.index)+replacement+source.slice(match.index+full.length);
  }
  source+=`\nfunction captureNode(type,props,...children){return {type,props,children};}function findLeaf(n){if(!n||typeof n!=='object')return null;if(n.type?.name==='RareResearchPreparationFields')return n;for(const c of (n.children||[]).flat(Infinity)){const found=findLeaf(c);if(found)return found;}return null;}export function Mounted(props){const tree=ResearchPanel(props);globalThis.__rarePreparation.tree=tree;const leaf=findLeaf(tree);return ${compose?'leaf?React.createElement(leaf.type,leaf.props):null':'null'};}`;
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'captureNode'}),module=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}#rare-form-${serial}`);
  await act(async()=>activateWorkspaceFieldActor(actor));workspaceFieldStore.set(workspaceFieldStore.acquire(workspaceId,'research:tool:rare','input',null),raw);
  const state={...initialState(),genome:'custom',chrom:'SIMULATED',sequence:'ACGT',reference:'ACGT'};
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(module.Mounted,{state,workspaceId,actorId:actor,onInputIntent:()=>intents.push('input'),onRecord(...args){if(!allowExplicitRun)throw Error('Preparation cannot record');records.push(args);},onError:error=>{throw error;}})));
  const nodes=()=>{tree=globalThis.__rarePreparation.tree;const result=[];function visit(n){if(!n||typeof n!=='object')return;result.push(n);for(const c of n.children||[])for(const item of [c].flat(Infinity))visit(item);}visit(tree);return result;};
  const leafNodes=()=>{const out=[];function visit(n){if(!n||typeof n!=='object')return;out.push(n);for(const c of [n.props?.children].flat(Infinity))visit(c);}visit(globalThis.__rarePreparation.leafTree);return out;};
  await run({raw,posts,downloads,intents,records,gets,nodes,leafNodes,field:()=>nodes().find(n=>n.type?.name==='RareResearchPreparationFields')});
 }finally{if(root)await act(async()=>root.unmount());await act(async()=>activateWorkspaceFieldActor(null));for(const key of keys){if(previous[key]===undefined)delete globalThis[key];else globalThis[key]=previous[key];}}
}

test('actual ResearchPanel exposes rare preparation with exact original supplied scenario text',()=>fixture(async f=>{
 const field=f.field();assert.ok(field,'rare common preparation route is required');
 assert.equal(field.props.input,f.raw);assert.equal(field.props.readOnly,false);
 assert.ok(f.nodes().some(n=>n.type==='textarea'&&n.props.id==='research-input'&&n.props.value===f.raw));
 assert.deepEqual(f.posts,[]);assert.deepEqual(f.intents,[]);
}));

test('composed actual rare leaf blocks same-turn retained Run for raw partial text then commits exact explicit input',()=>fixture(async f=>{
 const field=()=>f.leafNodes().find(n=>n.props?.['data-rare-field']==='capacity'),run=()=>f.nodes().find(n=>n.type==='button'&&n.props.className==='primary run-solver');
 assert.equal(run().props.disabled,false,'actual committed leaf registration makes current Run ready');
 const oldRun=run().props.onClick;
 await act(async()=>{field().props.onChange({target:{value:'1e-'}});await oldRun();});assert.deepEqual(f.posts,[]);assert.deepEqual(f.records,[]);assert.equal(run().props.disabled,true);
 const key=name=>{const node=field();return {key:name,target:node,currentTarget:node,preventDefault(){},stopPropagation(){}};};
 await act(async()=>field().props.onKeyDown(key('Escape')));assert.equal(run().props.disabled,false);
 const cases=()=>f.leafNodes().find(n=>n.props?.['data-rare-field']==='cases');
 await act(async()=>cases().props.onChange({target:{value:'-'}}));
 await act(async()=>field().props.onChange({target:{value:'120.125'}}));assert.equal(run().props.disabled,true);
 await act(async()=>field().props.onKeyDown(key('Enter')));assert.equal(cases().props.value,'-','committing another field must retain incomplete raw text');assert.equal(run().props.disabled,true);
 await act(async()=>{const node=cases();node.props.onKeyDown({key:'Escape',target:node,currentTarget:node,preventDefault(){},stopPropagation(){}});});assert.equal(run().props.disabled,false);
 const expected=f.raw.replace('"capacity":120','"capacity":120.125');assert.equal(f.nodes().find(n=>n.type==='textarea'&&n.props.id==='research-input').props.value,expected);
 await act(async()=>run().props.onClick());assert.equal(f.posts.length,1);assert.deepEqual(f.posts[0].body.input,JSON.parse(expected));assert.equal(f.records.length,1);assert.equal(f.posts[0].body.computation.trigger,'user');
},{compose:true,allowExplicitRun:true}));
test('actual ResearchPanel preparation callback preserves raw unknown bytes and original export without Run',()=>fixture(async f=>{
 const field=f.field();assert.ok(field,'actual structured leaf must be present');
 const next=f.raw.replace('"capacity":120','"capacity":120.5');
 await act(async()=>field.props.onChange(next));
 assert.equal(f.nodes().find(n=>n.type==='textarea'&&n.props.id==='research-input').props.value,next);
 const exporter=f.nodes().find(n=>n.type==='button'&&n.children.includes('Export input'));assert.ok(exporter);
 await act(async()=>exporter.props.onClick());assert.deepEqual(f.downloads,[['rare-input.json',next]]);assert.deepEqual(f.posts,[]);assert.equal(f.intents.length,1);
}));
test('composed full rare assumptions retain dirty newRun barrier and exact explicit policy input',()=>fixture(async f=>{
 const field=key=>f.leafNodes().find(node=>node.props?.['data-rare-field']===key),run=()=>f.nodes().find(node=>node.type==='button'&&node.props.className==='primary run-solver');
 const oldRun=run().props.onClick;
 await act(async()=>{field('uncertainty').props.onChange({target:{value:'-'}});await oldRun();});assert.deepEqual(f.posts,[]);
 const node=field('uncertainty');await act(async()=>node.props.onKeyDown({key:'Escape',target:node,currentTarget:node,preventDefault(){},stopPropagation(){}}));
 await act(async()=>field('clinical_weight').props.onChange({target:{value:'-1.5'}}));await act(async()=>field('clinical_weight').props.onBlur());
 await act(async()=>field('$policy').props.onChange({target:{value:'robust_milp'}}));
 const raw=f.nodes().find(node=>node.type==='textarea'&&node.props.id==='research-input').props.value;assert.ok(raw.includes('"vendor":900719925474099312345'));assert.ok(raw.includes('"unknown":{"x":1,"x":2}'));
 await act(async()=>run().props.onClick());assert.equal(f.posts.length,1);assert.deepEqual(f.posts[0].body.input,JSON.parse(raw));assert.equal(f.posts[0].body.input.config.clinical_weight,-1.5);assert.equal(f.posts[0].body.input.policy,'robust_milp');assert.equal(f.records.length,1);
},{compose:true,allowExplicitRun:true}));
