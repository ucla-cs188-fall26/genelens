import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEvidenceTracks} from '../src/useEvidenceTracks.js';
import {useReferenceViewport} from '../src/use-reference-viewport.js';
const gene={id:'gene',catalogId:'ncbiRefSeqCurated',sourceTrack:'ncbiRefSeqCurated',source:'UCSC',assembly:'hg38',kind:'genes',compatibility:{state:'available',renderer:'gene'}};
test('source-intent resolver deduplicates exact selected/default authority without changing overlays or substituting hubs',async()=>{
 const {resolveEvidenceSourceIntents}=await import('../shared/evidence-source-intents.js');
 const selected={...gene,id:'selected'},state={tracks:[],trackIntents:[selected],overlays:{}};
 const before=structuredClone(state),resolved=resolveEvidenceSourceIntents({state,assembly:'hg38',catalog:[gene]});
 assert.equal(resolved.intents.length,1);assert.deepEqual(resolved.enabledIds,['selected']);assert.deepEqual(resolved.contextIds,['selected']);assert.deepEqual(state,before);
 for(const patch of [{hubUrl:'https://example.org/hub.txt'},{sourceSample:'sample'},{snapshotId:'v2'},{sourceVersion:'v2'}])assert.equal(resolveEvidenceSourceIntents({state:{...state,trackIntents:[{...selected,...patch}]},assembly:'hg38',catalog:[gene]}).intents.length,2);
 const configured={...gene,id:'hub',hubUrl:'https://example.org/hub.txt'};assert.deepEqual(resolveEvidenceSourceIntents({state:{tracks:[],overlays:{}},assembly:'hg38',catalog:[gene],geneSource:configured}).intents,[configured]);
 assert.equal(resolveEvidenceSourceIntents({state:{tracks:[],overlays:{}},assembly:'hg19',catalog:[gene]}).status,'unavailable');
});
test('actual composed hooks share selected/default gene acquisition while held context never blocks DNA',async()=>{
 const previous={fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,act:globalThis.IS_REACT_ACT_ENVIRONMENT},timers=new Map(),requests=[],streams=[];let serial=0,current,root;
 const sessionToken={},actorId='actor',state={genome:'hg38',chrom:'chr1',start:100,end:104,sequence:'ACGT',tracks:[],trackIntents:[{...gene,id:'selected'}],overlays:{}},view={center:512,span:1024};
 function Harness(){current=useEvidenceTracks(state,{genome:'hg38',chrom:'chr1',size:1024},view,true,'workspace',null,{actorId,sessionToken,catalog:[gene]});useReferenceViewport({work:{id:'workspace'},state,view,sceneLevel:'sequence',chromosomes:[{name:'chr1',size:1024}],historyIndex:null,actorId,sessionToken,evidenceContextOwner:'source-intent',setChromosomeAssembly(){},setChromosomes(){},setStream:value=>streams.push(value),setLoadingTiles(){},fail:error=>{throw Error(error);}});return null;}
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.setTimeout=(callback,delay,...args)=>{if(![80,100].includes(delay))return previous.setTimeout(callback,delay,...args);timers.set(++serial,{callback:()=>callback(...args),delay});return serial;};globalThis.clearTimeout=id=>timers.delete(id)||previous.clearTimeout(id);
  globalThis.fetch=(input,options)=>{const url=new URL(input,'http://fixture');requests.push({url,options});if(url.pathname.endsWith('/chromosomes'))return Promise.resolve({ok:true,json:async()=>[{name:'chr1',size:1024}]});if(url.pathname.endsWith('/track'))return new Promise(resolve=>{requests.at(-1).resolve=resolve;});const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));return Promise.resolve({ok:true,json:async()=>({genome:'hg38',chrom:'chr1',start,end,sequence:'N'.repeat(end-start),source:'UCSC',tracks:[]})});};
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));
  await act(async()=>{for(const [id,timer]of [...timers]){timers.delete(id);timer.callback();}});
  assert.ok(streams.some(value=>value?.sequence==='N'.repeat(1024)),'DNA ready while gene request is held');assert.equal(requests.filter(item=>item.url.searchParams.get('tracks')==='true').length,0);assert.equal(requests.filter(item=>item.url.pathname.endsWith('/track')).length,1);
  const request=requests.find(item=>item.resolve),rows=[{id:'one',start:10,end:20,provenance:{raw:{id:'original'}}},{id:'two',start:10,end:20,provenance:{raw:{id:'original'}}}];await act(async()=>request.resolve({ok:true,json:async()=>({id:gene.catalogId,features:rows,status:'complete',sourceVersion:'v1',fetchedAt:'2026-10-22T00:00:00Z',completeness:{complete:true}})}));assert.deepEqual(current.tracks[0].features,rows);assert.deepEqual(current.contextTracks[0].features,rows);assert.equal(current.contextTracks[0].sourceVersion,'v1');assert.deepEqual(state.trackIntents,[{...gene,id:'selected'}]);
 }finally{if(root)await act(async()=>root.unmount());globalThis.fetch=previous.fetch;globalThis.setTimeout=previous.setTimeout;globalThis.clearTimeout=previous.clearTimeout;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;}
});
