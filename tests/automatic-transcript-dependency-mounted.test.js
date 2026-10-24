import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {parse} from '@babel/parser';
import {createReferenceSequenceStore} from '../shared/reference-sequence-store.js';
import {transcriptSelectionKey} from '../shared/transcript-selection.js';
import {transcriptReferenceIntervals} from '../shared/transcript-reference.js';
import {runAutomaticAnalysis,automaticSource} from '../shared/automatic-analysis.js';
const text=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8'),ast=parse(text,{sourceType:'module',plugins:['jsx']}),require=createRequire(import.meta.url);
const shared=ast.program.body.filter(node=>node.type==='ImportDeclaration'&&node.source.value.startsWith('../shared/')).map(node=>text.slice(node.start,node.end).replace(node.source.extra.raw,JSON.stringify(new URL(node.source.value,new URL('../src/AutomaticAnalysis.jsx',import.meta.url)).href))).join('\n');
const start=text.indexOf('export function useAutomaticAnalysis('),end=text.indexOf('export default function AutomaticAnalysis(');assert.ok(end>start&&start>=0);
const moduleText=`import {useCallback,useMemo,useState,useRef,useEffect,useLayoutEffect} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};\n${shared}\nconst EMPTY_MODELS=[],EMPTY_SEGMENTS=[];\n${text.slice(start,end).replace("new URL('./automatic-analysis.worker.js',import.meta.url)","'controlled-worker'")}`;
const {useAutomaticAnalysis}=await import('data:text/javascript;base64,'+Buffer.from(moduleText).toString('base64'));
const source={provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},state={genome:'hg38',chrom:'chr1',start:20,sequence:'N'.repeat(20),reference:'N'.repeat(20)},models=[{id:'chosen',genome:'hg38',chrom:'chr1',strand:'+',exons:[{start:0,end:30},{start:40,end:60}],cdsStart:0,cdsEnd:70},{id:'other',genome:'hg38',chrom:'chr1',strand:'-',exons:[{start:10,end:25},{start:40,end:70}],cdsStart:0,cdsEnd:70}];
async function fixture(run,{versions=false,plain=false,project=false,pendingAccess=false}={}){
 const previous={worker:globalThis.Worker,fetch:globalThis.fetch,act:globalThis.IS_REACT_ACT_ENVIRONMENT},requests=[],workers=[],stores=[],leases=[],bypasses=[];let root,live=true;const token={};
 const store=createReferenceSequenceStore({actorId:'actor',sessionToken:{},isCurrent:()=>live,request:async query=>({genome:'hg38',chrom:'chr1',start:query.start,end:query.end,sequence:'N'.repeat(query.end-query.start),source:'UCSC',sourceVersion:versions&&query.start>=40?'v2':'v1'})});stores.push(store);
 const acquireReference=input=>{requests.push(input);const lease=store.acquire({...input,source,chrom:'chr1'});leases.push(lease);return plain?{...lease,coverage:()=>({...lease.coverage()})}:lease;};
 // This old OFF store cannot accept contextual consumer metadata yet. The
 // controlled acquisition delegates original scientific fields only, preserving
 // actual private coverage authority while observing the hook's demand API.
 const observedAcquire=input=>{const {dependency,...scientific}=input;const lease=acquireReference(scientific);requests[requests.length-1]=input;return lease;};
 let props={state,owner:'work',taskOwner:{},actorId:'actor',domain:'reference',isSourceCurrent:()=>live,acquireReference:observedAcquire,transcripts:models,preferredTranscript:transcriptSelectionKey(models[0]),referenceDependency:{actorId:'actor',source,token,isCurrent:()=>live},settings:{motifs:false,primers:true,primerTemplate:'transcript',layers:{}}};
 if(project){const working=automaticSource({state,browsingReference:false,owner:'work',actorId:'actor'});props={...props,state:working.state,domain:working.domain,isSourceCurrent:working.isCurrent,acquireReference:working.acquireReference,referenceAccess:pendingAccess?null:{actorId:'actor',source,chrom:'chr1',acquire:observedAcquire,isCurrent:()=>live}};globalThis.fetch=async url=>{bypasses.push(url);throw Error('Controlled direct fetch bypass refused');};}
 globalThis.Worker=class{sent=[];constructor(){workers.push(this);}postMessage(message){if(message.type==='cancel'){queueMicrotask(()=>this.onmessage?.({data:{type:'cancelled',id:message.id,key:message.key}}));return;}this.sent.push(message);queueMicrotask(()=>{if(!this.terminated)this.onmessage?.({data:{id:message.id,key:message.key,result:runAutomaticAnalysis(message.input)}});});}terminate(){this.terminated=true;}};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 function Harness(){useAutomaticAnalysis(props);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>{root.render(React.createElement(Harness));for(let i=0;i<120;i++)await Promise.resolve();});};
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({requests,workers,bypasses,render,retire:()=>{live=false;},token});}
 finally{if(root)await act(async()=>root.unmount());for(const lease of leases)lease.release();for(const store of stores)store.dispose();globalThis.Worker=previous.worker;globalThis.fetch=previous.fetch;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;}
}
test('actual AA hook marks only exact chosen partitions contextual and preserves original all-model scientific interval bytes',()=>fixture(async f=>{
 assert.ok(f.requests.some(row=>row.dependency?.context==='transcript-tool'),'actual hook creates selected contextual demand');assert.ok(f.requests.filter(row=>row.dependency).every(row=>row.dependency.token===f.token&&row.end<=60));assert.ok(f.requests.some(row=>!row.dependency&&row.start===60&&row.end===70));const expected=transcriptReferenceIntervals(models,state,{fullExons:true}).intervals.map(row=>({genome:'hg38',chrom:'chr1',...row,sequence:'N'.repeat(row.end-row.start)}));assert.deepEqual(f.workers.flatMap(worker=>worker.sent).at(-1).input.state.analysisReferenceSegments,expected);
}));
test('actual AA hook never dispatches completion assembled from conflicting known versions or unbranded lease coverage',async()=>{
 for(const options of [{versions:true},{plain:true}])await fixture(async f=>{const sent=f.workers.flatMap(worker=>worker.sent);assert.ok(sent.length);assert.equal(sent.some(task=>task.input.state.analysisReferenceSegments.length>0),false,'no scientifically completed task adopts unqualified partition');},options);
});

test('actual project automaticSource completion uses explicit owned reference access without direct-fetch bypass',()=>fixture(async f=>{
 assert.equal(f.bypasses.length,0,'working/project DNA must not bypass its explicitly supplied governed reference store');assert.ok(f.requests.length>0);assert.ok(f.requests.some(row=>row.dependency?.context==='transcript-tool'));const expected=transcriptReferenceIntervals(models,state,{fullExons:true}).intervals.map(row=>({genome:'hg38',chrom:'chr1',...row,sequence:'N'.repeat(row.end-row.start)}));assert.deepEqual(f.workers.flatMap(worker=>worker.sent).at(-1).input.state.analysisReferenceSegments,expected);
},{project:true}));

test('explicit pending owned reference access refuses project completion without legacy network fallback',()=>fixture(async f=>{
 assert.equal(f.bypasses.length,0);assert.equal(f.requests.length,0);assert.equal(f.workers.flatMap(worker=>worker.sent).some(task=>task.input.state.analysisReferenceSegments.length>0),false);
},{project:true,pendingAccess:true}));
