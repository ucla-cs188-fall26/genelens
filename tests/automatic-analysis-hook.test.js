import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';

// Mount the exact production hook with React's real effects/reconciler. Only
// Worker transport and the renderer are fake; dependencies and queue are real.
const require=createRequire(import.meta.url);
const source=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8');
const start=source.indexOf('export function useAutomaticAnalysis(');
const end=source.indexOf('export default function AutomaticAnalysis(',start);
assert.ok(start>=0&&end>start);
const imports=[
  ['{bindLocalResult,localExecutionKey,transcriptModel}','automatic-analysis.js'],
  ['{createLatestOnlyController}','latest-only-controller.js'],
  ['{transcriptSelectionKey}','transcript-selection.js'],
  ['{transcriptReferenceIntervals,localReferenceRequestIdentities}','transcript-reference.js'],
  ['{localExecutionDependencies}','local-execution-memo.js'],
  ['{phaseDiagnosticTask,recordWorkerPhase}','phase-diagnostic.js'],
].map(([names,file])=>`import ${names} from ${JSON.stringify(new URL('../shared/'+file,import.meta.url).href)};`).join('\n');
const workerURL="new URL('./automatic-analysis.worker.js',import.meta.url)";
const hook=source.slice(start,end);
assert.equal(hook.split(workerURL).length,2);
const body=`import {useEffect,useMemo,useRef,useState} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
${imports}
const EMPTY_MODELS=[],EMPTY_SEGMENTS=[];
${hook.replace(workerURL,JSON.stringify(new URL('../src/automatic-analysis.worker.js',import.meta.url).href))}`;
const {useAutomaticAnalysis}=await import('data:text/javascript;base64,'+Buffer.from(body).toString('base64'));
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

test('mounted automatic hook dispatches after commit without timer; latest key, owner, pause, replay and disposal stay safe',async()=>{
  const previousWorker=globalThis.Worker,workers=[];
  class FakeWorker {
    sent=[];terminated=false;
    constructor(){workers.push(this);}
    postMessage(task){assert.equal(this.terminated,false);this.sent.push(task);}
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
    await render({});const worker=workers[0];assert.equal(worker.sent.length,1);
    await render({});assert.equal(worker.sent.length,1,'unchanged key dispatches once');
    await render(change('TCGT'));await render(change('GCGT'));await render(change('CCGT'));
    assert.equal(worker.sent.length,1,'one in-flight transport');assert.equal(visible.result,null);
    await act(async()=>worker.complete(worker.sent[0]));
    assert.equal(worker.sent.length,2);assert.equal(worker.sent[1].input.state.sequence,'CCGT');
    assert.equal(visible.result,null,'old completion never publishes');
    await act(async()=>worker.complete(worker.sent[1]));assert.equal(visible.result.value,'CCGT');
    await render(change('CAGT'));await render({owner:'two'});
    assert.equal(worker.sent.length,3);assert.equal(visible.result,null);
    await act(async()=>worker.complete(worker.sent[2]));
    assert.equal(worker.sent.length,4);assert.equal(worker.sent[3].input.owner,'two');
    assert.equal(visible.result,null,'old owner never publishes');
    await render({...change('CATG'),settings:{motifs:true,paused:true}});
    await act(async()=>worker.complete(worker.sent[3]));assert.equal(worker.sent.length,4);assert.equal(visible.result,null);
    await render({enabled:false,settings:{motifs:true}});assert.equal(worker.sent.length,4,'replay never dispatches');
    await render({enabled:true});assert.equal(worker.sent.length,5);
    await render({...change('TATG'),enabled:false});
    await act(async()=>worker.complete(worker.sent[4]));assert.equal(worker.sent.length,5);
    await render({enabled:true,settings:{motifs:true,catalogPending:true}});assert.equal(worker.sent.length,5);
    await render({settings:{motifs:true}});assert.equal(worker.sent.length,6);
    await render({settings:{motifs:true,catalogPending:true}});
    await act(async()=>worker.complete(worker.sent[5]));assert.equal(worker.sent.length,6);assert.equal(visible.result,null);
    await render({settings:{motifs:true}});assert.equal(worker.sent.length,7,'catalog-only resume dispatches');
    await render({settings:{motifs:true,paused:true}});
    await act(async()=>worker.complete(worker.sent[6]));assert.equal(worker.sent.length,7);assert.equal(visible.result,null);
    await render({settings:{motifs:true}});assert.equal(worker.sent.length,8,'pause-only resume dispatches');
    await render(change('AATG'));
    await act(async()=>root.render(null));assert.equal(worker.terminated,true);
    const count=observed.length;await act(async()=>worker.complete(worker.sent[7]));
    assert.equal(worker.sent.length,8);assert.equal(observed.length,count,'unmounted completion cannot publish/drain');
    assert.ok(observed.filter(Boolean).every(result=>result.value==='CCGT'));
    await render({});assert.equal(workers.length,2);assert.equal(workers[1].sent.length,1,'remount gets fresh transport');
  } finally {
    await act(async()=>root.unmount());
    if(previousWorker===undefined)delete globalThis.Worker;else globalThis.Worker=previousWorker;
  }
});
