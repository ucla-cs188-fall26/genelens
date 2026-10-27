import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState,useEffect,useMemo,useRef,useCallback,useLayoutEffect,useInsertionEffect,useSyncExternalStore} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {useScopedFileImport} from '../src/use-scoped-file-import.js';
import {importProfileCollection} from '../shared/automatic-analysis.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
const require=createRequire(import.meta.url),deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const event=promise=>({target:{files:[{size:100,text:()=>promise}]}});
const walk=(node,predicate)=>{if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of node.children||[]){const found=walk(child,predicate);if(found)return found;}return null;};
async function mountedAlpha(run){
 const actor=createVerifiedToolActor('profile-file-import');
 const url=new URL('../src/AlphaFoldPanel.jsx',import.meta.url);let source=await readFile(url,'utf8');
 source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>{
  if(path==='react')return 'const {React,useState,useRef,useEffect,useLayoutEffect,useMemo,useInsertionEffect,useSyncExternalStore}=globalThis.__filePanel;';
  if(path.endsWith('.jsx'))return `const ${binding}=()=>null;`;
  if(path==='./api.js')return 'const {api,download}=globalThis.__filePanel;';
  if(path==='./use-workspace-field.js')return `import {writeWorkspaceToolUserDraft,writeWorkspaceToolDerivedDraft} from ${JSON.stringify(new URL(path,url).href)}; const useWorkspaceField=globalThis.__filePanel.field;`;
  if(path==='./use-workspace-jobs.js')return 'const {useWorkspaceJobs,workspaceJobs}=globalThis.__filePanel;';
  if(path==='./use-submission-identity.js')return 'const useSubmissionIdentity=()=>({});';
  return `import ${binding} from ${JSON.stringify(new URL(path,url).href)};`;
 });
 source+='\nfunction capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};} export function Mounted(props){globalThis.__filePanel.tree=AlphaFoldPanel(props);return null;}';
 const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'});
 const field=(_id,_panel,_key,initial)=>useState(initial),errors=[];
 globalThis.__filePanel={React,useState,useRef,useEffect,useLayoutEffect,useMemo,useInsertionEffect,useSyncExternalStore,field,api:async()=>[],download(){},workspaceJobs:{ensure(){},refresh(){}},useWorkspaceJobs:()=>({jobs:[],similarity:[]})};
 const production=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const canvas={width:20,height:20},root=createRoot(canvas),prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let props={work:{id:'w',state:{name:'Test',sequence:'CURRENTDNA'},structureEvidence:[]},readOnly:false,mutationsAllowed:false,onError:message=>errors.push(message)};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(production.Mounted,props)));};
 const find=predicate=>walk(globalThis.__filePanel.tree,predicate);
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({find,render,errors});}finally{await act(async()=>root.unmount());actor.retire();delete globalThis.__filePanel;globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
test('actual AlphaFold delayed upload cannot overwrite manual/DNA choices; accepted newest raw file sets linkage together',()=>mountedAlpha(async f=>{
 const file=()=>f.find(node=>node.type==='input'&&node.props.accept?.includes('.fasta')),sequence=()=>f.find(node=>node.props.id==='af-sequence');
 const first=deferred(),pending=file().props.onChange(event(first.promise));assert.equal(sequence().props.value,'CURRENTDNA');
 await act(async()=>f.find(node=>node.type==='button'&&node.children.includes('Use current edited DNA')).props.onClick());first.resolve('OLDFILE');await act(async()=>pending);assert.equal(sequence().props.value,'CURRENTDNA');
 const second=deferred(),old=file().props.onChange(event(second.promise));await act(async()=>sequence().props.onChange({target:{value:'MANUAL'}}));second.reject(Error('Old file error'));await act(async()=>old);assert.equal(sequence().props.value,'MANUAL');assert.deepEqual(f.errors,[]);
 const slow=deferred(),slowImport=file().props.onChange(event(slow.promise));const raw='>supplied\nACGT\n';await act(async()=>file().props.onChange(event(Promise.resolve(raw))));slow.resolve('OLDER');await act(async()=>slowImport);assert.equal(sequence().props.value,raw);
 assert.ok(f.find(node=>node.props.role==='status'&&node.children.some(child=>typeof child==='string'&&child.includes('user-supplied'))));
 const changingType=deferred(),typeImport=file().props.onChange(event(changingType.promise));await act(async()=>f.find(node=>node.props.id==='af-type').props.onChange({target:{value:'protein'}}));changingType.resolve('OLD-DNA');await act(async()=>typeImport);assert.equal(sequence().props.value,raw);
 const replay=deferred(),late=file().props.onChange(event(replay.promise));await f.render({readOnly:true,replaySnapshot:{key:'revision-1'}});replay.resolve('LATE');await act(async()=>late);assert.equal(sequence().props.value,raw);
}));

test('actual global profile import wiring rejects late files after collection/recovery choices and readonly transitions',async()=>{
 const source=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8');
 const settings=source.slice(source.indexOf("  const storageKey='biolens:automatic-local:v1';"),source.indexOf('  // Manual commands are session-local'));
 const operations=source.match(/const \[importError,setImportError\]=useState\(''\);/)[0]+source.slice(source.indexOf('  const update=patch=>'),source.indexOf('  useEffect(()=>{if(settingsRecovery?.status'));
 assert.match(source,/onChange=\{importProfiles\}/);assert.match(source,/onChange=\{event=>replaceRecoveredCollection/);assert.match(source,/onClick=\{discardRecoveredCollection\}/);
 const moduleSource=`import React,{useState,useRef,useCallback,useLayoutEffect} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};const useScopedFileImport=(...args)=>globalThis.__profileFile.hook(...args);const importProfileCollection=(...args)=>globalThis.__profileFile.parse(...args);const readSettings=()=>({settings:{collection:'original'},recovery:null});const preserveAutomaticRecovery=()=>{};export function Mounted({enabled=true}){${settings}${operations}globalThis.__profileFile.current={importProfiles,replaceRecoveredCollection,discardRecoveredCollection,changeProfiles,settings,importError};return null;}`;
 const {code}=await transform(moduleSource.replace('recovery:null','recovery:{status:"preserved",raw:"original"}'),{loader:'jsx',format:'esm'}),production=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const canvas={width:20,height:20},root=createRoot(canvas),prior=globalThis.IS_REACT_ACT_ENVIRONMENT,priorStorage=globalThis.localStorage;globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.localStorage={getItem:()=> 'original',removeItem(){}};
 globalThis.__profileFile={hook:useScopedFileImport,parse:importProfileCollection};
 const render=async enabled=>act(async()=>root.render(React.createElement(production.Mounted,{enabled}))),current=()=>globalThis.__profileFile.current;
 const raw=id=>JSON.stringify({id,version:'1',source:'Declared test profile',taxon:'test',motifs:[{id:'m',version:'1',pfm:{A:[10],C:[1],G:[1],T:[1]},threshold:0}]});
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render(true);
  const a=deferred(),old=current().importProfiles(event(a.promise));await act(async()=>current().replaceRecoveredCollection({collection:'later-choice'}));a.resolve(raw('old'));await act(async()=>old);assert.equal(current().settings.collection,'later-choice');
  const b=deferred(),older=current().importProfiles(event(b.promise));await act(async()=>current().importProfiles(event(Promise.resolve(raw('newest')))));b.resolve(raw('old'));await act(async()=>older);assert.equal(current().settings.collection,'newest');
  const c=deferred(),failed=current().importProfiles(event(c.promise));await act(async()=>current().changeProfiles(['new-profile']));c.reject(Error('stale failure'));await act(async()=>failed);assert.equal(current().importError,'');
  const recovery=deferred(),discarded=current().importProfiles(event(recovery.promise));await act(async()=>current().discardRecoveredCollection());recovery.resolve(raw('discarded'));await act(async()=>discarded);assert.equal(current().settings.collection,'newest');
  const d=deferred(),replay=current().importProfiles(event(d.promise));await render(false);d.resolve(raw('replay'));await act(async()=>replay);assert.equal(current().settings.collection,'newest');
 }finally{await act(async()=>root.unmount());delete globalThis.__profileFile;globalThis.IS_REACT_ACT_ENVIRONMENT=prior;if(priorStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=priorStorage;}
});
