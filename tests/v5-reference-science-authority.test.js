import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {automaticSource,runAutomaticAnalysis} from '../shared/automatic-analysis.js';
import {createReferenceSequenceStore,scopeReferenceSequenceCoverage} from '../shared/reference-sequence-store.js';
const sourceIdentity={provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},working={genome:'hg38',chrom:'chr1',start:100,sequence:'ACGT',reference:'ACGT'};
async function referenceSession({partial=false}={}){
 const store=createReferenceSequenceStore({actorId:'actor',sessionToken:{},request:async args=>({genome:'hg38',chrom:'chr1',start:args.start,end:args.end,sequence:'NRYA'.slice(args.start,args.end),source:'UCSC'})});
 const lease=store.acquire({source:sourceIdentity,chrom:'chr1',start:0,end:partial?2:4,consumerId:'test',generation:{},purpose:'visible-sequence'});await lease.ready;lease.release();
 const coverage=store.coverage({source:sourceIdentity,chrom:'chr1',start:0,end:4}),reference={genome:'hg38',chrom:'chr1',start:0,end:4,...(coverage.status==='ready'?{sequence:coverage.sequence}:{}),referenceCoverage:coverage,source:'UCSC'};
 return {store,reference,source:automaticSource({state:working,reference,browsingReference:true,actorId:'actor'})};
}
test('automaticSource accepts current full coverage and ordinary real N, not partial, cloned, forged, wrong actor or retired coverage',async()=>{
 const full=await referenceSession(),partial=await referenceSession({partial:true});
 try{
  assert.equal(full.source.status,'ready');assert.equal(full.source.state.sequence,'NRYA');assert.equal(full.source.state.sourceVersion,null);assert.equal(automaticSource({state:working,reference:{...full.reference,sourceVersion:'invented-v1'},browsingReference:true,actorId:'actor'}).state.sourceVersion,null,'ordinary spread cannot invent a version absent from verified chunks');assert.equal(automaticSource({state:working,reference:{...full.reference,tracks:[]},browsingReference:true,actorId:'actor'}).isCurrent,full.source.isCurrent);
  for(const reference of [partial.reference,structuredClone(full.reference),{...full.reference,referenceCoverage:{}},{...full.reference,chrom:'chr2'}])assert.equal(automaticSource({state:working,reference,browsingReference:true,actorId:'actor'}).status,'unavailable');
  assert.equal(automaticSource({state:working,reference:full.reference,browsingReference:true,actorId:'other'}).status,'unavailable');
  const plain={genome:'hg38',chrom:'chr1',start:0,end:4,sequence:'NRYA',source:'UCSC'};assert.equal(automaticSource({state:working,reference:plain,browsingReference:true}).state.sequence,'NRYA');full.store.dispose();assert.equal(full.source.isCurrent(),false);assert.equal(automaticSource({state:working,reference:full.reference,browsingReference:true,actorId:'actor'}).status,'unavailable');
 }finally{full.store.dispose();partial.store.dispose();}
});

