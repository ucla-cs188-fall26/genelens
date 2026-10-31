import React,{act,useState,useEffect,useInsertionEffect,useLayoutEffect,useRef,useMemo,useSyncExternalStore} from 'react';
import {createRoot,flushSync} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {transform} from 'esbuild';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {useSubmissionIdentity} from '../../src/use-submission-identity.js';
import {activateWorkspaceFieldActor} from '../../src/workspace-field-owner.js';
import {compileRarePreparationHooks,compileTissuePreviewHooks,compileNanoporePreparationHooks} from './rare-preparation-hooks.js';
export const nodes=(node,predicate)=>!node||typeof node!=='object'?[]:[...(predicate(node)?[node]:[]),...(node.children||[]).flatMap(child=>nodes(child,predicate))];
export const text=node=>typeof node==='string'||typeof node==='number'?String(node):!node||typeof node!=='object'?'':(node.children||[]).map(text).join(' ');
let mountSerial=0;
const require=createRequire(import.meta.url);
const rarePreparationURL=await compileRarePreparationHooks();
const tissuePreviewURL=await compileTissuePreviewHooks();
const nanoporePreparationURL=await compileNanoporePreparationHooks();
export async function mountedProviderUI(file,props,services,run){
 props={...props,actorId:props.actorId||props.annotationUserId||'provider-fixture-actor'};
 activateWorkspaceFieldActor(props.actorId||props.annotationUserId||'provider-fixture-actor');
 const url=new URL('../../src/'+file,import.meta.url);let source=await readFile(url,'utf8');
 const state={React,useState,useEffect,useInsertionEffect,useLayoutEffect,useRef,useMemo,useSyncExternalStore,...services};
 if(services.renderFunctions?.length)state.nestedTrees=new Map();
 state.field=(_id,_panel,key,initial)=>useState(services.initialFields&&Object.hasOwn(services.initialFields,key)?services.initialFields[key]:initial);
 state.useSubmissionIdentity=(...args)=>{
  const real=useSubmissionIdentity(...args);
  return {...real,begin:(input,auth)=>{services.begins?.push({input,auth});return real.begin(input,auth);}};
 };
 source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
  if(path==='react')return 'const {React,useState,useEffect,useInsertionEffect,useLayoutEffect,useRef,useMemo,useSyncExternalStore}=globalThis.__providerUI;';
  if(path==='./RareResearchPreparationFields.jsx')return `import ${binding} from ${JSON.stringify(rarePreparationURL)};`;
  if(path==='./TissuePreparationPreview.jsx')return `import ${binding} from ${JSON.stringify(tissuePreviewURL)};`;
  if(path==='./NanoporePreparation.jsx')return `import ${binding} from ${JSON.stringify(nanoporePreparationURL)};`;
  if(services.jsxModules?.[path])return `import ${binding} from ${JSON.stringify(services.jsxModules[path])};`;
  if(path.endsWith('.jsx'))return `const ${binding}=()=>null;`;
  if(path==='./api.js')return 'const {api,download}=globalThis.__providerUI;';
  if(path==='./use-workspace-field.js')return `${services.realWorkspaceFields?'':`const useWorkspaceField=globalThis.__providerUI.field;`}import {${services.realWorkspaceFields?'useWorkspaceField,':''}useWorkspaceToolField,useWorkspaceToolWriter,workspaceToolFieldWriterMatches,writeWorkspaceToolUserDraft,writeWorkspaceToolDerivedDraft} from ${JSON.stringify(new URL(path,url).href)};`;
  if(path==='../shared/analysis-run.js'&&services.restoreComputationManifest)return `import * as analysisRunActual from ${JSON.stringify(new URL(path,url).href)};const ${binding}={...analysisRunActual,restoreComputationManifest:globalThis.__providerUI.restoreComputationManifest};`;
  if(path==='./use-original-tool-run-status.js'&&services.useOriginalToolRunStatus)return `const ${binding}=globalThis.__providerUI;`;
  if(path==='./use-workspace-jobs.js')return 'const {useWorkspaceJobs,workspaceJobs}=globalThis.__providerUI;';
  if(path==='./use-submission-identity.js')return 'const {useSubmissionIdentity}=globalThis.__providerUI;';
  return `import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`;
 });
 source+=`\nimport {renderRarePreparation} from ${JSON.stringify(new URL('./rare-preparation-hooks.js',import.meta.url).href)};const mountedOwner=globalThis.__providerUI; function capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}`;
 if(services.renderFunctions?.length){
  // Opt-in actual local component evaluation in independent React hook owners.
  // Default fixtures retain their original parent-only capture behavior.
  source+=`function NestedProbe({entry,identity}){mountedOwner.nestedTrees.set(identity,entry.type(entry.props));return null;}function nestedEntries(node,result=[]){if(!node||typeof node!=='object')return result;if(mountedOwner.renderFunctions.includes(node.type?.name))result.push(node);for(const child of node.children||[])nestedEntries(child,result);return result;}export function Mounted(props){mountedOwner.nestedTrees.clear();mountedOwner.tree=${file.replace('.jsx','')}(props);return React.createElement(React.Fragment,null,renderRarePreparation(mountedOwner.tree,tree=>{mountedOwner.tissueTree=tree;},tree=>{mountedOwner.nanoporeTree=tree;}),...nestedEntries(mountedOwner.tree).map((entry,index)=>{const identity=entry.type.name+':'+(entry.props.label??index);return React.createElement(NestedProbe,{key:identity,identity,entry});}));}`;
 }else source+=`export function Mounted(props){mountedOwner.tree=${file.replace('.jsx','')}(props);return renderRarePreparation(mountedOwner.tree,tree=>{mountedOwner.tissueTree=tree;},tree=>{mountedOwner.nanoporeTree=tree;});}`;
 const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'});
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT,priorUI=globalThis.__providerUI;
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.__providerUI=state;
 let root;
 try{
  // Module-scope destructuring needs the current service owner before import;
  // a unique fragment prevents another mount reusing that captured owner.
  const module=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#provider-ui-'+(++mountSerial));
  const canvas={width:20,height:20};root=createRoot(canvas);
  const render=async patch=>{props={...props,...patch};const child=React.createElement(module.Mounted,props);await act(async()=>root.render(services.strictMode?React.createElement(React.StrictMode,null,child):child));};
  const renderSync=patch=>{props={...props,...patch};const child=React.createElement(module.Mounted,props);flushSync(()=>root.render(services.strictMode?React.createElement(React.StrictMode,null,child):child));};
  const all=predicate=>[...nodes(state.tree,predicate),...[...(state.nestedTrees?.values()??[])].flatMap(tree=>nodes(tree,predicate))],find=predicate=>all(predicate)[0];
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({all,find,render,renderSync,state,props:()=>props,act,unmount:async()=>{if(!root)return;const retired=root;root=null;await act(async()=>retired.unmount());}});
 }finally{
  try{if(root)await act(async()=>root.unmount());}
  finally{activateWorkspaceFieldActor(null);if(priorUI===undefined)delete globalThis.__providerUI;else globalThis.__providerUI=priorUI;if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
 }
}
