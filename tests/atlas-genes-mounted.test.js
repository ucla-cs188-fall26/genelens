import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useAtlasGenes} from '../src/use-atlas-genes.js';

test('atlas gene requests are bounded, reject mismatched coordinates, and abort on assembly change',async()=>{
 const originalFetch=globalThis.fetch,originalAct=globalThis.IS_REACT_ACT_ENVIRONMENT;
 const requests=[];let current,props={genome:'hg38',chromosomes:[1,2,3].map(n=>({name:`chr${n}`,size:100}))};
 const canvas={width:20,height:20},root=createRoot(canvas);
 function Harness(){current=useAtlasGenes(props.genome,props.chromosomes);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Harness)));};
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  globalThis.fetch=(url,options)=>new Promise(resolve=>requests.push({url,options,resolve}));
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await render({});assert.equal(requests.length,2);
  await act(async()=>requests[0].resolve({ok:true,json:async()=>({genome:'hg38',chrom:'chr1',size:100,genes:[{name:'REAL',start:10,end:20}]})}));
  assert.equal(current.chr1.overview.genes[0].name,'REAL');assert.equal(requests.length,3);
  await act(async()=>requests[1].resolve({ok:true,json:async()=>({genome:'hg19',chrom:'chr2',size:100,genes:[]})}));
  assert.equal(current.chr2.status,'unavailable');assert.equal(current.chr2.overview,undefined);
  await render({genome:'custom'});assert.deepEqual(current,{});assert.ok(requests[2].options.signal.aborted);
  await act(async()=>requests[2].resolve({ok:true,json:async()=>({genome:'hg38',chrom:'chr3',size:100,genes:[{name:'STALE'}]})}));
  assert.deepEqual(current,{});assert.equal(requests.length,3);
  await render({genome:'hg38',chromosomes:[{name:'chr1',size:200}]});
  await act(async()=>requests[3].resolve({ok:true,json:async()=>({genome:'hg38',chrom:'chr1',size:200,genes:[{name:'INVALID',start:5,end:201}]})}));
  assert.equal(current.chr1.status,'unavailable','Out-of-bounds provider data cannot enter instance geometry');
  await render({chromosomes:[{name:'chr1',size:300}]});assert.equal(requests.length,5,'Changed sizes refresh same-named chromosomes');
  assert.equal(current.chr1.status,'loading');
 }finally{await act(async()=>root.unmount());globalThis.fetch=originalFetch;if(originalAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=originalAct;}
});
