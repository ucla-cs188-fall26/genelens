import {automaticAnalysisSourceManifest,automaticAnalysisStateFrame} from '../shared/automatic-input-state-frame.js';
import {useNavigationLayerProducer} from '../src/use-navigation-layer-producer.js';
import {automaticLayerPlan} from '../shared/navigation-layer-producers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import React,{act,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from '@react-three/fiber';
import {bindLocalResult,transcriptModel,runAutomaticAnalysis} from '../shared/automatic-analysis.js';
import {createLatestOnlyController} from '../shared/latest-only-controller.js';
import {createPrimitiveExecutionKeyReader} from '../shared/primitive-execution-key-reader.js';
import {localExecutionDependencies} from '../shared/local-execution-memo.js';
import {transcriptSelectionKey} from '../shared/transcript-selection.js';
import {transcriptReferenceIntervals,localReferenceRequestIdentities} from '../shared/transcript-reference.js';
import {bindSelectionOnlyResult} from '../shared/selection-only-binding.js';
import {phaseDiagnosticTask,recordWorkerPhase,recordPhasePublication} from '../shared/phase-diagnostic.js';
import {recordOrdinaryTranscriptInputs,transcriptDiagnosticEnabled} from '../shared/transcript-dependency-diagnostic.js';
import {createOrdinaryReferenceLeaseOwner} from '../shared/ordinary-reference-lease-owner.js';

// Actual exported hook, extracted by AST. Only browser Worker delivery and the
// native host renderer are controlled; controller/key/science bindings are real.
const source=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8');
const declaration=parse(source,{sourceType:'module',plugins:['jsx']}).program.body
 .filter(node=>node.type==='ExportNamedDeclaration'&&node.declaration?.id?.name==='useAutomaticAnalysis');
assert.equal(declaration.length,1);
const bindings={automaticAnalysisSourceManifest,automaticAnalysisStateFrame,useNavigationLayerProducer,automaticLayerPlan,createOrdinaryReferenceLeaseOwner,useEffect,useLayoutEffect,useMemo,useRef,useState,bindLocalResult,transcriptModel,
 createLatestOnlyController,createPrimitiveExecutionKeyReader,localExecutionDependencies,
 transcriptSelectionKey,transcriptReferenceIntervals,localReferenceRequestIdentities,
 bindSelectionOnlyResult,phaseDiagnosticTask,recordWorkerPhase,recordPhasePublication,recordOrdinaryTranscriptInputs,transcriptDiagnosticEnabled,
 EMPTY_MODELS:[],EMPTY_SEGMENTS:[]};
const body=source.slice(declaration[0].declaration.start,declaration[0].declaration.end)
 .replaceAll('import.meta.url',JSON.stringify(new URL('../src/AutomaticAnalysis.jsx',import.meta.url).href));
