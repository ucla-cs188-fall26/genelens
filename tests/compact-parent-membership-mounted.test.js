import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEvidenceTracks} from '../src/useEvidenceTracks.js';
import {initialState} from '../shared/model.js';
import {createVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import {createImportContext} from '../shared/import-source-context.js';
import {materializeVcfRegion} from '../shared/vcf-materialization.js';

let fixtureSerial=0;
async function mounted(run){
 const text='##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS\n1\t11\tv\tA\tG\t50\tPASS\t.\tGT\t0/1\n';
 const options={assembly:'hg38',name:'Membership source',contigs:{chr1:100000}};
 const dataset=createVcfSourceDataset(text,options,{samples:['S'],recordCount:1,variantCount:1,contigs:['chr1']});
 dataset.context=await createImportContext({workspaceId:'membership-owner',revision:0,format:'vcf',text,...options});dataset.sourceSha256=dataset.context.textHash;
 const compact={id:'membership-source-'+(++fixtureSerial),kind:'custom',assembly:'hg38',source:'User VCF import',status:'ready',features:[],vcfDataset:dataset};
 const range={genome:'hg38',chrom:'chr1',start:0,end:60};
 const expanded=await materializeVcfRegion(compact,range);delete expanded.vcfDataset;
 const {features,vcfDataset,...intent}=compact;
 const remote={id:'unrelated-remote',kind:'conservation',source:'UCSC',assembly:'hg38',features:[]};
 const state={...initialState(),...range,sequence:'A'.repeat(60),reference:'A'.repeat(60),tracks:[compact,remote],trackIntents:[intent,remote],overlays:{}};
 const prior=Object.fromEntries(['Worker','fetch','setTimeout','clearTimeout','IS_REACT_ACT_ENVIRONMENT'].map(key=>[key,globalThis[key]]));
 const workers=[],requests=[],timers=new Map();let serial=0,root,current,props={state};
 class Worker{constructor(){workers.push(this);}postMessage(message){this.message=message;}terminate(){this.terminated=true;}}
 try{
  globalThis.Worker=Worker;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  globalThis.fetch=(url,options)=>new Promise((resolve,reject)=>{
   const abort=()=>reject(new DOMException('Cancelled','AbortError'));options.signal?.addEventListener('abort',abort,{once:true});
   requests.push({url,signal:options.signal,respond:()=>{options.signal?.removeEventListener('abort',abort);resolve({ok:true,status:200,headers:{get:()=>null},json:async()=>({id:remote.id,status:'complete',source:'UCSC',features:[],sourceVersion:'controlled'})});}});
  });
  globalThis.setTimeout=(callback,delay,...args)=>{if(delay!==100)return prior.setTimeout(callback,delay,...args);const id={membershipTimer:++serial};timers.set(id,()=>callback(...args));return id;};
  globalThis.clearTimeout=id=>timers.delete(id)||prior.clearTimeout(id);
  function Mounted(){current=useEvidenceTracks(props.state,{genome:'hg38',chrom:'chr1',size:100000},{center:30,span:60},true,'membership-owner');return null;}
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async next=>{props={state:next};await act(async()=>root.render(React.createElement(Mounted)));};
  const fire=async()=>{const ready=[...timers.values()];timers.clear();await act(async()=>{for(const callback of ready)callback();});};
  const finish=async worker=>{const task=worker.message,result=await materializeVcfRegion(task.track,task.range);await act(async()=>worker.onmessage({data:{id:task.id,result}}));};
  await render(state);await run({state,compact,expanded,remote,workers,requests,timers,render,fire,finish,get current(){return current;}});
 }finally{try{if(root)await act(async()=>root.unmount());}finally{for(const [key,value]of Object.entries(prior)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}}
}
for(const when of ['before','after'])test(`parent ownership follows canonical compact removal ${when} debounce with unchanged intent DTO`,()=>mounted(async f=>{
 const intent=f.state.trackIntents;
 if(when==='after')await f.fire();
 await f.render({...f.state,tracks:[f.expanded,f.remote]});await f.fire();
 assert.equal(f.state.trackIntents,intent);
 const source=f.current.tracks.find(track=>track.id===f.compact.id);
 assert.equal(source.status,'ready','Removed compact ownership must hand back to expanded source retrieval');
 assert.deepEqual(source.features,f.expanded.features);assert.equal(source.vcfDataset,undefined);
 assert.equal(f.workers.length,1,'No duplicate compact materialization after removal');
 const count=f.workers.length;
 await f.render({...f.state,tracks:[f.compact,f.remote]});await f.fire();
 assert.equal(f.workers.length,count+1,'Adding canonical compact source restores sole local ownership');
 await f.finish(f.workers.at(-1));assert.equal(f.current.tracks.find(track=>track.id===f.compact.id).status,'ready');
}));
test('same compact membership across immutable arrays does not restart pending or ready remote evidence',()=>mounted(async f=>{
 await f.fire();assert.equal(f.requests.length,1);const request=f.requests[0];
 await f.render({...f.state,tracks:[{...f.compact,label:'New metadata'},f.remote]});
 assert.equal(request.signal.aborted,false);assert.equal(f.requests.length,1);assert.equal(f.timers.size,0);
 for(let index=0;index<f.requests.length;index++)await act(async()=>f.requests[index].respond());
 const count=f.requests.length;assert.ok(count>=1);
 await f.finish(f.workers[0]);
 await f.render({...f.state,tracks:[{...f.compact,label:'Another metadata update'},{...f.remote}]});
 assert.equal(f.requests.length,count);assert.equal(f.timers.size,0);assert.equal(f.workers.length,1);
}));
