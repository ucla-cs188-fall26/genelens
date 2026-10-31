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
source+='\nfunction capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};} export function Mounted(props){globalThis.__automaticPresentationTree=AutomaticAnalysis(props);return null;}';
source=source.replace('from '+JSON.stringify(new URL('./AnalysisCoordinatePresentation.jsx',url).href),'from '+JSON.stringify(await actualJsxCompiler()(new URL('../src/AnalysisCoordinatePresentation.jsx',import.meta.url))));
const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'}),{Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const find=(node,predicate)=>{if(!node||typeof node!=='object')return null;if(predicate(node))return node;for(const child of node.children||[]){const match=find(child,predicate);if(match)return match;}return null;};
test('actual mounted automatic controller computes and invalidates while hidden; reopening retains settings and disclosures',async()=>{
 const actorScope=createVerifiedToolActor('automatic-presentation-fixture');
 const prior={Worker:globalThis.Worker,window:globalThis.window,localStorage:globalThis.localStorage,act:globalThis.IS_REACT_ACT_ENVIRONMENT},workers=[],published=[],values=new Map();
 class Worker{sent=[];constructor(){workers.push(this);}postMessage(task){this.sent.push(task);}terminate(){}complete(){const task=this.sent.at(-1);this.onmessage({data:{id:task.id,key:task.key,result:runAutomaticAnalysis(task.input)}});}}
 globalThis.Worker=Worker;globalThis.window=new EventTarget();globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 values.set('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false}));
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'hidden-context',start:0,sequence:'GAATTC'+'C'.repeat(54),source:'SIMULATED',tracks:[]}}),canvas={width:20,height:20},root=createRoot(canvas);let props={state,owner:'hidden-owner',tracks:[],reference:state,range:null,selected:null,presentationVisible:false,onResults:(result,status)=>published.push({result,status})};
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Mounted,props)));};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});assert.equal(globalThis.__automaticPresentationTree,null);assert.equal(workers.length,1);assert.equal(workers[0].sent.length,1);
  await act(async()=>workers[0].complete());assert.equal(globalThis.__automaticPresentationTree,null);assert.ok(published.at(-1).result.motifs);const ready=published.at(-1).result,dispatches=workers[0].sent.length;
  await render({presentationVisible:true});assert.equal(published.at(-1).result,ready);assert.equal(workers[0].sent.length,dispatches);assert.ok(find(globalThis.__automaticPresentationTree,node=>node.type==='section'&&node.props['aria-label']==='Automatic local analysis'));
  const motifs=find(globalThis.__automaticPresentationTree,node=>node.type==='details'&&node.props.open===true&&node.children.some(child=>child?.type==='summary'&&child.children.some(text=>typeof text==='string'&&text.startsWith('Motifs'))));assert.ok(motifs);await act(async()=>motifs.props.onClick({target:{closest:()=>({parentElement:'summary-parent'})},currentTarget:'summary-parent',preventDefault(){}}));
  await render({presentationVisible:false});const draft={...prepareAnalysisDraft(state,null,{start:0,end:1,sequence:'T'},'pending'),owner:props.owner,genome:state.genome,chrom:state.chrom,start:state.start};await render({draft});assert.equal(globalThis.__automaticPresentationTree,null);assert.equal(published.at(-1).result,null,'Old ready predictions are ineligible while hidden');assert.equal(workers.length,1);assert.equal(workers[0].sent.at(-1).input.state.sequence,draft.sequence);
  await act(async()=>workers[0].complete());assert.equal(published.at(-1).result.source.sequence,draft.sequence);await render({presentationVisible:true});assert.ok(find(globalThis.__automaticPresentationTree,node=>node.type==='details'&&node.props.open===false));assert.equal(workers.length,1);assert.equal(JSON.parse(values.get('biolens:automatic-local:v1')).collection,'restriction-v1');
  const raw=JSON.stringify({id:'pending-collection',version:'1',source:'Declared profile fixture',taxon:'Synthetic',motifs:[{id:'pending-motif',version:'1',pfm:{A:[10],C:[1],G:[1],T:[1]},threshold:0}]});let release;const pending=new Promise(resolve=>release=resolve),input=find(globalThis.__automaticPresentationTree,node=>node.type==='input'&&node.props.type==='file');assert.ok(input);const importing=input.props.onChange({target:{files:[{size:raw.length,text:()=>pending}]}});await render({presentationVisible:false});release(raw);await act(async()=>importing);assert.equal(globalThis.__automaticPresentationTree,null);assert.equal(JSON.parse(values.get('biolens:automatic-local:v1')).collection,'pending-collection');await render({presentationVisible:true});assert.equal(find(globalThis.__automaticPresentationTree,node=>node.type==='select'&&node.props.value==='pending-collection').props.value,'pending-collection');assert.equal(workers.length,1);
 }finally{await act(async()=>root.unmount());actorScope.retire();for(const [key,value]of Object.entries(prior)){const name=key==='act'?'IS_REACT_ACT_ENVIRONMENT':key;if(value===undefined)delete globalThis[name];else globalThis[name]=value;}delete globalThis.__automaticPresentationTree;}
});