const useActualHook=new Function(...Object.keys(bindings),body+';return useAutomaticAnalysis;')(...Object.values(bindings));
const settings={motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false,suppressTranscriptLayer:true};
const initial=()=>({state:{genome:'custom',chrom:'construct',start:0,sequence:'GAATTCACGT',reference:'GAATTCACGT',sourceVersion:'v1'},owner:'workspace',taskOwner:{},settings,isSourceCurrent:()=>true});
async function fixture(run){
 const prior={Worker:globalThis.Worker,window:globalThis.window,act:globalThis.IS_REACT_ACT_ENVIRONMENT},workers=[];
 let latest,closed=false;const canvas={width:10,height:10},root=createRoot(canvas);
 class ControlledWorker{
  constructor(){this.posts=[];this.terminated=false;workers.push(this);}
  postMessage(message){assert.equal(this.terminated,false,'no posting to retired Worker');if(this.throwCancel&&message.type==='cancel')throw Error('Controlled cancellation transport failure');this.posts.push(structuredClone(message));}
  terminate(){this.terminated=true;}
  deliver(message){this.onmessage?.({data:message});}
 }
 function Harness(props){latest=useActualHook(props);return null;}
 try{
  globalThis.Worker=ControlledWorker;globalThis.window={};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});
  const render=async props=>{await act(async()=>root.render(React.createElement(Harness,props)));};
  await run({workers,render,setWorker:value=>{globalThis.Worker=value;},restoreWorker:()=>{globalThis.Worker=ControlledWorker;},get value(){return latest;},async deliver(worker,message){await act(async()=>worker.deliver(message));},async close(){await act(async()=>root.unmount());closed=true;}});
 }finally{
  try{if(!closed)await act(async()=>root.unmount());for(const worker of workers)assert.equal(worker.terminated,true,'all owned worker incarnations terminate');}
  finally{for(const [key,value]of Object.entries({Worker:prior.Worker,window:prior.window,IS_REACT_ACT_ENVIRONMENT:prior.act})){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
 }
}
const requests=worker=>worker.posts.filter(message=>message.type!=='cancel');

test('actual genomic primer hook without Worker retains explicit failure and owned retry rather than synchronous fallback',()=>fixture(async f=>{
 const sequence='ACGT'.repeat(200),props={...initial(),state:{...initial().state,sequence,reference:sequence},range:{start:300,end:350},settings:{...settings,motifs:false,orfs:false,guides:false,primers:true,primerTemplate:'genomic',primerLength:20}};
 f.setWorker(undefined);await f.render(props);assert.equal(f.workers.length,0);assert.equal(f.value.status,'failed');assert.equal(f.value.result,null);
 f.restoreWorker();await f.render({...props,layout:'immersive'});assert.equal(f.workers.length,0,'no automatic retry or blocking mainthread fallback');await act(async()=>f.value.runNow());assert.equal(f.workers.length,1);
 const old=f.workers[0],task=requests(old)[0],literal=old.onmessage;assert.equal(task.input.settings.primers,true);assert.equal(task.input.settings.primerTemplate,'genomic');
 await f.render({...props,taskOwner:{}});assert.equal(old.terminated,true);await act(async()=>literal({data:{id:task.id,key:task.key,result:runAutomaticAnalysis(task.input)}}));assert.equal(f.value.result,null);
 const current=f.workers[1],latest=requests(current)[0];await f.deliver(current,{id:latest.id,key:latest.key,result:runAutomaticAnalysis(latest.input)});assert.equal(f.value.status,'ready');assert.equal(f.value.result.primers.template,'genomic working sequence');
}));

test('actual ORF hook without Worker reports failure and only explicit current-owner retry can publish',()=>fixture(async f=>{
 const props={...initial(),settings:{...settings,motifs:false,orfs:true,orfMinLength:3}};f.setWorker(undefined);
 await f.render(props);assert.equal(f.workers.length,0);assert.equal(f.value.status,'failed');assert.equal(f.value.result,null);
 f.restoreWorker();await f.render({...props,layout:'immersive'});assert.equal(f.workers.length,0,'no invisible fallback or automatic retry');
 await act(async()=>f.value.runNow());assert.equal(f.workers.length,1);const old=f.workers[0],task=requests(old)[0],captured=old.onmessage;
 await f.render({...props,taskOwner:{}});assert.equal(old.terminated,true);
 await act(async()=>captured({data:{id:task.id,key:task.key,result:runAutomaticAnalysis(task.input)}}));assert.equal(f.value.result,null);
 const current=f.workers[1],latest=requests(current)[0];await f.deliver(current,{id:latest.id,key:latest.key,result:runAutomaticAnalysis(latest.input)});assert.equal(f.value.status,'ready');
}));
test('actual hook requests one matching cancellation, ignores unknown/stale ACK, and publishes newest real science only',()=>fixture(async f=>{
 const props=initial();await f.render(props);const worker=f.workers[0],old=requests(worker)[0];assert.ok(old);
 const next={...props,state:{...props.state,sequence:'GAATTCACGA'}};await f.render(next);
 assert.deepEqual(worker.posts.filter(message=>message.type==='cancel'),[{type:'cancel',id:old.id}]);
 assert.equal(requests(worker).length,1,'replacement waits for matching ACK');
 await f.deliver(worker,{id:999,cancelled:true});assert.equal(requests(worker).length,1);
 await f.deliver(worker,{id:old.id,key:old.key,cancelled:true});const newest=requests(worker)[1];assert.ok(newest);
 await f.deliver(worker,{id:old.id,key:old.key,cancelled:true});assert.equal(requests(worker).length,2);
 await f.deliver(worker,{id:newest.id,key:newest.key,result:runAutomaticAnalysis(newest.input)});
 assert.equal(f.value.status,'ready');assert.equal(f.value.result.source.sequence,next.state.sequence);
}));
test('actual owner/source-session retirement terminates private worker cache and captured old delivery cannot publish into new incarnation',()=>fixture(async f=>{
 const props=initial();await f.render(props);const old=f.workers[0],request=requests(old)[0],captured=old.onmessage;
 await f.render({...props,taskOwner:{}});
 assert.equal(old.terminated,true,'actor/session private cache cannot survive owner replacement');assert.equal(f.workers.length,2);
 await act(async()=>captured({data:{id:request.id,key:request.key,result:runAutomaticAnalysis(request.input)}}));
 assert.equal(f.value.status,'pending');assert.equal(f.value.result,null);
 const current=f.workers[1],task=requests(current)[0];await f.deliver(current,{id:task.id,key:task.key,result:runAutomaticAnalysis(task.input)});assert.equal(f.value.status,'ready');
 const currentDelivery=current.onmessage;await f.close();await act(async()=>currentDelivery({data:{id:task.id,key:task.key,cancelled:true}}));
}));
test('App passes actual opaque scientificTaskOwner through AutomaticAnalysis into the actual hook',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 const nodes=[];function visit(value){if(!value||typeof value!=='object')return;if(value.type)nodes.push(value);for(const [key,child]of Object.entries(value))if(key!=='loc'&&key!=='extra'){if(Array.isArray(child))child.forEach(visit);else visit(child);}}
 visit(parse(app,{sourceType:'module',plugins:['jsx']}));
 const invocations=nodes.filter(node=>node.type==='JSXOpeningElement'&&node.name?.name==='AutomaticAnalysis');assert.equal(invocations.length,1);
 const prop=invocations[0].attributes.find(attr=>attr.name?.name==='taskOwner');assert.equal(prop?.value?.expression?.name,'scientificTaskOwner','verified App actor/auth/load/history scope must reach panel');
 const panelNodes=[];function collect(value){if(!value||typeof value!=='object')return;if(value.type)panelNodes.push(value);for(const [key,child]of Object.entries(value))if(key!=='loc'&&key!=='extra'){if(Array.isArray(child))child.forEach(collect);else collect(child);}}
 collect(parse(source,{sourceType:'module',plugins:['jsx']}));const calls=panelNodes.filter(node=>node.type==='CallExpression'&&node.callee?.name==='useAutomaticAnalysis');assert.equal(calls.length,1);
 const forwarded=calls[0].arguments[0].properties.find(prop=>prop.key?.name==='taskOwner');assert.equal(forwarded?.value?.name,'taskOwner','panel must forward exact opaque scope, not workspace string');
});
test('same actor new verified source predicate retires private worker, including equal-key ABA',()=>fixture(async f=>{
 const props=initial();await f.render(props);const old=f.workers[0];
 await f.render({...props,isSourceCurrent:()=>true});assert.equal(old.terminated,true);assert.equal(f.workers.length,2);
 await f.render(props);assert.equal(f.workers[1].terminated,true);assert.equal(f.workers.length,3);
}));
test('presentation/layout/containment and compatible coverage changes do not cancel or restart exact scientific input',()=>fixture(async f=>{
 const props=initial();await f.render(props);const worker=f.workers[0],task=requests(worker)[0];
 await f.render({...props,layout:'immersive',containment:'secondary',coverage:{scope:'compatible cached viewport'}});
 assert.equal(f.workers.length,1);assert.equal(worker.terminated,false);assert.deepEqual(worker.posts,[task]);
 await f.deliver(worker,{id:task.id,key:task.key,result:runAutomaticAnalysis(task.input)});assert.equal(f.value.status,'ready');
 await f.render({...props,layout:'studio',containment:'primary'});assert.equal(worker.posts.length,1);assert.equal(f.value.status,'ready');
}));
test('throwing cancellation transport terminates owned worker, suppresses stale callbacks, and recreates only on explicit run',()=>fixture(async f=>{
 const props=initial();await f.render(props);const worker=f.workers[0],old=requests(worker)[0],captured=worker.onmessage;worker.throwCancel=true;
 const next={...props,state:{...props.state,sequence:'GAATTCACGA'}};await f.render(next);
 assert.equal(worker.terminated,true);assert.equal(f.workers.length,1,'broken worker is not silently recreated');assert.equal(f.value.status,'failed');assert.match(f.value.error,/run again/);
 await act(async()=>captured({data:{id:old.id,key:old.key,result:runAutomaticAnalysis(old.input)}}));assert.equal(f.value.status,'failed');assert.equal(f.value.result,null);
 await f.render({...next,layout:'immersive'});assert.equal(f.workers.length,1);
 await act(async()=>f.value.runNow());assert.equal(f.workers.length,2);const current=f.workers[1],task=requests(current)[0];assert.equal(task.input.state.sequence,next.state.sequence);
 await f.deliver(current,{id:task.id,key:task.key,result:runAutomaticAnalysis(task.input)});assert.equal(f.value.status,'ready');
}));

test('actual full canonical worker computation supplies ready enabled layers; selection and paused replacement cannot inherit completion',()=>fixture(async f=>{const props=initial();await f.render(props);assert.equal(f.value.navigationLayers.read().complete,false);const pendingPlan=f.value.navigationLayers.planIdentity;const worker=f.workers[0],task=requests(worker)[0],scientific=runAutomaticAnalysis(task.input);assert.equal(scientific.layerStates.motifs.status,'ready');await f.deliver(worker,{id:task.id,key:task.key,result:scientific});const cached=f.value.navigationLayers.read();assert.equal(cached.complete,true);assert.equal(f.value.navigationLayers.planIdentity,pendingPlan,'physical worker completion does not replace configured plan identity');assert.equal(f.value.navigationLayers.read(),cached,'frame polling does not rebuild automatic metadata');assert.deepEqual(f.value.navigationLayers.read().layers,[{id:'motifs',status:'ready'}]);const retained=f.value.navigationLayers;await f.render({...props,settings:{...settings,paused:true}});assert.equal(retained.read(),null);assert.equal(f.value.navigationLayers.read().complete,false);}));