const require=createRequire(import.meta.url),automatic=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8'),start=automatic.indexOf('export function useAutomaticAnalysis('),end=automatic.indexOf('export default function AutomaticAnalysis(');assert.ok(start>=0&&end>start);
const imports=[['ordinary-reference-lease-owner','createOrdinaryReferenceLeaseOwner'],['automatic-analysis','bindLocalResult,transcriptModel'],['primitive-execution-key-reader','createPrimitiveExecutionKeyReader'],['selection-only-binding','bindSelectionOnlyResult'],['latest-only-controller','createLatestOnlyController'],['transcript-selection','transcriptSelectionKey'],['transcript-reference','transcriptReferenceIntervals,localReferenceRequestIdentities'],['local-execution-memo','localExecutionDependencies'],['transcript-dependency-diagnostic','recordOrdinaryTranscriptInputs,transcriptDiagnosticEnabled'],['phase-diagnostic','phaseDiagnosticTask,recordWorkerPhase,recordPhasePublication']].map(([file,names])=>`import {${names}} from ${JSON.stringify(new URL('../shared/'+file+'.js',import.meta.url).href)};`).join('\n');
const moduleText=`import {useMemo,useState,useRef,useEffect,useLayoutEffect} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};\n${imports}\nconst EMPTY_MODELS=[],EMPTY_SEGMENTS=[];\n${automatic.slice(start,end).replace("new URL('./automatic-analysis.worker.js',import.meta.url)","'controlled-worker'")}`;
const {useAutomaticAnalysis}=await import('data:text/javascript;base64,'+Buffer.from(moduleText).toString('base64'));
test('ordinary reference halo/flank fallback carries bounded purpose and owned signal to actual fetch',async()=>{
 const previous={fetch:globalThis.fetch,Worker:globalThis.Worker,act:globalThis.IS_REACT_ACT_ENVIRONMENT},requests=[];let root;
 globalThis.fetch=(url,options)=>new Promise(()=>requests.push({url:new URL(url,'http://local'),options}));globalThis.Worker=class{postMessage(){}terminate(){}};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 function Harness(){useAutomaticAnalysis({state:{genome:'hg38',chrom:'chr1',start:100,sequence:'NNNN',reference:'NNNN'},domain:'reference',settings:{motifs:true,primers:false,layers:{}},transcripts:[{id:'t',chrom:'chr1',genome:'hg38',exons:[{start:90,end:110}],cdsSegments:[{start:90,end:110}]}]});return null;}
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));assert.equal(requests.length,3);assert.deepEqual(requests.map(item=>item.url.searchParams.get('purpose')),['motif-halo','motif-halo','transcript-flank']);assert.equal(requests.every(item=>item.options.signal instanceof AbortSignal&&!item.options.signal.aborted),true);await act(async()=>root.unmount());root=null;assert.equal(requests.every(item=>item.options.signal.aborted),true);
 }finally{if(root)await act(async()=>root.unmount());globalThis.fetch=previous.fetch;globalThis.Worker=previous.Worker;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;}
});
test('actual halo and transcript consumers reuse the viewport-owned verified store without duplicate network reads',async()=>{
 const previous={fetch:globalThis.fetch,Worker:globalThis.Worker,act:globalThis.IS_REACT_ACT_ENVIRONMENT};let network=0,direct=0,root;
 const store=createReferenceSequenceStore({actorId:'actor',sessionToken:{},request:async args=>{network++;return {genome:'hg38',chrom:'chr1',start:args.start,end:args.end,sequence:'N'.repeat(args.end-args.start),source:'UCSC'};}});
 const lease=store.acquire({source:sourceIdentity,chrom:'chr1',start:0,end:208,consumerId:'viewport',generation:{},purpose:'visible-sequence'});await lease.ready;
 const coverage=store.coverage({source:sourceIdentity,chrom:'chr1',start:100,end:104});
 const source=automaticSource({state:working,reference:{genome:'hg38',chrom:'chr1',start:100,end:104,sequence:'NNNN',referenceCoverage:coverage},browsingReference:true,actorId:'actor'});
 globalThis.fetch=async()=>{direct++;throw Error('Direct sequence fetch bypassed shared store');};globalThis.Worker=class{postMessage(){}terminate(){}};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 function Harness(){useAutomaticAnalysis({state:source.state,domain:'reference',owner:'workspace',isSourceCurrent:source.isCurrent,acquireReference:source.acquireReference,settings:{motifs:true,primers:false,layers:{}},transcripts:[{id:'t',chrom:'chr1',genome:'hg38',exons:[{start:90,end:110}],cdsSegments:[{start:90,end:110}]}]});return null;}
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));assert.equal(direct,0);assert.equal(network,1);assert.equal(store.stats().consumers,1,'completed analysis leases release while viewport remains');}
 finally{if(root)await act(async()=>root.unmount());lease.release();store.dispose();globalThis.fetch=previous.fetch;globalThis.Worker=previous.Worker;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;}
});
test('actual hook fences held halo and transcript completion after source retirement and prevents new retired requests',async()=>{
 const previous={fetch:globalThis.fetch,Worker:globalThis.Worker,act:globalThis.IS_REACT_ACT_ENVIRONMENT},requests=[];let live=true,renders=0,root;
 const isSourceCurrent=()=>live;
 const store=createReferenceSequenceStore({actorId:'actor',sessionToken:{},isCurrent:isSourceCurrent,request:args=>new Promise(resolve=>requests.push({url:'/api/region?'+new URLSearchParams({start:args.start,end:args.end}),options:{signal:args.signal},resolve:data=>resolve(data.json())}))});
 globalThis.fetch=(url,options)=>new Promise(resolve=>requests.push({url:String(url),options,resolve}));
 globalThis.Worker=class{postMessage(){}terminate(){}};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const props={state:{genome:'hg38',chrom:'chr1',start:100,sequence:'ACGT',reference:'ACGT'},owner:'workspace',domain:'reference',settings:{motifs:true,orfs:false,guides:false,primers:false,layers:{}},transcripts:[{id:'t',genome:'hg38',chrom:'chr1',exons:[{start:90,end:110}],cdsSegments:[{start:90,end:110}]}],isSourceCurrent,acquireReference:input=>store.acquire({...input,source:sourceIdentity,chrom:'chr1'})};
 function Harness(){useAutomaticAnalysis(props);renders++;return null;}
 try{
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));
  assert.equal(requests.length,2,'two halo requests share the first missing transcript interval');
  const before=renders;live=false;
  await act(async()=>{for(const request of [...requests]){const url=new URL(request.url,'http://local'),start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));request.resolve({ok:true,json:async()=>({genome:'hg38',chrom:'chr1',start,end,sequence:'N'.repeat(end-start)})});}});
  assert.equal(renders,before,'retired network completions do not publish React state');assert.equal(requests.length,2,'next sequential flank does not start after retirement');
  await act(async()=>root.render(React.createElement(Harness)));assert.equal(requests.length,2);
 }finally{if(root)await act(async()=>root.unmount());store.dispose();globalThis.fetch=previous.fetch;globalThis.Worker=previous.Worker;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;}
});
test('actual analysis hook consumes retired worker replies, drains latest same-byte session, and does not restart for compatible same-owner reuse',async()=>{
 const previous={Worker:globalThis.Worker,act:globalThis.IS_REACT_ACT_ENVIRONMENT},workers=[],observed=[],sessions=[],runs=[];let root,current,props;
 class Worker{sent=[];controls=[];constructor(){workers.push(this);}postMessage(task){assert.equal(this.terminated,undefined);assert.doesNotThrow(()=>structuredClone(task));if(task.type==='cancel')this.controls.push(task);else{this.sent.push(task);runs.push(task);}}terminate(){this.terminated=true;}complete(task){this.onmessage({data:{id:task.id,key:task.key,result:runAutomaticAnalysis(task.input)}});}}
 globalThis.Worker=Worker;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const make=async()=>{const session=await referenceSession();sessions.push(session);return session;};
 function Harness(){current=useAutomaticAnalysis(props);observed.push(current.result);return null;}
 const render=async()=>act(async()=>root.render(React.createElement(Harness)));
 try{
  const first=await make();props={state:first.source.state,owner:'workspace',domain:'reference',settings:{motifs:false,orfs:false,primers:false,guides:false,layers:{}},isSourceCurrent:first.source.isCurrent};
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();const worker=workers[0],old=worker.sent[0],count=observed.length;first.store.dispose();await act(async()=>worker.complete(old));assert.equal(observed.length,count,'retired reply is consumed without React publication');
  const second=await make();props={...props,state:second.source.state,isSourceCurrent:second.source.isCurrent};await render();assert.equal(worker.terminated,true,'retired session terminates private worker');assert.equal(workers.length,2);assert.equal(runs.length,2,'new incarnation has its own active slot');let activeWorker=workers.at(-1);await act(async()=>activeWorker.complete(runs[1]));assert.equal(current.status,'ready');
  await act(async()=>current.runNow());assert.equal(runs.length,3);const held=runs[2],secondWorker=activeWorker;second.store.dispose();const third=await make();props={...props,state:third.source.state,isSourceCurrent:third.source.isCurrent};await render();assert.equal(secondWorker.terminated,true);assert.equal(runs.length,4);assert.equal(current.result,null,'same-byte replacement cannot bind retired baseline');await act(async()=>secondWorker.complete(held));assert.equal(runs.length,4,'retired callback cannot dispatch into new incarnation');assert.equal(runs[3].key,held.key);assert.equal(current.result,null);activeWorker=workers.at(-1);await act(async()=>activeWorker.complete(runs[3]));assert.equal(current.status,'ready');
  const reused=automaticSource({state:working,reference:{...third.reference,tracks:[]},browsingReference:true,actorId:'actor'});props={...props,state:{...reused.state,view:{center:2}},isSourceCurrent:reused.isCurrent};await render();assert.equal(runs.length,4,'compatible scientific input and authority did not restart for presentation changes');assert.ok(current.result);assert.equal(runs.every(task=>!JSON.stringify(task).includes('isCurrent')),true);
  let intentLive=true;const oldCoverage=scopeReferenceSequenceCoverage(third.reference.referenceCoverage,()=>intentLive),oldIntent=automaticSource({state:working,reference:{...third.reference,referenceCoverage:oldCoverage},browsingReference:true,actorId:'actor'});props={...props,state:oldIntent.state,isSourceCurrent:oldIntent.isCurrent,acquireReference:oldIntent.acquireReference};await render();assert.equal(runs.length,5);const heldIntent=runs[4],intentWorker=workers.at(-1);intentLive=false;const nextCoverage=scopeReferenceSequenceCoverage(third.reference.referenceCoverage,()=>true),nextIntent=automaticSource({state:working,reference:{...third.reference,referenceCoverage:nextCoverage},browsingReference:true,actorId:'actor'});props={...props,state:nextIntent.state,isSourceCurrent:nextIntent.isCurrent,acquireReference:nextIntent.acquireReference};await render();assert.equal(intentWorker.terminated,true);assert.equal(runs.length,6);assert.equal(current.result,null,'same store and same bytes do not adopt retired navigation intent');await act(async()=>intentWorker.complete(heldIntent));assert.equal(runs.length,6,'retired intent reply cannot reuse current slot');assert.equal(current.result,null);await act(async()=>workers.at(-1).complete(runs[5]));assert.equal(current.status,'ready');assert.equal(oldIntent.isCurrent(),false);assert.equal(nextIntent.isCurrent(),true);
 }finally{for(const session of sessions)session.store.dispose();if(root)await act(async()=>root.unmount());globalThis.Worker=previous.Worker;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;}
});
