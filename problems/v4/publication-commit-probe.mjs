// Diagnostic, deliberately outside npm test: observations describe the current
// effect boundary, not an invariant requiring stale intermediate state forever.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act,useState,useMemo,useEffect,useLayoutEffect,startTransition} from 'react';
import {createRoot} from '@react-three/fiber';
import {runAutomaticAnalysis} from '../../shared/automatic-analysis.js';
import {createAutomaticPublisher} from '../../shared/automatic-presentation.js';
import {createAutomaticProjectionReader} from '../../shared/automatic-projection-reader.js';
const require=createRequire(import.meta.url),source=await readFile(new URL('../../src/AutomaticAnalysis.jsx',import.meta.url),'utf8');
const hook=source.slice(source.indexOf('export function useAutomaticAnalysis('),source.indexOf('export default function AutomaticAnalysis(')).replace("new URL('./automatic-analysis.worker.js',import.meta.url)","'controlled-worker'");
const imports=[['automatic-analysis','bindLocalResult,localExecutionKey,transcriptModel'],['selection-only-binding','bindSelectionOnlyResult'],['latest-only-controller','createLatestOnlyController'],['transcript-selection','transcriptSelectionKey'],['transcript-reference','transcriptReferenceIntervals,localReferenceRequestIdentities'],['local-execution-memo','localExecutionDependencies'],['phase-diagnostic','phaseDiagnosticTask,recordWorkerPhase']].map(([file,names])=>`import {${names}} from ${JSON.stringify(new URL('../../shared/'+file+'.js',import.meta.url).href)};`).join('\n');
const moduleText=`import {useMemo,useState,useRef,useEffect,useLayoutEffect} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};\n${imports}\nconst EMPTY_MODELS=[],EMPTY_SEGMENTS=[];\n${hook}`;
const {useAutomaticAnalysis}=await import('data:text/javascript;base64,'+Buffer.from(moduleText).toString('base64'));
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
async function probe(layoutPublication){
 const previousWorker=globalThis.Worker,workers=[];
 class Worker{constructor(){workers.push(this);this.tasks=[];}postMessage(task){this.tasks.push(task);}terminate(){}complete(task){this.onmessage({data:{id:task.id,key:task.key,result:runAutomaticAnalysis(task.input)}});}}
 globalThis.Worker=Worker;
 const sequence=('A'.repeat(20)+'AGG').repeat(5),state={sequence,reference:sequence,genome:'custom',chrom:'probe',start:0,sequenceRevision:{id:'r1',segments:[]}};
 const rows=[],canvas={width:24,height:24},root=createRoot(canvas);let changeRange,changeSettings,changeSource,changeOwner,current,phase='setup',publishedRange=null,publicationContext;
 const publicationEffect=layoutPublication?useLayoutEffect:useEffect;
 function Child({input,data,publisher}){
  const [settings,setSettings]=useState({motifs:true,collection:'restriction-v1',guides:true,primers:true,primerLength:15,layers:{}});changeSettings=setSettings;
  const analysis=useAutomaticAnalysis({...input,settings});current=analysis;
  // Same production onResults placement; alternate effect is diagnostic only.
  publicationEffect(()=>{rows.push({phase,point:'publication',status:analysis.status});publishedRange=analysis.result?.selection?.range||null;publisher.publish(analysis.result,analysis.status);},[analysis.result,analysis.status,publisher]);
  useLayoutEffect(()=>{const guides=data.tracks.find(track=>track.id==='automatic-guides');rows.push({phase,point:'child-layout',status:analysis.status,requestedRange:input.range,parentGuides:guides?.features.length??null,parentGuideIds:guides?.features.map(item=>item.id)||[],childGuides:analysis.result?.guides?.candidates.length??null,publishedRange});});
  return null;
 }
 function Parent(){
  const [range,setRange]=useState({start:0,end:sequence.length}),[working,setWorking]=useState(state),[owner,setOwner]=useState('A'),[result,setResult]=useState(null);
  changeRange=setRange;changeSource=setWorking;changeOwner=setOwner;
  const [publisher]=useState(()=>createAutomaticPublisher({setPresentation:setResult,transition:startTransition,readContext:()=>publicationContext}));
  const [read]=useState(createAutomaticProjectionReader);
  const context=useMemo(()=>({state:working,sourceData:working,workspaceId:owner,historyIndex:null,draftPending:false,analyses:[],evidenceTracks:[],hasEvidenceIntent:false}),[working,owner]);
  const data=useMemo(()=>read(context,result),[context,result,read]);
  useLayoutEffect(()=>{publicationContext={owner,historyIndex:null,domain:'project',genome:working.genome,chrom:working.chrom,start:working.start,sequence:working.sequence,revision:working.sequenceRevision.id};publisher.reconcileContext();},[owner,working,publisher]);
  return React.createElement(Child,{input:{state:working,owner,domain:'project',range},data,publisher});
 }
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:24,height:24,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Parent)));
  const worker=workers[0],complete=()=>act(async()=>worker.complete(worker.tasks.at(-1)));
  await complete();assert.ok(current.result.guides.candidates.length>0);
  phase='no-op';await act(async()=>changeRange(previous=>previous));
  phase='range';await act(async()=>changeRange({start:30,end:70}));await complete();
  phase='settings';await act(async()=>changeSettings(previous=>({...previous,guides:false})));await complete();
  phase='restore-guides';await act(async()=>changeSettings(previous=>({...previous,guides:true})));await complete();
  phase='source';await act(async()=>changeSource({...state,sequence:'T'+sequence.slice(1)}));await complete();
  phase='owner';await act(async()=>changeOwner('B'));
  const selected=rows.filter(row=>['no-op','range','settings','source','owner'].includes(row.phase));
  for(const phaseName of ['source','owner']){const pending=selected.filter(row=>row.phase===phaseName&&row.point==='child-layout'&&row.status==='pending');assert.ok(pending.length);assert.ok(pending.every(row=>row.parentGuides===null));}
  return {publication:layoutPublication?'layout-counterfactual':'current-passive',observations:selected,scope:'Real production hook/publisher/projection, real React Fiber reconciler with inert renderer; no browser paint or actual App Canvas bridge.'};
 }finally{await act(async()=>root.unmount());globalThis.Worker=previousWorker;}
}
console.log(JSON.stringify([await probe(false),await probe(true)],null,2));
