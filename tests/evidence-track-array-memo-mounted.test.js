// Actual retrieval/compact hooks and projection/scaling functions. Author UNRUN.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo,useState} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEvidenceTracks} from '../src/useEvidenceTracks.js';
import {evidenceWireResponse} from './helpers/evidence-wire-response.js';
import {createAutomaticProjectionReader} from '../shared/automatic-projection-reader.js';
import {projectEvidenceData} from '../shared/automatic-presentation.js';
import {signalMaximum} from '../src/track-projection.js';
import {initialState,applyAction} from '../shared/model.js';
import {createVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import {createImportContext} from '../shared/import-source-context.js';
import {materializeVcfRegion} from '../shared/vcf-materialization.js';

function ordinary(genome='custom'){
 const tracks=[{id:'genes',kind:'genes',features:Array.from({length:400},(_,i)=>({start:i*240,end:i*240+200,name:'gene-'+i}))},
  {id:'signal',kind:'acetylation',type:'wig',features:Array.from({length:2000},(_,i)=>({start:i*50,end:i*50+40,value:i%19}))}];
 return applyAction(initialState(),{id:'seed',type:'load',payload:{genome,chrom:'chr1',start:0,sequence:'ACGT'.repeat(25000),source:'SIMULATED',tracks}});
}
async function mounted(run,initial={}){
 const old={fetch:globalThis.fetch,Worker:globalThis.Worker,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 const timers=new Map(),requests=[],workers=[];let serial=0,current,projectionCalls=0,scalingCalls=0;
 let props={state:ordinary(),owner:'owner-A',enabled:true,draftPending:false,location:{genome:'custom',chrom:'chr1',size:100000},view:{center:50,span:100},noise:0,...initial};
 class ControlledWorker{
  constructor(){workers.push(this);this.terminated=false;}
  postMessage(message){this.message=message;}
  terminate(){this.terminated=true;}
 }
 function Harness(){
  const evidence=useEvidenceTracks(props.state,props.location,props.view,props.enabled,props.owner);
  const [reader]=useState(()=>createAutomaticProjectionReader());
  // Same actual App evidenceProjection -> automaticData dependencies; changing
  // local caret/status noise must not substitute a new source or analysis.
  const context=useMemo(()=>({sourceData:props.state,state:props.state,historyIndex:props.enabled?null:1,
   draftPending:props.draftPending,workspaceId:props.owner,analyses:props.state.analyses,
   evidenceTracks:evidence.tracks,hasEvidenceIntent:evidence.hasIntent}),
   [props.state,props.owner,props.enabled,props.draftPending,evidence.tracks,evidence.hasIntent]);
  const data=useMemo(()=>{projectionCalls++;return reader(context,null);},[reader,context]);
  const maxima=useMemo(()=>{scalingCalls++;return new Map(data.tracks.map(track=>[track.id,signalMaximum(track.features,track)]));},[data.tracks]);
  current={evidence,context,data,maxima};return null;
 }
 const canvas={width:20,height:20},root=createRoot(canvas);
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness)));};
 const fire=async()=>{const item=timers.entries().next().value;assert.ok(item,'Actual evidence debounce exists');timers.delete(item[0]);await act(async()=>item[1]());};
 const respond=async(request,body)=>act(async()=>request.resolve(evidenceWireResponse(request.url,body)));
 const finishWorker=async worker=>{
  const {id,track,range}=worker.message;
  // Exact existing materializer, not fabricated result records.
  const result=await materializeVcfRegion(track,range);
  await act(async()=>worker.onmessage({data:{id,result}}));return result;
 };
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.Worker=ControlledWorker;
  globalThis.fetch=(url,options)=>new Promise((resolve,reject)=>{
   const abort=()=>reject(new DOMException('Cancelled','AbortError'));
   options.signal?.addEventListener('abort',abort,{once:true});
   requests.push({url,options,resolve:value=>{options.signal?.removeEventListener('abort',abort);resolve(value);}});
  });
  globalThis.setTimeout=(callback,delay,...args)=>{if(delay!==100)return old.setTimeout(callback,delay,...args);const id={evidenceDebounce:++serial};timers.set(id,()=>callback(...args));return id;};
  globalThis.clearTimeout=id=>timers.delete(id)||old.clearTimeout(id);
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await render({});
  await run({render,fire,respond,finishWorker,requests,workers,
   get props(){return props;},get current(){return current;},get projectionCalls(){return projectionCalls;},get scalingCalls(){return scalingCalls;}});
 }finally{
  try{await act(async()=>root.unmount());assert.equal(timers.size,0,'Retrieval timers cleaned up');}
  finally{for(const [key,value]of Object.entries(old)){const target=key==='act'?'IS_REACT_ACT_ENVIRONMENT':key;if(value===undefined)delete globalThis[target];else globalThis[target]=value;}}
 }
}

test('unchanged ordinary caret/status renders retain actual hook output and skip real projection/scaling passes',()=>mounted(async f=>{
 const tracks=f.current.evidence.tracks,data=f.current.data,maxima=f.current.maxima,projections=f.projectionCalls,scales=f.scalingCalls;
 assert.deepEqual(data,projectEvidenceData(f.current.context,null));
 for(let noise=1;noise<=4;noise++){
  await f.render({noise});assert.equal(f.current.evidence.tracks,tracks);assert.equal(f.current.data,data);assert.equal(f.current.maxima,maxima);
 }
 assert.equal(f.projectionCalls,projections);assert.equal(f.scalingCalls,scales);assert.equal(f.requests.length,0);assert.equal(f.workers.length,0);
 // Scientific pending-state changes are NOT hidden by the tracks-array memo.
 await f.render({draftPending:true});assert.equal(f.current.evidence.tracks,tracks);assert.equal(f.projectionCalls,projections+1);
}));

