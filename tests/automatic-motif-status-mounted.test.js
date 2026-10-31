import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
import test from 'node:test';import assert from 'node:assert/strict';import React,{act} from 'react';import {createRoot} from '@react-three/fiber';import {readFile} from 'node:fs/promises';import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';import {runAutomaticAnalysis,prepareAnalysisDraft} from '../shared/automatic-analysis.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
const require=createRequire(import.meta.url),url=new URL('../src/AutomaticAnalysis.jsx',import.meta.url);
let source=await readFile(url,'utf8');
// Bind the actual optional hook the extracted controller now calls; omitted jasparInput keeps its legacy path.
source="import {useOwnedJasparCollection} from './use-owned-jaspar-collection.js';\n"+source;
// Load the real named JSX child through the same canonical React instance.
// This controller harness captures child elements; the dedicated working-
// transcript mounted suite separately executes their hooks and native rows.
const workingSource=(await readFile(new URL('../src/WorkingTranscriptDisclosure.jsx',import.meta.url),'utf8')).replace("from 'react'",'from '+JSON.stringify(pathToFileURL(require.resolve('react')).href)).replace("from '../shared/human-sequence-target.js'",'from '+JSON.stringify(new URL('../shared/human-sequence-target.js',import.meta.url).href)).replace("from '../shared/transcript-change-presentation.js'",'from '+JSON.stringify(new URL('../shared/transcript-change-presentation.js',import.meta.url).href));
const workingCode=(await transform(workingSource+'\nfunction capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}',{loader:'jsx',format:'esm',jsxFactory:'capture'})).code;
const workingUrl='data:text/javascript;base64,'+Buffer.from(workingCode).toString('base64');
const jasparSource=await readFile(new URL('../src/JasparCollection.jsx',import.meta.url),'utf8');
const jasparHook=jasparSource.slice(jasparSource.indexOf('export function useJasparCollectionController('),jasparSource.indexOf('function JasparCollection(')).replace('export function','function');
source=source.replace("import JasparCollection,{useJasparCollectionController} from './JasparCollection.jsx';",'const JasparCollection=()=>null;'+jasparHook);
source=source.replace(/^import (\w+) from ['"]([^'"]+\.jsx)['"];$/gm,(_,name)=>`const ${name}=()=>null;`);
source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
source=source.replace('from '+JSON.stringify(new URL('./WorkingTranscriptDisclosure.jsx',url).href),'from '+JSON.stringify(workingUrl));
source=source.replace("new URL('./automatic-analysis.worker.js',import.meta.url)",JSON.stringify(new URL('../src/automatic-analysis.worker.js',import.meta.url).href));
source+='\nfunction capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};} export function Mounted(props){globalThis.__motifStatusTree=AutomaticAnalysis(props);return null;}';
source=source.replace('from '+JSON.stringify(new URL('./AnalysisCoordinatePresentation.jsx',url).href),'from '+JSON.stringify(await actualJsxCompiler()(new URL('../src/AnalysisCoordinatePresentation.jsx',import.meta.url))));
const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const find=(node,predicate)=>{if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of node.children||[]){const match=find(child,predicate);if(match)return match;}return null;};

const text=node=>node==null||typeof node==='boolean'?'':typeof node!=='object'?String(node):(node.children||[]).map(text).join('');
test('actual controller exposes current motif count and jumps to its original disclosure without rescanning',async()=>{
 const actorScope=createVerifiedToolActor('motif-status-actor'),prior={Worker:globalThis.Worker,window:globalThis.window,localStorage:globalThis.localStorage,act:globalThis.IS_REACT_ACT_ENVIRONMENT},workers=[],values=new Map(),published=[];let root;
 class Worker{sent=[];constructor(){workers.push(this);}postMessage(task){this.sent.push(task);}terminate(){}complete(){const task=this.sent.at(-1);this.onmessage({data:{id:task.id,key:task.key,result:runAutomaticAnalysis(task.input)}});}}
 globalThis.Worker=Worker;globalThis.window=new EventTarget();globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 values.set('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false}));
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'motif-status',start:100,sequence:'GAATTC'+'C'.repeat(54),source:'SIMULATED',tracks:[]}}),canvas={width:20,height:20};let props={state,owner:'motif-status-work',actorId:'motif-status-actor',tracks:[],reference:state,range:null,selected:null,onResults:(result,status)=>published.push({result,status})};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Mounted,props)));},tree=()=>globalThis.__motifStatusTree;
 try{
  root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await act(async()=>workers[0].complete());
  const result=published.at(-1).result;assert.ok(result.motifs);const summary=find(tree(),node=>node.props['aria-label']==='Motif scan status');assert.ok(summary,'actual opened panel needs a motif-specific status before its settings');assert.match(text(summary),/Motifs: current/);assert.match(text(summary),new RegExp(result.motifs.total+' model/position predictions'));
  const jump=find(summary,node=>node.type==='button'&&text(node)==='Show motif results');assert.ok(jump);const details=find(tree(),node=>node.type==='details'&&text(node.children[0]).startsWith('Motifs'));
  assert.ok(details);await act(async()=>details.props.onClick({target:{closest:()=>({parentElement:'motifs'})},currentTarget:'motifs',preventDefault(){}}));assert.equal(find(tree(),node=>node.type==='details'&&text(node.children[0]).startsWith('Motifs')).props.open,false,'original controlled disclosure is deliberately closed');let focused=0,scrolled=0;const target={isConnected:true,open:false,querySelector(selector){assert.equal(selector,':scope > summary');return {focus(){focused++;},scrollIntoView(options){assert.deepEqual(options,{block:'nearest',inline:'nearest'});scrolled++;}};}};details.props.ref.current=target;
  const sends=workers[0].sent.length;await act(async()=>jump.props.onClick());assert.equal(target.open,true);assert.equal(find(tree(),node=>node.type==='details'&&text(node.children[0]).startsWith('Motifs')).props.open,true,'jump uses the original controlled disclosure state');assert.equal(focused,1);assert.equal(scrolled,1);assert.equal(workers[0].sent.length,sends,'jump is presentation only');assert.equal(published.at(-1).result,result);
  const oldJump=jump.props.onClick;await act(async()=>{activateWorkspaceFieldActor(null);target.open=false;oldJump();assert.equal(target.open,false,'actor retirement blocks the held handler before React commits');});actorScope.activate('motif-status-actor');await render({owner:'other-work'});target.open=false;oldJump();assert.equal(target.open,false);assert.equal(focused,1,'retained old owner cannot focus successor disclosure');
  await act(async()=>root.unmount());root=null;oldJump();assert.equal(focused,1);
 }finally{if(root)await act(async()=>root.unmount());actorScope.retire();for(const [key,value]of Object.entries(prior)){const name=key==='act'?'IS_REACT_ACT_ENVIRONMENT':key;if(value===undefined)delete globalThis[name];else globalThis[name]=value;}delete globalThis.__motifStatusTree;}
});
