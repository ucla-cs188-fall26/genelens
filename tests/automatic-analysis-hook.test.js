import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {initialState,applyAction} from '../shared/model.js';
import {prepareAnalysisDraft,localExecutionKey as keyOracle} from '../shared/automatic-analysis.js';
import {collectImportedVariants,prepareVariantRequest} from '../shared/variant-consequences.js';

// Mount the exact production hook with React's real effects/reconciler. Only
// Worker transport and the renderer are fake; dependencies and queue are real.
const require=createRequire(import.meta.url);
const source=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8');
const start=source.indexOf('export function useAutomaticAnalysis(');
const end=source.indexOf('export default function AutomaticAnalysis(',start);
assert.ok(start>=0&&end>start);
const imports=[
  ['{automaticAnalysisSourceManifest,automaticAnalysisStateFrame}','automatic-input-state-frame.js'],
  ['{automaticLayerPlan}','navigation-layer-producers.js'],
  ['{createOrdinaryReferenceLeaseOwner}','ordinary-reference-lease-owner.js'],
  ['{bindLocalResult,transcriptModel}','automatic-analysis.js'],
  ['{createPrimitiveExecutionKeyReader as originalKeyReader}','primitive-execution-key-reader.js'],
  ['{bindSelectionOnlyResult}','selection-only-binding.js'],
  ['{createLatestOnlyController}','latest-only-controller.js'],
  ['{transcriptSelectionKey}','transcript-selection.js'],
  ['{transcriptReferenceIntervals,localReferenceRequestIdentities}','transcript-reference.js'],
  ['{localExecutionDependencies}','local-execution-memo.js'],
  ['{recordOrdinaryTranscriptInputs,transcriptDiagnosticEnabled}','transcript-dependency-diagnostic.js'],
  ['{phaseDiagnosticTask,recordWorkerPhase}','phase-diagnostic.js'],
].map(([names,file])=>`import ${names} from ${JSON.stringify(new URL('../shared/'+file,import.meta.url).href)};`).join('\n');
const workerURL="new URL('./automatic-analysis.worker.js',import.meta.url)";
const hook=source.slice(start,end);
assert.equal(hook.split(workerURL).length,2);
const body=`import {useEffect,useLayoutEffect,useMemo,useRef,useState} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
${imports}
import {useNavigationLayerProducer} from ${JSON.stringify(new URL('../src/use-navigation-layer-producer.js',import.meta.url).href)};
const EMPTY_MODELS=[],EMPTY_SEGMENTS=[];
export const measurements={keyCalls:0,readers:[]};
function createPrimitiveExecutionKeyReader(){const reader=originalKeyReader();measurements.readers.push(reader);return {...reader,read(){throw Error('Mounted execution-only consumer must not build the discarded dependency key');},readExecutionKey(input){measurements.keyCalls++;return reader.readExecutionKey(input);}};}
${hook.replace(workerURL,JSON.stringify(new URL('../src/automatic-analysis.worker.js',import.meta.url).href))}`;
const {useAutomaticAnalysis,measurements}=await import('data:text/javascript;base64,'+Buffer.from(body).toString('base64'));
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

