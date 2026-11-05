import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEvidenceTracks} from '../src/useEvidenceTracks.js';
import {evidenceWireResponse,canonicalWireRows} from './helpers/evidence-wire-response.js';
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
test('default conservation joins context unless the workspace hides it or already enables it',async()=>{
 const {resolveEvidenceSourceIntents}=await import('../shared/evidence-source-intents.js');
 const conservation={id:'phastCons100way',sourceTrack:'phastCons100way',source:'UCSC',assembly:'hg38',compatibility:{state:'available',renderer:'signal'}},catalog=[gene,conservation];
 const resolved=resolveEvidenceSourceIntents({state:{tracks:[],overlays:{}},assembly:'hg38',catalog});
 assert.deepEqual(resolved.contextIds,['gene','phastCons100way'],'gene stays first: it decides context status');assert.deepEqual(resolved.enabledIds,[]);
 assert.equal(resolved.intents.find(item=>item.id==='phastCons100way').kind,'conservation');assert.equal(resolved.intents.find(item=>item.id==='phastCons100way').maxTileSpan,4096,'default signal loads only at base-pair zoom');
 for(const overlays of [{conservation:false},{phastCons100way:false}])assert.deepEqual(resolveEvidenceSourceIntents({state:{tracks:[],overlays},assembly:'hg38',catalog}).contextIds,['gene']);
 const enabled=resolveEvidenceSourceIntents({state:{tracks:[],trackIntents:[{...conservation,id:'mine',catalogId:'phastCons100way',kind:'conservation'}],overlays:{}},assembly:'hg38',catalog});
 assert.deepEqual(enabled.contextIds,['gene']);assert.equal(enabled.intents.length,2);
 assert.deepEqual(resolveEvidenceSourceIntents({state:{tracks:[],overlays:{}},assembly:'hg38',catalog:[conservation]}).contextIds,[],'no gene source: nothing implicit');
});
test('actual composed hooks share selected/default gene acquisition while held context never blocks DNA',async()=>{
 const previous={fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,act:globalThis.IS_REACT_ACT_ENVIRONMENT},timers=new Map(),requests=[],streams=[];let serial=0,current,root;
 let sessionToken={},actorId='actor',geneSource=null,state={genome:'hg38',chrom:'chr1',start:100,end:104,sequence:'ACGT',tracks:[],trackIntents:[{...gene,id:'selected'}],overlays:{}};const view={center:512,span:1024};
 function Harness(){current=useEvidenceTracks(state,{genome:'hg38',chrom:'chr1',size:1024},view,true,'workspace',null,{actorId,sessionToken,catalog:[gene],geneSource});useReferenceViewport({work:{id:'workspace'},state,view,sceneLevel:'sequence',chromosomes:[{name:'chr1',size:1024}],historyIndex:null,actorId,sessionToken,evidenceContextOwner:'source-intent',setChromosomeAssembly(){},setChromosomes(){},setStream:value=>streams.push(value),setLoadingTiles(){},fail:error=>{throw Error(error);}});return null;}
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.setTimeout=(callback,delay,...args)=>{if(![80,100].includes(delay))return previous.setTimeout(callback,delay,...args);timers.set(++serial,{callback:()=>callback(...args),delay});return serial;};globalThis.clearTimeout=id=>timers.delete(id)||previous.clearTimeout(id);
  globalThis.fetch=(input,options)=>{const url=new URL(input,'http://fixture');requests.push({url,options});if(url.pathname.endsWith('/chromosomes'))return Promise.resolve({ok:true,json:async()=>[{name:'chr1',size:1024}]});if(url.pathname.endsWith('/track'))return new Promise(resolve=>{requests.at(-1).resolve=resolve;});const start=Number(url.searchParams.get('start')),end=Number(url.searchParams.get('end'));return Promise.resolve({ok:true,json:async()=>({genome:'hg38',chrom:'chr1',start,end,sequence:'N'.repeat(end-start),source:'UCSC',tracks:[]})});};
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));
  await act(async()=>{for(const [id,timer]of [...timers]){timers.delete(id);timer.callback();}});
  assert.ok(streams.some(value=>value?.sequence==='N'.repeat(1024)),'DNA ready while gene request is held');assert.equal(requests.filter(item=>item.url.searchParams.get('tracks')==='true').length,0);assert.equal(requests.filter(item=>item.url.pathname.endsWith('/track')).length,1);
  const request=requests.find(item=>item.resolve),rows=canonicalWireRows(request.url,[{id:'one',start:10,end:20,provenance:{raw:{id:'original'}}},{id:'two',start:10,end:20,provenance:{raw:{id:'original'}}}]);await act(async()=>request.resolve(evidenceWireResponse(request.url,{id:gene.catalogId,features:rows,status:'complete',sourceVersion:'v1',completeness:{complete:true}})));assert.deepEqual(current.tracks[0].features,rows);assert.deepEqual(current.contextTracks[0].features,rows);assert.equal(current.contextTracks[0].sourceVersion,'v1');assert.deepEqual(state.trackIntents,[{...gene,id:'selected'}]);
  state={...state,trackIntents:[]};await act(async()=>root.render(React.createElement(Harness)));await act(async()=>{for(const [id,timer]of [...timers]){timers.delete(id);timer.callback();}});assert.deepEqual(current.tracks,[],'implicit gene is not an enabled overlay');const implicit=requests.filter(item=>item.resolve).at(-1);await act(async()=>implicit.resolve(evidenceWireResponse(implicit.url,{id:gene.catalogId,features:rows,status:'complete',sourceVersion:'v1',completeness:{complete:true}})));assert.deepEqual(current.contextTracks[0].features,rows,'no enabled intent still retains default gene context');
  const prior=requests.length;sessionToken={};await act(async()=>root.render(React.createElement(Harness)));assert.deepEqual(current.contextTracks[0].features,[],'same actor new session cannot reuse prior context cache');await act(async()=>{for(const [id,timer]of [...timers]){timers.delete(id);timer.callback();}});assert.ok(requests.length>prior);assert.equal(current.contextResolution,'resolved');
  geneSource={...gene,sourceVersion:'v1'};await act(async()=>root.render(React.createElement(Harness)));await act(async()=>{for(const [id,timer]of [...timers]){timers.delete(id);timer.callback();}});const mismatch=requests.filter(item=>item.resolve).at(-1);await act(async()=>mismatch.resolve(evidenceWireResponse(mismatch.url,{id:gene.catalogId,features:rows,status:'complete',sourceVersion:'v2',completeness:{complete:true}})));assert.equal(current.contextTracks[0].status,'failed');assert.deepEqual(current.contextTracks[0].features,[]);assert.match(current.contextTracks[0].error,/version/i);
  assert.equal(current.hasIntent,false,'implicit context must not claim a selected overlay');assert.equal(requests.some(item=>item.options?.method&&item.options.method!=='GET'),false,'context reads never authorize scientific or document writes');
 }finally{if(root)await act(async()=>root.unmount());globalThis.fetch=previous.fetch;globalThis.setTimeout=previous.setTimeout;globalThis.clearTimeout=previous.clearTimeout;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;}
});
