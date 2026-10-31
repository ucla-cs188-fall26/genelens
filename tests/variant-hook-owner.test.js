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
import {recordOrdinaryTranscriptInputs,transcriptDiagnosticEnabled} from '../shared/transcript-dependency-diagnostic.js';
import {createOrdinaryReferenceLeaseOwner} from '../shared/ordinary-reference-lease-owner.js';
import {bindSelectionOnlyResult} from '../shared/selection-only-binding.js';
import {phaseDiagnosticTask,recordWorkerPhase,recordPhasePublication} from '../shared/phase-diagnostic.js';

// Actual exported hook, extracted by AST. Only browser Worker delivery and the
// native host renderer are controlled; controller/key/science bindings are real.
const source=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8');
const declaration=parse(source,{sourceType:'module',plugins:['jsx']}).program.body
 .filter(node=>node.type==='ExportNamedDeclaration'&&node.declaration?.id?.name==='useAutomaticAnalysis');
assert.equal(declaration.length,1);
const bindings={automaticAnalysisSourceManifest,automaticAnalysisStateFrame,useNavigationLayerProducer,automaticLayerPlan,createOrdinaryReferenceLeaseOwner,useEffect,useLayoutEffect,useMemo,useRef,useState,bindLocalResult,transcriptModel,
 createLatestOnlyController,createPrimitiveExecutionKeyReader,localExecutionDependencies,
 transcriptSelectionKey,transcriptReferenceIntervals,localReferenceRequestIdentities,
 recordOrdinaryTranscriptInputs,transcriptDiagnosticEnabled,bindSelectionOnlyResult,phaseDiagnosticTask,recordWorkerPhase,recordPhasePublication,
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
test('actual variant hook without Worker exposes failure, preserves current owner retry and rejects retired delivery',()=>fixture(async f=>{
 const sequence='ATGAAACCCTAA',tx={id:'tx',strand:'+',geneticCode:1,cdsStart:0,cdsEnd:12,exons:[{start:0,end:12}]};
 const state={...initial().state,sequence,reference:sequence};
 const records=[{id:'record',genome:'custom',chrom:'construct',start:3,reference:'A',alternates:['G'],genotype:{sample:'sample',phased:true,phaseSet:'set',alleles:[1,0]}}];
 const {prepareVariantRequest}=await import('../shared/variant-consequences.js');
 const props={...initial(),state,parsedSelected:tx,transcripts:[tx],variantRequest:prepareVariantRequest(state,records,'sample'),settings:{motifs:false,orfs:false,guides:false,primers:false}};
 f.setWorker(undefined);await f.render(props);assert.equal(f.value.status,'failed');assert.equal(f.value.result,null);assert.equal(f.workers.length,0);
 f.restoreWorker();await f.render({...props,layout:'immersive'});assert.equal(f.workers.length,0,'No fallback or automatic retry');
 await act(async()=>f.value.runNow());const old=f.workers[0],task=requests(old)[0],delivery=old.onmessage;
 await f.render({...props,taskOwner:{}});assert.equal(old.terminated,true);
 await act(async()=>delivery({data:{id:task.id,key:task.key,result:runAutomaticAnalysis(task.input)}}));assert.equal(f.value.result,null);
 const current=f.workers[1],latest=requests(current)[0];await f.deliver(current,{id:latest.id,key:latest.key,result:runAutomaticAnalysis(latest.input)});assert.equal(f.value.status,'ready');assert.equal(f.value.result.variantConsequences.status,'ready');assert.equal(f.value.result.variantConsequences.interpretations.length,2);
 const retired=current.onmessage;await f.close();await act(async()=>retired({data:{id:latest.id,key:latest.key,result:runAutomaticAnalysis(latest.input)}}));
}));
