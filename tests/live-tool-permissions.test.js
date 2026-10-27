import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act,useState,useRef,useMemo,useCallback,useInsertionEffect,useLayoutEffect,useSyncExternalStore} from 'react';
import {createRoot} from '@react-three/fiber';
import {transform} from 'esbuild';
import {initialState} from '../shared/model.js';
import {captureToolMutationPermission} from '../shared/tool-mutation-permission.js';
import {useToolMutationPermission} from '../src/use-tool-mutation-permission.js';
import {assertPolicyViewerCallbacks} from './helpers/computation-policy-viewer.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';

test('captured permission rejects same-owner revocation without cancelling another owner or granting a blocked capture',()=>{
 const current={current:{owner:'a',allowed:true}},allowed=captureToolMutationPermission(current,'a');assert.equal(allowed(),true);
 current.current={owner:'a',allowed:false};assert.equal(allowed(),false);
 const blocked=captureToolMutationPermission(current,'a');current.current={owner:'a',allowed:true};assert.equal(blocked(),false);
 current.current={owner:'b',allowed:false};assert.equal(allowed(),true);
});

test('mounted permission authority follows committed owner/role changes, not suspended renders',async()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:20,height:20},root=createRoot(canvas),pending=new Promise(()=>{});let committed;
 function Tool({owner,allowed,suspend=false}){
  const capture=useToolMutationPermission(owner,allowed);
  useLayoutEffect(()=>{committed=capture();},[owner,allowed]);
  if(suspend)throw pending;
  return null;
 }
 const render=async props=>act(async()=>root.render(React.createElement(React.Suspense,{fallback:null},React.createElement(Tool,props))));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await render({owner:'a',allowed:true});const oldOwner=committed;assert.equal(oldOwner(),true);
  await render({owner:'a',allowed:false,suspend:true});assert.equal(oldOwner(),true,'uncommitted revocation does not change authority');
  await render({owner:'a',allowed:false});assert.equal(oldOwner(),false,'committed same-owner revocation blocks preparation');const blocked=committed;
  await render({owner:'a',allowed:true,suspend:true});assert.equal(blocked(),false,'uncommitted grant does not change authority');
  await render({owner:'a',allowed:true});const originatingOwner=committed;assert.equal(blocked(),false,'a blocked captured action is not granted later');
  await render({owner:'b',allowed:false});assert.equal(originatingOwner(),true,'new viewer workspace does not revoke an original editor action');assert.equal(committed(),false);
 }finally{await act(async()=>root.unmount());}
});

const require=createRequire(import.meta.url);
async function loadPanel(name){
 const url=new URL('../src/'+name+'.jsx',import.meta.url);let source=await readFile(url,'utf8');
 source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,bindings,quote,specifier)=>{
  if(specifier==='react')return 'const {React,useState,useRef,useMemo,useCallback,useEffect,useInsertionEffect,useLayoutEffect,useSyncExternalStore}=globalThis.__liveToolHarness;';
  // This fixture isolates mutation callbacks, not auxiliary catalog lifecycle.
  // The real catalog hook is exercised by research-artifact-read-recovery-mounted.
  if(specifier==='./use-research-artifact-catalog.js')return 'const useResearchArtifactCatalog=()=>({status:"ready",files:[],refresh:async()=>[],retry(){}});';
  if(specifier==='lucide-react'||specifier.endsWith('.jsx'))return 'const '+bindings.replace(/\{([^}]*)\}/,(_,names)=>'{'+names+'}')+'=globalThis.__liveToolHarness.components;';
  const mocks={'./api.js':'api','./use-workspace-field.js':'fields','./use-workspace-jobs.js':'jobs','./use-analysis-binding.js':'binding','./use-submission-identity.js':'submission'};
  if(mocks[specifier])return 'const '+bindings+'=globalThis.__liveToolHarness.'+mocks[specifier]+';';
  return `import ${bindings} from ${quote}${specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href}${quote};`;
 });
 source+=`\nfunction capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}\nexport function Mounted(props){globalThis.__liveToolHarness.tree=${name}(props);return null;}`;
 const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'});
 return (await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).Mounted;
}
function nodes(tree,type){const found=[];function walk(node){if(!node||typeof node!=='object')return;if(node.type===type)found.push(node);for(const child of node.children||[])walk(child);}walk(tree);return found;}
const label=node=>(node.children||[]).filter(value=>typeof value==='string').join('');