test('mounted range changes reuse primitive slots while owner changes reject late results',async()=>{
 const previousWorker=globalThis.Worker,workers=[];
 class Worker{sent=[];controls=[];constructor(){workers.push(this);}postMessage(task){(task.type==='cancel'?this.controls:this.sent).push(task);}terminate(){this.terminated=true;}complete(task){this.onmessage({data:{id:task.id,key:task.key,result:{owner:task.input.owner,source:{revision:task.input.state.sequenceRevision.id}}}});}}
 globalThis.Worker=Worker;
 const canvas={width:100,height:100},root=createRoot(canvas);let visible;
 let props={state:{sequence:'ACGT'.repeat(25000),reference:'ACGT'.repeat(25000),genome:'custom',chrom:'x',start:0,sequenceRevision:{id:'r',segments:[]}},owner:'one',settings:{motifs:true},range:null};
 function Harness(){visible=useAutomaticAnalysis(props);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness)));};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:100,height:100,top:0,left:0},frameloop:'never',dpr:1});
  const initialReaders=measurements.readers.length;await render({});
  const reader=measurements.readers.at(-1),worker=workers[0];
  for(let index=0;index<4;index++){
   const task=worker.sent.at(-1);assert.equal(task.key,keyOracle(task.input));await act(async()=>worker.complete(task));
   const calls=measurements.keyCalls;await render({range:{start:index,end:index+2}});assert.equal(measurements.keyCalls,calls+1);
  }
  const previous=worker.sent.at(-1);await render({owner:'two'});assert.equal(visible.result,null);
  await act(async()=>worker.complete(previous));assert.equal(visible.result,null,'Previous owner completion cannot publish');
  assert.equal(worker.terminated,true,'owner change retires private worker cache');assert.equal(workers.length,2);
  const currentWorker=workers.at(-1),latest=currentWorker.sent.at(-1);assert.equal(latest.input.owner,'two');assert.notEqual(latest.key,previous.key);assert.equal(latest.key,keyOracle(latest.input));
  await act(async()=>currentWorker.complete(latest));assert.equal(visible.result.owner,'two');
  assert.equal(measurements.readers.length,initialReaders+1,'One bounded reader per mounted hook');
  assert.deepEqual(reader.diagnostics(),{primitiveEncodings:{sequence:1,reference:1},retainedSlots:2});
  await act(async()=>root.render(null));await render({});assert.equal(measurements.readers.length,initialReaders+2);
  assert.notEqual(measurements.readers.at(-1),reader,'Remount owns fresh slots');
  assert.deepEqual(measurements.readers.at(-1).diagnostics(),{primitiveEncodings:{sequence:1,reference:1},retainedSlots:2});
 }finally{await act(async()=>root.unmount());if(previousWorker===undefined)delete globalThis.Worker;else globalThis.Worker=previousWorker;}
});

test('parent-equivalent empty imported variants survive dense compact acknowledgment without key serialization',async()=>{
 const previousWorker=globalThis.Worker,workers=[];
 class Worker{sent=[];constructor(){workers.push(this);}postMessage(task){this.sent.push(task);}terminate(){}complete(task){this.onmessage({data:{id:task.id,key:task.key,result:{source:{revision:task.input.state.sequenceRevision.id}}}});}}
 globalThis.Worker=Worker;
 const canvas={width:100,height:100},root=createRoot(canvas);let props,visible,currentInputRequest;
 function Parent(){
  const imported=React.useMemo(()=>collectImportedVariants(props.workingState.tracks,props.workingState.overlays),[props.workingState.tracks,props.workingState.overlays]);
  const request=React.useMemo(()=>prepareVariantRequest(props.state,imported.records,props.sample),[imported.records,props.sample,props.state.genome,props.state.chrom,props.state.start,props.state.reference.length]);
  currentInputRequest=request;visible=useAutomaticAnalysis({...props,variantRequest:request});return null;
 }
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Parent)));};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:100,height:100,top:0,left:0},frameloop:'never',dpr:1});
  const tracks=[{id:'genes',features:Array.from({length:400},(_,i)=>({start:i*240,end:i*240+200}))},{id:'signal',features:Array.from({length:2000},(_,i)=>({start:i*50,end:i*50+40,value:i%19}))}];
  const base=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'x',start:0,sequence:'ACGT'.repeat(25000),tracks}}),edit={start:0,end:1,sequence:'T'};
  const draft={...base,...prepareAnalysisDraft(base,null,edit,'draft'),draftMappingUnknown:false},ack=applyAction(base,{id:'durable',type:'edit',payload:edit});
  props={state:draft,workingState:base,owner:'one',settings:{motifs:true},sample:'',range:null};await render({});const worker=workers[0],task=worker.sent[0];await act(async()=>worker.complete(task));const calls=measurements.keyCalls,request=currentInputRequest;
  await render({state:ack,workingState:ack});assert.equal(measurements.keyCalls,calls);assert.equal(currentInputRequest,request);assert.equal(worker.sent.length,1);assert.equal(visible.result.source.revision,'durable');assert.equal(task.key,keyOracle({...task.input,state:{...task.input.state,...ack},variantRequest:currentInputRequest}));
  const variant={id:'v',genome:'custom',chrom:'x',start:0,reference:'A',alternates:['T'],genotype:{sample:'s',alleles:[1],phased:false}};
  for(const patch of [
   {workingState:{...ack,tracks:[...ack.tracks,{id:'vcf',features:[{details:{variantRecords:[variant]}}]}]}},
   {sample:'s'},
   {state:{...ack,chrom:'other'}},
   {state:{...ack,sourceVersion:'v2'}},
   {workingState:ack}
  ]){const before=measurements.keyCalls;await render(patch);assert.equal(measurements.keyCalls,before+1);const latest=worker.sent.at(-1);assert.equal(latest.key,keyOracle(latest.input));await act(async()=>worker.complete(latest));}
 }finally{await act(async()=>root.unmount());if(previousWorker===undefined)delete globalThis.Worker;else globalThis.Worker=previousWorker;}
});