test('immutable edit, owner/locus/range ABA, overlays and live/replay invalidate without old-array resurrection',()=>mounted(async f=>{
 const first=f.current.evidence.tracks;
 const edited=applyAction(f.props.state,{id:'edit',type:'edit',payload:{start:0,end:1,sequence:'T'}});
 await f.render({state:edited});assert.notEqual(f.current.evidence.tracks,first);assert.equal(f.current.data.sequence,edited.sequence);assert.deepEqual(f.current.data,projectEvidenceData(f.current.context,null));
 for(const patch of [{owner:'owner-B'},{owner:'owner-A'},{location:{...f.props.location,chrom:'chr2'}},
  {location:{...f.props.location,chrom:'chr1'}},{view:{center:70,span:100}},{view:{center:50,span:100}},
  {enabled:false},{enabled:true}]){
  const previous=f.current.evidence.tracks;await f.render(patch);assert.notEqual(f.current.evidence.tracks,previous);assert.notEqual(f.current.evidence.tracks,first);
  assert.deepEqual(f.current.data,projectEvidenceData(f.current.context,null));
 }
 const previous=f.current.evidence.tracks;
 await f.render({state:{...f.props.state,overlays:{...f.props.state.overlays,signal:false}}});assert.notEqual(f.current.evidence.tracks,previous);
 const stable=f.current.evidence.tracks,calls=f.projectionCalls;await f.render({noise:99});assert.equal(f.current.evidence.tracks,stable);assert.equal(f.projectionCalls,calls);
}));

test('actual compact hook pending/completion and new-range source processing invalidate final materialization',async()=>{
 const text='##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS\n1\t11\tv\tA\tG\t50\tPASS\t.\tGT\t0/1\n';
 const options={assembly:'hg38',name:'Generated memo fixture',contigs:{chr1:100000}};
 const dataset=createVcfSourceDataset(text,options,{samples:['S'],recordCount:1,variantCount:1,contigs:['chr1']});
 dataset.context=await createImportContext({workspaceId:'compact-memo',revision:0,format:'vcf',text,...options});dataset.sourceSha256=dataset.context.textHash;
 const original=ordinary('hg38'),track={id:'compact-array-memo',kind:'custom',assembly:'hg38',source:'User VCF import',features:[],vcfDataset:dataset};
 await mounted(async f=>{
  assert.equal(f.workers.length,1);assert.equal(f.current.evidence.tracks[0].status,'loading');const pending=f.current.evidence.tracks;
  await f.render({noise:1});assert.equal(f.current.evidence.tracks,pending);assert.equal(f.workers.length,1);
  const output=await f.finishWorker(f.workers[0]);assert.notEqual(f.current.evidence.tracks,pending);assert.deepEqual(f.current.evidence.tracks[0].features,output.features);assert.ok(output.features.length>0);
  const complete=f.current.evidence.tracks,projections=f.projectionCalls;await f.render({noise:2});assert.equal(f.current.evidence.tracks,complete);assert.equal(f.projectionCalls,projections);
  await f.render({view:{center:80,span:100}});assert.notEqual(f.current.evidence.tracks,complete);assert.equal(f.current.evidence.tracks[0].status,'loading');assert.equal(f.workers.length,2);
  const updated=await f.finishWorker(f.workers[1]);assert.deepEqual(f.current.evidence.tracks[0].features,updated.features);assert.deepEqual(f.current.evidence.tracks[0].materializedRange,updated.materializedRange);
 },{state:{...original,tracks:[track]},enabled:false,location:{genome:'hg38',chrom:'chr1',size:100000}});
});

test('actual remote waiting/retrieval/retry publications retain status and invalidate completed track data',async()=>{
 const state={...ordinary('hg38'),tracks:[],trackIntents:[{id:'remote-memo',kind:'signal',source:'UCSC'}]};
 await mounted(async f=>{
  const waiting=f.current.evidence.tracks;await f.fire();assert.equal(f.requests.length,1);
  const body={id:'remote-memo',sourceVersion:'v1',status:'complete',features:[{id:'real-observation',start:500,end:501,value:2}],completeness:{complete:true}};
  await f.respond(f.requests[0],body);assert.notEqual(f.current.evidence.tracks,waiting);assert.equal(f.current.evidence.tracks[0].status,'complete');assert.equal(f.current.data.tracks[0].features[0].value,2);
  const complete=f.current.evidence.tracks,calls=f.projectionCalls;await f.render({noise:1});assert.equal(f.current.evidence.tracks,complete);assert.equal(f.projectionCalls,calls);
  await act(async()=>f.current.evidence.retry('remote-memo'));assert.notEqual(f.current.evidence.tracks,complete);await f.fire();assert.equal(f.requests.length,2);
  await f.respond(f.requests[1],{...body,features:[{...body.features[0],value:7}]});assert.equal(f.current.data.tracks[0].features[0].value,7);assert.deepEqual(f.current.data,projectEvidenceData(f.current.context,null));
 },{state,location:{genome:'hg38',chrom:'chr1',size:1024},view:{center:512,span:1024}});
});