for(const [name,actions] of [['OptimizationPanel',['Run optimization']],['ResearchPanel',['Run research model']],['TrainingPanel',['Run pretrained model','Start supervised fine-tuning','Generate DNA']],['AlphaFoldPanel',['Find similar proteins','Submit AlphaFold3 job']],['ComputationPolicyControls',['Authorize this bounded input','Revoke viewer policy']]])test(name+' viewer callbacks cannot submit or clear drafts even when directly invoked',async()=>{
 if(name==='ComputationPolicyControls')return assertPolicyViewerCallbacks(actions);
 const actor=createVerifiedToolActor('live-tool-permission-actor');
 const writes=[],requests=[],downloads=[],errors=[],canvas={width:20,height:20},root=createRoot(canvas),raw=' \n{invalid JSON draft, do not normalize}\n ';
 // Match both original field signatures explicitly. An optional restore-value
 // receiver is not the initial seed value; restoration is proved separately.
 const field=(key,initial)=>{const [value,set]=useState(name==='OptimizationPanel'&&key==='input'?raw:initial);return [value,next=>{writes.push(key);set(next);}];};
 globalThis.__liveToolHarness={React,useState:value=>{const [current,set]=useState(name==='ComputationPolicyControls'&&Array.isArray(value)?[{id:'policy',name:'viewer policy',action:'optimization',enabled:true,expiresAt:Date.now()+60000}]:value);return [current,next=>{writes.push('react state');set(next);}];},useRef,useMemo,useCallback,useInsertionEffect,useSyncExternalStore,useEffect:()=>{},useLayoutEffect:()=>{},components:new Proxy({},{get:(_,key)=>function Component(){return null;}}),fields:{useWorkspaceField:(_owner,_panel,key,initial)=>field(key,initial),useWorkspaceToolField:(_owner,_panel,_kind,key,initial)=>field(key,initial),setWorkspaceToolFields:()=>writes.push('bulk')},api:{api:async(...args)=>{requests.push(args);return {};},download:()=>{}},jobs:{useWorkspaceJobs:()=>({models:[],jobs:[],similarity:[],computations:[]}),workspaceJobs:{ensure(){},refresh:async()=>{}}},binding:{useAnalysisBinding:()=>({ownership:{},preparing:false,readPrimerPresentationReceipt:()=>null,isPrimerPresentationCurrent:()=>false})},submission:{useSubmissionIdentity:()=>({begin(){writes.push('submission');return {};},acknowledged(){},rejected(){}})}};
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 try{
  globalThis.__liveToolHarness.fields.useWorkspaceToolWriter=()=>()=>writes.push('bulk');
  globalThis.__liveToolHarness.api.download=(...args)=>downloads.push(args);
  const Mounted=await loadPanel(name);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const state=initialState(),work={id:'viewer-source',state};await act(async()=>root.render(React.createElement(Mounted,{work,state,workspaceId:work.id,selection:{start:0,end:1},readOnly:false,mutationsAllowed:false,action:'optimization',input:{sequence:'ACGT'},onAuthorization:()=>{},onError:value=>errors.push(value),onRecord:()=>writes.push('record')})));
  const buttons=nodes(globalThis.__liveToolHarness.tree,'button');
  for(const action of actions){const button=buttons.find(node=>label(node).trim()===action);assert.ok(button,action+' exists');assert.equal(button.props.disabled,true,action);await act(async()=>button.props.onClick());}
  assert.deepEqual(requests,[]);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
  if(name!=='ComputationPolicyControls')assert.ok(nodes(globalThis.__liveToolHarness.tree,'p').some(node=>node.props['aria-label']==='Live project permissions'&&label(node).includes('Read-only shared project')));
  // Mutation permission must not change the live datasource or local inspection.
  if(name==='OptimizationPanel'){
   assert.equal(nodes(globalThis.__liveToolHarness.tree,'textarea').find(node=>node.props.id==='solver-input').props.readOnly,false);
   const button=buttons.find(node=>label(node).trim()==='Export input');assert.ok(button);assert.equal(Boolean(button.props.disabled),false);await act(async()=>button.props.onClick());assert.deepEqual(downloads,[['biolens-crispr-input.json',raw]]);assert.deepEqual(writes,[]);assert.deepEqual(requests,[]);
   const props={work,state,workspaceId:work.id,selection:{start:0,end:1},readOnly:true,mutationsAllowed:false};
   await act(async()=>root.render(React.createElement(Mounted,props)));const unavailable=nodes(globalThis.__liveToolHarness.tree,'button').find(node=>label(node).trim()==='Export input');assert.equal(unavailable.props.disabled,true);await act(async()=>unavailable.props.onClick());assert.equal(downloads.length,1);
   const recorded={...state,analyses:[{id:'recorded-input',kind:'crispr',input:{declared:'saved original input'},result:{status:'recorded'}}]};await act(async()=>root.render(React.createElement(Mounted,{...props,state:recorded})));const historicalExport=nodes(globalThis.__liveToolHarness.tree,'button').find(node=>label(node).trim()==='Export input');assert.equal(historicalExport.props.disabled,false);await act(async()=>historicalExport.props.onClick());assert.deepEqual(downloads[1],['biolens-crispr-input.json',JSON.stringify(recorded.analyses[0].input,null,2)]);assert.deepEqual(writes,[]);assert.deepEqual(requests,[]);
   await act(async()=>root.render(React.createElement(Mounted,{...props,state:{...recorded,analyses:[{...recorded.analyses[0],input:null}]}})));const omitted=nodes(globalThis.__liveToolHarness.tree,'button').find(node=>label(node).trim()==='Export input');assert.equal(omitted.props.disabled,true);await act(async()=>omitted.props.onClick());assert.equal(downloads.length,2);
  }
  if(name==='ResearchPanel')assert.equal(nodes(globalThis.__liveToolHarness.tree,'textarea').find(node=>node.props.id==='research-input').props.readOnly,false);
  if(name==='AlphaFoldPanel'){
   assert.equal(buttons.find(node=>label(node).trim()==='Look up AlphaFold database').props.disabled,false);
   assert.equal(buttons.find(node=>label(node).trim()==='Open DNA in sequence editor').props.disabled,false);
  }
 }finally{await act(async()=>root.unmount());actor.retire();delete globalThis.__liveToolHarness;}
});
