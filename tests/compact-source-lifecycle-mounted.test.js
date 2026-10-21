import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url);let serial=0;
const track=id=>({id,label:id,source:'User VCF import',features:[],vcfDataset:{sourceSha256:id,context:{assembly:'hg38'},parserVersion:'test',recordCount:1}});
const range={genome:'hg38',chrom:'chr1',start:0,end:100};
async function mounted(run){
 const prior=Object.fromEntries(['__compactLifecycle','IS_REACT_ACT_ENVIRONMENT'].map(key=>[key,globalThis[key]]));
 const requests=[];let root,output,props={tracks:[track('A'),track('B')],range,owner:'owner-A',overlays:{}};
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.__compactLifecycle={work:(_operation,payload,{signal})=>new Promise((resolve,reject)=>requests.push({payload,signal,resolve,reject}))};
 try{
  const url=new URL('../src/use-compact-vcf-tracks.js',import.meta.url);let source=await readFile(url,'utf8');
  source=source.replace("import {vcfSourceWork} from './vcf-source-worker.js';",'const vcfSourceWork=(...args)=>globalThis.__compactLifecycle.work(...args);');
  source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
  const {useCompactVcfTracks}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64')+'#lifecycle-'+(++serial));
  function Mounted(){output=useCompactVcfTracks(props.tracks,props.range,props.owner,props.overlays);useLayoutEffect(()=>{props.afterCommit?.();},[props.afterCommit]);return null;}
  const canvas={width:20,height:20};root=createRoot(canvas);
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Mounted)));};
  const finish=async(request,value={})=>act(async()=>request.resolve({...request.payload.track,features:[{id:request.payload.track.id,start:1,end:2}],status:'ready',materializedRange:request.payload.range,...value}));
  await render({});await run({requests,render,finish,get current(){return output;},get props(){return props;}});
 }finally{try{if(root)await act(async()=>root.unmount());}finally{for(const [key,value]of Object.entries(prior)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}}
}
test('per-source FIFO retry preserves pending and completed siblings and current metadata',()=>mounted(async f=>{
 assert.deepEqual(f.requests.map(r=>r.payload.track.id),['A']);
 await act(async()=>f.requests[0].reject(Error('A failed')));assert.deepEqual(f.requests.map(r=>r.payload.track.id),['A','B']);
 await act(async()=>f.current.retry('A'));assert.equal(f.requests.length,2);assert.equal(f.requests[1].signal.aborted,false);
 await f.finish(f.requests[1]);assert.deepEqual(f.requests.map(r=>r.payload.track.id),['A','B','A']);
 await f.finish(f.requests[2]);const b=f.current.tracks[1];
 await act(async()=>f.current.retry('A'));assert.equal(f.requests.length,4);assert.equal(f.current.tracks[1].features,b.features);
 await f.finish(f.requests[3]);
 await f.render({tracks:f.props.tracks.map(t=>t.id==='A'?{...t,label:'Current label',kind:'current-kind'}:t)});
 assert.equal(f.requests.length,4);assert.equal(f.current.tracks[0].label,'Current label');assert.equal(f.current.tracks[0].kind,'current-kind');assert.equal(f.current.tracks[0].status,'ready');
 await act(async()=>f.current.retry('unknown'));assert.equal(f.requests.length,4);
}));
test('source-set changes retain running sibling authority and progress queued new sources',()=>mounted(async f=>{
 await f.finish(f.requests[0]);assert.equal(f.requests[1].payload.track.id,'B');
 const b=f.requests[1];
 await f.render({tracks:[f.props.tracks[1],track('C')],afterCommit:()=>b.resolve({...b.payload.track,features:[],status:'ready',materializedRange:b.payload.range})});
 assert.equal(b.signal.aborted,false);assert.equal(f.current.tracks[0].status,'ready');assert.equal(f.requests.length,3);assert.equal(f.requests[2].payload.track.id,'C');
 await f.finish(f.requests[2]);assert.deepEqual(f.current.tracks.map(t=>t.status),['ready','ready']);
}));
test('cancel retains loaded rows, rejects late completion, and stale owner/range ABA commands retire',()=>mounted(async f=>{
 await f.finish(f.requests[0]);await f.finish(f.requests[1]);const original=f.current.tracks[0].features;
 const stale=f.current.retry;
 await act(async()=>f.current.retry('A'));const late=f.requests[2];
 await act(async()=>f.current.cancel('A'));assert.equal(late.signal.aborted,true);assert.equal(f.current.tracks[0].status,'cancelled');assert.equal(f.current.tracks[0].features,original);
 await f.finish(late,{features:[{id:'forbidden-late'}]});assert.equal(f.current.tracks[0].status,'cancelled');assert.equal(f.current.tracks[0].features,original);
 await f.render({owner:'owner-B'});assert.equal(f.current.tracks[0].status,'loading');
 await f.render({owner:'owner-A'});const count=f.requests.length;
 await act(async()=>stale('A'));assert.equal(f.requests.length,count,'old owner-A closure cannot cross owner ABA');
 const staleRange=f.current.cancel;
 await f.render({range:{...range,start:10,end:110}});await act(async()=>staleRange('A'));assert.equal(f.current.tracks[0].status,'loading');
 const pending=f.requests.at(-1);assert.equal(pending.signal.aborted,false);
}));
test('overlay removal cancels only that source, and re-enabling enqueues it behind retained work',()=>mounted(async f=>{
 const a=f.requests[0];await f.render({overlays:{A:false}});assert.equal(a.signal.aborted,true);assert.equal(f.requests[1].payload.track.id,'B');
 await f.render({overlays:{}});assert.equal(f.requests.length,2);assert.equal(f.requests[1].signal.aborted,false);
 await f.finish(f.requests[1]);assert.equal(f.requests[2].payload.track.id,'A');await f.finish(f.requests[2]);assert.deepEqual(f.current.tracks.map(t=>t.status),['ready','ready']);
}));
