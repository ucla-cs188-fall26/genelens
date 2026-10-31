import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {runAutomaticAnalysis} from '../shared/automatic-analysis.js';
import {createPreparedAnnotationSubmitter} from '../src/prepared-annotation-submit.js';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
const workingDisclosureURL=await actualJsxCompiler()(new URL('../src/WorkingTranscriptDisclosure.jsx',import.meta.url));
const require=createRequire(import.meta.url),url=new URL('../src/AutomaticAnalysis.jsx',import.meta.url);
let source=await readFile(url,'utf8');
// Bind the actual optional hook the extracted controller now calls; omitted jasparInput keeps its legacy path.
source="import {useOwnedJasparCollection} from './use-owned-jaspar-collection.js';\n"+source;
const jaspar=await readFile(new URL('../src/JasparCollection.jsx',import.meta.url),'utf8'),hook=jaspar.slice(jaspar.indexOf('export function useJasparCollectionController('),jaspar.indexOf('function JasparCollection(')).replace('export function','function');
source=source.replace("import JasparCollection,{useJasparCollectionController} from './JasparCollection.jsx';",'const JasparCollection=()=>null;'+hook)
 .replace("import { createAnnotationProvenance } from '../shared/annotation-provenance.js';","import {createAnnotationProvenance as realProvenance} from '../shared/annotation-provenance.js'; async function createAnnotationProvenance(value){const result=await realProvenance(value);await globalThis.__automaticSaveGate;return result;}")
 .replace(/^import (\w+) from ['"]([^'"]+\.jsx)['"];$/gm,(_,name)=>`const ${name}=()=>null;`)
 .replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`)
 .replace("new URL('./automatic-analysis.worker.js',import.meta.url)",JSON.stringify(new URL('../src/automatic-analysis.worker.js',import.meta.url).href));
source=source.replace('from '+JSON.stringify(new URL('./WorkingTranscriptDisclosure.jsx',url).href),'from '+JSON.stringify(workingDisclosureURL));
source+='\nfunction capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};} export function Mounted(props){globalThis.__automaticSaveTree=AutomaticAnalysis(props);return null;}';
source=source.replace('from '+JSON.stringify(new URL('./AnalysisCoordinatePresentation.jsx',url).href),'from '+JSON.stringify(await actualJsxCompiler()(new URL('../src/AnalysisCoordinatePresentation.jsx',import.meta.url))));
const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const nodes=tree=>tree&&typeof tree==='object'?[tree,...(tree.children||[]).flatMap(nodes)]:[];
async function fixture(run,{collection='restriction-v1',motifs=true,layout='studio'}={}){
 const names=['Worker','window','localStorage','IS_REACT_ACT_ENVIRONMENT','__automaticSaveTree','__automaticSaveGate'],previous=Object.fromEntries(names.map(key=>[key,globalThis[key]])),workers=[],storage=new Map();
 class Worker{constructor(){workers.push(this);}postMessage(task){this.task=task;}terminate(){}complete(){const task=this.task;this.onmessage({data:{id:task.id,key:task.key,result:runAutomaticAnalysis(task.input)}});}}
 Object.assign(globalThis,{Worker,window:new EventTarget(),IS_REACT_ACT_ENVIRONMENT:true,localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}});storage.set('biolens:automatic-local:v1',JSON.stringify({motifs,collection}));
 const load={id:'load',type:'load',payload:{genome:'custom',chrom:'original',start:100,sequence:'GAATTCCCCCCC',source:'SIMULATED'}},state=applyAction(initialState(),load),work={id:'A',owner:'u',roles:{},state,revision:1,events:[load]},workRef={current:work},statusIdentity={current:{userId:'u'}},generation={current:1},life={},lifetime={current:life},requests=[],canvas={width:20,height:20},root=createRoot(canvas);
 let props={state,owner:'A',tracks:[],reference:state,range:null,selected:null,layout},saveFailure=null;
 const submit=createPreparedAnnotationSubmitter({work,user:{id:'u'},historyIndex:null,workRef,statusIdentity,loadGeneration:generation,navigationPreviewRef:{current:null},readCommittedHistory:()=>null,isCurrentInteraction:()=>lifetime.current===life,action:async(type,payload)=>{requests.push({type,payload});if(saveFailure)throw saveFailure;return {id:'saved',type,payload};}});
 props.onAnnotate=hit=>submit('annotation',{kind:'highlight',start:hit.start,end:hit.end,label:hit.name||hit.id,provenance:hit.provenance});
 const render=patch=>{props={...props,...patch};return act(async()=>root.render(React.createElement(Mounted,props)));},tree=()=>globalThis.__automaticSaveTree;
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await act(async()=>workers[0].complete());
  const grouped=()=>nodes(tree()).find(node=>typeof node.type==='function'&&node.type.name==='MotifGroupedResults');if(motifs&&collection)assert.ok(grouped());
  await run({work,workRef,statusIdentity,generation,lifetime,requests,render,tree,fail:value=>{saveFailure=value;},save:()=>{const node=grouped();return node.props.onAnnotate(node.props.layer.hits[0]);}});
 }finally{globalThis.__automaticSaveGate=undefined;await act(async()=>root.unmount());for(const key of names)if(previous[key]===undefined)delete globalThis[key];else globalThis[key]=previous[key];}
}
test('mounted actual asynchronous provenance completion cannot issue into a new canonical owner before rerender',async()=>{
 for(const change of ['workspace','actor','load','history-ABA'])await fixture(async f=>{
  let release;globalThis.__automaticSaveGate=new Promise(resolve=>release=resolve);let pending;await act(async()=>{pending=f.save();});
  if(change==='workspace')f.workRef.current={...f.work,id:'B'};if(change==='actor')f.statusIdentity.current.userId='v';if(change==='history-ABA')f.lifetime.current={};if(change==='load'){const event={id:'replacement',type:'load',payload:{genome:'custom',chrom:'replacement',start:0,sequence:'GAATTC'}};f.workRef.current={...f.work,state:applyAction(f.work.state,event),revision:2,events:[...f.work.events,event]};}
  await act(async()=>{release();await pending;});assert.deepEqual(f.requests,[],change);
 });
});
test('mounted current motif save preserves actual hashed provenance and reports persistence failure outside import disclosure',async()=>fixture(async f=>{
 await act(async()=>f.save());assert.equal(f.requests.length,1);assert.equal(f.requests[0].payload.start,0);assert.equal(f.requests[0].payload.end,6);assert.match(f.requests[0].payload.provenance.source.sequenceHash,/^[a-f0-9]{64}$/);assert.equal(f.requests[0].payload.provenance.source.genome,'custom');
 f.fail(Error('Save outcome unknown; review recovery'));await act(async()=>f.save());
 const alert=nodes(f.tree()).find(node=>node.props?.['aria-label']==='Motif annotation save error');assert.ok(alert);assert.equal(alert.props.role,'alert');assert.deepEqual(alert.children,['Save outcome unknown; review recovery']);
 const imports=nodes(f.tree()).find(node=>node.type==='details'&&node.children.some(child=>child?.type==='summary'&&child.children.includes('Import versioned profile collection')));assert.ok(imports);assert.equal(imports.props.open,false);assert.equal(nodes(imports).includes(alert),false);
 await f.render({owner:'B'});assert.equal(nodes(f.tree()).some(node=>node.props?.['aria-label']==='Motif annotation save error'),false,'old owner error cannot become B status');
}));

test('both layouts show missing custom motif setup and actual collection selection removes the prompt',async()=>{
 for(const layout of ['studio','immersive'])await fixture(async f=>{
  const prompt=()=>nodes(f.tree()).find(node=>node.props?.['aria-label']==='Custom sequence motif setup');assert.ok(prompt());assert.equal(prompt().props.role,'status');assert.match(prompt().children.join(''),/No available motif collection is selected/);
  const collection=nodes(f.tree()).find(node=>node.type==='select'&&node.children.some(child=>child?.type==='option'&&child.props.value==='restriction-v1'));assert.ok(collection);assert.equal(collection.props.value,'');
  await act(async()=>collection.props.onChange({target:{value:'restriction-v1'}}));assert.equal(prompt(),undefined);
  const selected=nodes(f.tree()).find(node=>node.type==='select'&&node.props.value==='restriction-v1');assert.ok(selected);
 },{collection:'',layout});
});
test('custom motif setup guidance is absent when motifs or replay computation are disabled',async()=>{
 await fixture(async f=>{assert.equal(nodes(f.tree()).some(node=>node.props?.['aria-label']==='Custom sequence motif setup'),false);},{collection:'',motifs:false});
 await fixture(async f=>{await f.render({enabled:false});assert.equal(nodes(f.tree()).some(node=>node.props?.['aria-label']==='Custom sequence motif setup'),false);},{collection:''});
});