test('computed reference motif presentation never claims an edited baseline; project comparison and scanner outputs remain intact',async()=>{
 const names=['Worker','window','localStorage','fetch','IS_REACT_ACT_ENVIRONMENT','__automaticPresentationTree'],previous=Object.fromEntries(names.map(name=>[name,globalThis[name]]));
 const flatten=node=>typeof node==='string'?node:node&&typeof node==='object'?(node.children||[]).map(flatten).join(' '):'';
 try{for(const layout of ['studio','immersive'])for(const domain of ['project','reference']){
  const workers=[],published=[],values=new Map();
  class Worker{controls=[];constructor(){workers.push(this);}postMessage(task){if(task.type==='cancel')this.controls.push(task);else this.task=task;}terminate(){}complete(){const task=this.task,result=runAutomaticAnalysis(task.input);this.onmessage({data:{id:task.id,key:task.key,result}});}}
  globalThis.Worker=Worker;globalThis.window=new EventTarget();globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  globalThis.fetch=async address=>{assert.ok(address.startsWith('/api/region?'),'Only generated boundary-halo metadata is requested');const query=new URL(address,'https://generated.invalid').searchParams,start=Number(query.get('start')),end=Number(query.get('end'));return {ok:true,json:async()=>({genome:query.get('genome'),chrom:query.get('chrom'),start,end,sequence:'C'.repeat(end-start)})};};
  values.set('biolens:automatic-local:v1',JSON.stringify({motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false}));
  const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'project-A',start:100,sequence:'GAATTCCCCCCC',source:'SIMULATED',tracks:[]}}),reference={genome:'hg38',chrom:'chr2',start:100,end:112,sequence:state.sequence,source:'SIMULATED'},canvas={width:20,height:20},root=createRoot(canvas);
  try{
   await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
   const props={state,owner:`motif-provenance-${layout}-${domain}`,layout,tracks:[],range:null,selected:null,reference:domain==='reference'?reference:state,browsingReference:domain==='reference',onResults:(result,status)=>published.push({result,status})};
   await act(async()=>root.render(React.createElement(Mounted,props)));
   // Reference halo arrival may supersede the first worker task. Complete the
   // actual latest-only queue, not a manufactured bound result or comparison.
   for(let attempt=0;attempt<3&&published.at(-1)?.status!=='ready';attempt++)await act(async()=>workers[0].complete());
   const result=published.at(-1).result;assert.equal(published.at(-1).status,'ready');assert.equal(result.source.domain,domain);assert.ok(result.motifs.hits.length>0);
   const motifDetails=find(globalThis.__automaticPresentationTree,node=>node.type==='details'&&node.children.some(child=>child?.type==='summary'&&flatten(child).startsWith('Motifs')));assert.ok(motifDetails);
   const prose=flatten(motifDetails),group=find(motifDetails,node=>typeof node.type==='function'&&node.type.name==='MotifGroupedResults');assert.equal(group.props.layer,result.motifs,'Presentation receives the unchanged computed scanner output');
   if(domain==='reference'){assert.ok(prose.includes('Reference predictions only; no edited-baseline comparison was performed.'));assert.doesNotMatch(prose,/Compared with immutable baseline|\d+ (?:gained|lost|retained|changed-score|not-evaluable)/);assert.ok(flatten(globalThis.__automaticPresentationTree).includes('Changing fixed background rescans the loaded reference sequence and available boundary halo.'));assert.doesNotMatch(flatten(globalThis.__automaticPresentationTree),/rescans both baseline and current sequence/);assert.ok(result.motifs.comparison.changes.every(change=>change.type==='retained'),'Existing reference scanner schema was not rewritten');}
   else{assert.ok(prose.includes('Compared with immutable baseline:'));for(const type of ['gained','lost','retained','changed-score','not-evaluable'])assert.ok(prose.includes(`${result.motifs.comparison.changes.filter(change=>change.type===type).length} ${type}`));assert.ok(!prose.includes('Reference predictions only;'));assert.ok(flatten(globalThis.__automaticPresentationTree).includes('Changing fixed background rescans both baseline and current sequence.'));}
   await act(async()=>root.render(React.createElement(Mounted,{...props,reference:domain==='reference'?state:reference,browsingReference:domain!=='reference'})));
   assert.equal(find(globalThis.__automaticPresentationTree,node=>typeof node.type==='function'&&node.type.name==='MotifGroupedResults'),null,'A new source/domain cannot relabel the previous admitted result while pending');
   assert.equal(published.at(-1).result,null);
  }finally{await act(async()=>root.unmount());}
 }}finally{for(const name of names)if(previous[name]===undefined)delete globalThis[name];else globalThis[name]=previous[name];}
});
