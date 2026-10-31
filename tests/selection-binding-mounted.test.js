import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {runAutomaticAnalysis,MOTIF_COLLECTIONS} from '../shared/automatic-analysis.js';
const require=createRequire(import.meta.url);
const source=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8');
const body=source.slice(source.indexOf('export function useAutomaticAnalysis('),source.indexOf('export default function AutomaticAnalysis(')).replace("new URL('./automatic-analysis.worker.js',import.meta.url)","'controlled-worker'");
const imports=[['automatic-input-state-frame','automaticAnalysisSourceManifest,automaticAnalysisStateFrame'],['navigation-layer-producers','automaticLayerPlan'],['ordinary-reference-lease-owner','createOrdinaryReferenceLeaseOwner'],['automatic-analysis','bindLocalResult,transcriptModel'],['primitive-execution-key-reader','createPrimitiveExecutionKeyReader'],['selection-only-binding','bindSelectionOnlyResult'],['latest-only-controller','createLatestOnlyController'],['transcript-selection','transcriptSelectionKey'],['transcript-reference','transcriptReferenceIntervals,localReferenceRequestIdentities'],['local-execution-memo','localExecutionDependencies'],['transcript-dependency-diagnostic','recordOrdinaryTranscriptInputs,transcriptDiagnosticEnabled'],['phase-diagnostic','phaseDiagnosticTask,recordWorkerPhase,recordPhasePublication']].map(([file,names])=>`import {${names}} from ${JSON.stringify(new URL('../shared/'+file+'.js',import.meta.url).href)};`).join('\n');
const moduleText=`import {useMemo,useState,useRef,useEffect,useLayoutEffect} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};\nimport {useNavigationLayerProducer} from ${JSON.stringify(new URL('../src/use-navigation-layer-producer.js',import.meta.url).href)};\n${imports}\nconst EMPTY_MODELS=[],EMPTY_SEGMENTS=[];\n${body}`;
const {useAutomaticAnalysis}=await import('data:text/javascript;base64,'+Buffer.from(moduleText).toString('base64'));
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test('mounted production hook retains project motifs only for actual selection changes, preserves full bind identity and latest request ownership',async()=>{
  const originalWorker=globalThis.Worker,workers=[];
  class ControlledWorker{constructor(){workers.push(this);this.tasks=[];}postMessage(task){this.tasks.push(task);}terminate(){this.terminated=true;}complete(task){this.onmessage({data:{id:task.id,key:task.key,result:runAutomaticAnalysis(task.input),dispatchedInput:{owner:'forged'},refreshNonce:99}});}}
  globalThis.Worker=ControlledWorker;
  const canvas={width:32,height:32},root=createRoot(canvas);let current;
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:32,height:32,top:0,left:0},frameloop:'never',dpr:1});
  function Harness(props){current=useAutomaticAnalysis(props);return null;}
  const state={sequence:'ACGTACGTACGTACGT',reference:'ACGTACGTACGTACGT',genome:'custom',chrom:'construct',start:0,sequenceRevision:{id:'draft',segments:[]}};
  let props={state,owner:'A',domain:'project',range:{start:0,end:2},settings:{motifs:true,collection:MOTIF_COLLECTIONS[0].id,layers:{}}};
  const render=async()=>act(async()=>root.render(React.createElement(Harness,props)));
  try{
    await render();const worker=workers[0];await act(async()=>worker.complete(worker.tasks[0]));
    assert.equal(current.status,'ready');const original=current.result;assert.ok(original.motifs);
    props={...props,range:{start:3,end:7}};await render();
    assert.equal(current.status,'pending');assert.equal(current.result.motifs,original.motifs);assert.equal(current.result.selection,undefined);
    assert.equal(current.result.presentation.status,'partial-pending');assert.deepEqual(current.result.presentation.selection.range,props.range);
    const second=worker.tasks.at(-1);
    props={...props,range:{start:4,end:8}};await render();await act(async()=>worker.complete(second));
    assert.equal(current.status,'pending');assert.deepEqual(current.result.presentation.selection.range,props.range);
    await act(async()=>worker.complete(worker.tasks.at(-1)));assert.equal(current.status,'ready');assert.deepEqual(current.result.selection.range,props.range);
    // Acknowledgment rebinds revision once. Equivalent input object churn must
    // not repeat the full binder's cloning of source/layer provenance.
    props={...props,state:{...state,sequenceRevision:{...state.sequenceRevision,id:'ack'}}};await render();const acknowledged=current.result;
    assert.equal(acknowledged.source.revision,'ack');props={...props,state:{...props.state},coverage:undefined};await render();assert.equal(current.result,acknowledged);
    props={...props,range:{start:2,end:6}};await render();assert.equal(current.status,'pending');assert.equal(current.result.motifs,acknowledged.motifs);assert.equal(current.result.source.revision,'ack');
    const failedSelection=worker.tasks.at(-1);
    await act(async()=>worker.onmessage({data:{id:failedSelection.id,key:failedSelection.key,error:'Selection computation failed'}}));
    assert.equal(current.status,'failed');assert.equal(current.result,null);assert.equal(current.error,'Selection computation failed');
    // Start a fresh completed input at ack, then explicit refresh blocks reuse
    // across another selection until that newer request finishes.
    await act(async()=>current.runNow());await act(async()=>worker.complete(worker.tasks.at(-1)));
    props={...props,range:{start:5,end:9}};await render();assert.ok(current.result.presentation);
    await act(async()=>current.runNow());assert.equal(current.result,null);
    props={...props,enabled:false};await render();assert.equal(current.result,null);assert.equal(current.status,'disabled during replay');
  }finally{await act(async()=>root.unmount());globalThis.Worker=originalWorker;}
});