test('mounted exact mapping memo skips equal draft acknowledgment keys but rebinds current revision',async()=>{
 const previousWorker=globalThis.Worker,workers=[];
 class Worker {sent=[];constructor(){workers.push(this);}postMessage(task){this.sent.push(task);}terminate(){}complete(task){this.onmessage({data:{id:task.id,key:task.key,result:{source:{revision:task.input.state.sequenceRevision.id},transcript:{revision:task.input.state.sequenceRevision.id,origin:{revision:task.input.state.sequenceRevision.id}}}}});}}
 globalThis.Worker=Worker;
 const canvas={width:100,height:100},root=createRoot(canvas);let props,visible;
 function Harness(){visible=useAutomaticAnalysis(props);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness)));};
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:100,height:100,top:0,left:0},frameloop:'never',dpr:1});
  for(const kind of ['substitution','reverse','restored','insertion']){
   await act(async()=>root.render(null));
   let base=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'x',start:0,sequence:'ACGT'.repeat(20),tracks:[]}});
   if(kind==='reverse')base={...base,sequenceRevision:{...base.sequenceRevision,segments:base.sequenceRevision.segments.map(s=>({...s,orientation:'-'}))}};
   const edit=kind==='insertion'?{start:2,end:2,sequence:'GG'}:{start:2,end:3,sequence:'T',...(kind==='restored'?{restoreSegments:[{id:'restored',offset:1,length:1,referenceStart:null,orientation:'-'}]}:{})};
   const draft={...base,...prepareAnalysisDraft(base,null,edit,'draft'),draftMappingUnknown:false};
   const durable=applyAction(base,{id:'durable',type:'edit',payload:edit});
   props={state:draft,owner:'one',settings:{motifs:true},range:null,enabled:true};await render({});
   const worker=workers.at(-1),task=worker.sent[0];assert.equal(task.key,keyOracle(task.input));
   await act(async()=>worker.complete(task));const calls=measurements.keyCalls;
   for(let i=0;i<5;i++)await render({state:{...draft,view:{center:i}}});assert.equal(measurements.keyCalls,calls);
   await render({state:durable});
   const equal=JSON.stringify(draft.sequenceRevision.segments)===JSON.stringify(durable.sequenceRevision.segments);
   if(equal){assert.equal(measurements.keyCalls,calls);assert.equal(worker.sent.length,1);assert.equal(visible.result.source.revision,'durable');assert.equal(visible.result.transcript.origin.revision,'durable');}
   else {assert.equal(measurements.keyCalls,calls+1);assert.equal(worker.sent.length,2);assert.equal(visible.result,null);await act(async()=>worker.complete(worker.sent[1]));}
   for(const change of [
    state=>({...state,sequenceRevision:{...state.sequenceRevision,segments:[...state.sequenceRevision.segments].reverse()}}),
    state=>({...state,sequenceRevision:{...state.sequenceRevision,segments:state.sequenceRevision.segments.map((s,i)=>i? s:{...s,extraProvenance:'new'})}}),
    state=>({...state,sourceVersion:'new-release'})
   ]){const before=measurements.keyCalls;await render({state:change(props.state)});assert.equal(measurements.keyCalls,before+1);const sent=worker.sent.at(-1);assert.equal(sent.key,keyOracle(sent.input));await act(async()=>worker.complete(sent));}
   const before=measurements.keyCalls;await render({settings:{motifs:true,profileThreshold:4}});assert.equal(measurements.keyCalls,before+1);
  }
 }finally{await act(async()=>root.unmount());if(previousWorker===undefined)delete globalThis.Worker;else globalThis.Worker=previousWorker;}
});

