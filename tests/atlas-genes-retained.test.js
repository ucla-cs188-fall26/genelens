import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useAtlasGenes} from '../src/use-atlas-genes.js';
import {useChromosomeOverview} from '../src/use-chromosome-overview.js';

async function mounted(hook,initial,run){
 const originalFetch=globalThis.fetch,originalAct=globalThis.IS_REACT_ACT_ENVIRONMENT,requests=[];let current,props=initial;
 const canvas={width:20,height:20},root=createRoot(canvas);
 function Harness(){current=hook(props);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness)));};
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  // Like native fetch, an aborted request rejects.
  globalThis.fetch=(url,options)=>new Promise((resolve,reject)=>{requests.push({url,options,resolve,chrom:new URL(url,'http://localhost').searchParams.get('chrom')});options?.signal?.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true});});
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await render({});
  await run({requests,render,get current(){return current;},settle:(index,chrom)=>act(async()=>requests[index].resolve({ok:true,json:async()=>({genome:'hg38',chrom,size:100,genes:[{name:chrom,start:10,end:20}]})}))});
 }finally{await act(async()=>root.unmount());globalThis.fetch=originalFetch;if(originalAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=originalAct;}
}
const chromosomes=[1,2,3,4].map(n=>({name:`chr${n}`,size:100}));
const atlas=({genome,chromosomes,...options})=>useAtlasGenes(genome,chromosomes,options);

test('atlas reads the current chromosome first, keeps loaded genes while inactive and cancels in-flight reads',()=>mounted(atlas,{genome:'hg38',chromosomes,priority:'chr3'},async f=>{
 assert.deepEqual(f.requests.map(request=>request.chrom),['chr3','chr1'],'current chromosome is read before assembly order');
 await f.settle(0,'chr3');assert.equal(f.current.chr3.overview.genes[0].name,'chr3');assert.equal(f.requests.at(-1).chrom,'chr2');
 await f.render({active:false});
 assert.ok(f.requests[1].options.signal.aborted&&f.requests[2].options.signal.aborted,'leaving the genome view cancels in-flight atlas reads');
 await act(async()=>{await new Promise(resolve=>setImmediate(resolve));});
 assert.equal(f.requests.length,3,'an inactive atlas starts no new reads');
 assert.equal(f.current.chr1,undefined,'a cancelled read is pending again, not failed');assert.equal(f.current.chr3.status,'ready');
 await f.render({active:true});
 assert.deepEqual(f.requests.slice(3).map(request=>request.chrom).sort(),['chr1','chr2'],'cancelled chromosomes resume first without rereading loaded ones');
 await f.settle(3,f.requests[3].chrom);assert.equal(f.requests.at(-1).chrom,'chr4');
 assert.equal(f.current.chr3.overview.genes[0].name,'chr3','loaded genes survive the inactive period');
}));

test('a disabled atlas reads nothing',()=>mounted(atlas,{genome:'hg38',chromosomes,enabled:false},async f=>{
 assert.equal(f.requests.length,0);assert.deepEqual(f.current,{});
}));

const request=url=>fetch('api'+url).then(response=>response.json());
const overview=options=>useChromosomeOverview({genome:'hg38',chrom:'chr1',size:100,ownerKey:'w',request,...options});
const loaded=Object.freeze({genome:'hg38',chrom:'chr1',size:100,genes:[{name:'ATLAS',start:10,end:20}]});

test('chromosome view reuses an atlas overview instead of reading again',()=>mounted(overview,{enabled:true,available:loaded},async f=>{
 await act(async()=>{await new Promise(resolve=>setImmediate(resolve));});
 assert.equal(f.requests.length,0);assert.equal(f.current.status,'ready');assert.equal(f.current.overview,loaded);
 await f.render({enabled:false});assert.equal(f.current.overview,null);assert.equal(f.current.retained,loaded);
}));

test('chromosome view keeps its own overview readable after leaving for the genome view',()=>mounted(overview,{enabled:true},async f=>{
 await act(async()=>{await new Promise(resolve=>setImmediate(resolve));});assert.equal(f.requests.length,1);
 await f.settle(0,'chr1');assert.equal(f.current.status,'ready');const own=f.current.overview;
 await f.render({enabled:false});assert.equal(f.current.status,'disabled');assert.equal(f.current.retained,own,'retained overview seeds the atlas');
 await f.render({enabled:true});assert.equal(f.current.overview,own);assert.equal(f.requests.length,1,'returning reads nothing new');
}));