test('mounted automatic hook dispatches after commit without timer; latest key, owner, pause, replay and disposal stay safe',async()=>{
  const previousWorker=globalThis.Worker,workers=[],requests=[];
  class FakeWorker {
    sent=[];controls=[];terminated=false;
    constructor(){workers.push(this);}
    postMessage(task){assert.equal(this.terminated,false);if(task.type==='cancel')this.controls.push(task);else{this.sent.push(task);requests.push(task);}}
    terminate(){this.terminated=true;}
    complete(task){this.onmessage({data:{id:task.id,key:task.key,result:{owner:task.input.owner,source:{revision:task.input.state.sequenceRevision.id},value:task.input.state.sequence}}});}
  }
  globalThis.Worker=FakeWorker;
  const canvas={width:100,height:100},root=createRoot(canvas);
  const base={sequence:'ACGT',reference:'ACGT',genome:'custom',chrom:'test',start:0,sequenceRevision:{id:'seed',segments:[]}};
  let props={state:base,owner:'one',settings:{motifs:true},range:null,enabled:true},visible;
  const observed=[];
  function Harness(){visible=useAutomaticAnalysis(props);observed.push(visible.result);return null;}
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness)));};
  const change=sequence=>({state:{...base,sequence,sequenceRevision:{...base.sequenceRevision,id:sequence}}});
  try {
    await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:100,height:100,top:0,left:0},frameloop:'never',dpr:1});
    // No wall-time sleep/timer flush is used: act flushes the actual effects.
    await render({});let worker=workers[0];assert.equal(requests.length,1);
    await render({});assert.equal(requests.length,1,'unchanged key dispatches once');
    await render(change('TCGT'));await render(change('GCGT'));await render(change('CCGT'));
    assert.equal(requests.length,1,'one in-flight scientific transport');assert.equal(worker.controls.length,1,'one finite cancel for obsolete active task');assert.equal(visible.result,null);
    await act(async()=>worker.complete(requests[0]));
    assert.equal(requests.length,2);assert.equal(requests[1].input.state.sequence,'CCGT');
    assert.equal(visible.result,null,'old completion never publishes');
    await act(async()=>worker.complete(requests[1]));assert.equal(visible.result.value,'CCGT');
    await render(change('CAGT'));await render({owner:'two'});
    assert.equal(worker.terminated,true);assert.equal(workers.length,2);assert.equal(requests.length,4);assert.equal(visible.result,null);
    await act(async()=>worker.complete(requests[2]));
    assert.equal(requests.length,4);assert.equal(requests[3].input.owner,'two');worker=workers.at(-1);
    assert.equal(visible.result,null,'old owner never publishes');
    await render({...change('CATG'),settings:{motifs:true,paused:true}});
    await act(async()=>worker.complete(requests[3]));assert.equal(requests.length,4);assert.equal(visible.result,null);
    await render({enabled:false,settings:{motifs:true}});assert.equal(requests.length,4,'replay never dispatches');
    await render({enabled:true});assert.equal(requests.length,5);
    await render({...change('TATG'),enabled:false});
    await act(async()=>worker.complete(requests[4]));assert.equal(requests.length,5);
    await render({enabled:true,settings:{motifs:true,catalogPending:true}});assert.equal(requests.length,5);
    await render({settings:{motifs:true}});assert.equal(requests.length,6);
    await render({settings:{motifs:true,catalogPending:true}});
    await act(async()=>worker.complete(requests[5]));assert.equal(requests.length,6);assert.equal(visible.result,null);
    await render({settings:{motifs:true}});assert.equal(requests.length,7,'catalog-only resume dispatches');
    await render({settings:{motifs:true,paused:true}});
    await act(async()=>worker.complete(requests[6]));assert.equal(requests.length,7);assert.equal(visible.result,null);
    await render({settings:{motifs:true}});assert.equal(requests.length,8,'pause-only resume dispatches');
    await render(change('AATG'));
    await act(async()=>root.render(null));assert.equal(worker.terminated,true);
    const count=observed.length;await act(async()=>worker.complete(requests[7]));
    assert.equal(requests.length,8);assert.equal(observed.length,count,'unmounted completion cannot publish/drain');
    assert.ok(observed.filter(Boolean).every(result=>result.value==='CCGT'));
    await render({});assert.equal(workers.length,3);assert.equal(workers[2].sent.length,1,'remount gets fresh transport');
  } finally {
    await act(async()=>root.unmount());
    if(previousWorker===undefined)delete globalThis.Worker;else globalThis.Worker=previousWorker;
  }
});
