import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {useEvidenceTracks} from '../src/useEvidenceTracks.js';
import {createVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import {createImportContext} from '../shared/import-source-context.js';
import {materializeVcfRegion} from '../shared/vcf-materialization.js';
import {projectEvidenceData} from '../shared/automatic-presentation.js';
import {initialState} from '../shared/model.js';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';

const require=createRequire(import.meta.url);
const all=(node,predicate)=>!node||typeof node!=='object'?[]:[...(predicate(node)?[node]:[]),...(node.children||[]).flatMap(child=>all(child,predicate))];
const text=node=>typeof node==='string'||typeof node==='number'?String(node):!node||typeof node!=='object'?'':(node.children||[]).map(text).join('');
let serial=0;
for(const position of [11,1001])test(`actual EvidenceStatus retry recovers compact ${position===11?'nonempty':'empty'} result without changing owner or viewport`,async()=>{
 const input=`##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS\n1\t${position}\tv\tA\tG\t50\tPASS\t.\tGT\t0/1\n`;
 const options={assembly:'hg38',name:'Parent retry fixture',contigs:{chr1:100000}};
 const dataset=createVcfSourceDataset(input,options,{samples:['S'],recordCount:1,variantCount:1,contigs:['chr1']});
 dataset.context=await createImportContext({workspaceId:'parent-retry-'+position,revision:0,format:'vcf',text:input,...options});dataset.sourceSha256=dataset.context.textHash;
 const source={id:'parent-compact-'+position,label:'Parent compact fixture',kind:'custom',type:'vcf',assembly:'hg38',source:'User VCF import',features:[],status:'ready',vcfDataset:dataset};
 const state={...initialState(),genome:'hg38',chrom:'chr1',start:0,end:60,sequence:'A'.repeat(60),reference:'A'.repeat(60),tracks:[source],trackIntents:[],overlays:{}};
 const snapshot=structuredClone(state),owner='parent-retry-'+position,location={genome:'hg38',chrom:'chr1',size:100000},view={center:30,span:60};
 const previous=Object.fromEntries(['Worker','fetch','setTimeout','clearTimeout','IS_REACT_ACT_ENVIRONMENT','__compactParentNative'].map(key=>[key,globalThis[key]]));
 const native=createMountedNativeHost(),tree={get children(){return native.snapshot().children;}};
 const workers=[],timers=new Map(),network=[];let current,root;
 class ControlledWorker{
  constructor(){this.terminated=false;workers.push(this);}
  postMessage(message){this.message=message;}
  terminate(){this.terminated=true;}
 }
 try{
  globalThis.Worker=ControlledWorker;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  globalThis.fetch=(...args)=>{network.push(args);throw Error('Unexpected network request for local compact source');};
  globalThis.setTimeout=(callback,delay,...args)=>{if(delay!==100)return previous.setTimeout(callback,delay,...args);const id={retryTimer:++serial};timers.set(id,()=>callback(...args));return id;};
  globalThis.clearTimeout=id=>timers.delete(id)||previous.clearTimeout(id);
  const url=new URL('../src/EvidenceStatus.jsx',import.meta.url);let sourceCode=await readFile(url,'utf8');
  sourceCode=sourceCode.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
  globalThis.__compactParentNative=native.create;
  sourceCode+='\nconst capture=globalThis.__compactParentNative;';
  const {code}=await transform(sourceCode,{loader:'jsx',format:'esm',jsxFactory:'capture'});
  const {default:EvidenceStatus}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#parent-status-'+(++serial));
  function Mounted(){
   const evidence=useEvidenceTracks(state,location,view,true,owner);
   const data=projectEvidenceData({sourceData:state,state,historyIndex:null,draftPending:false,workspaceId:owner,analyses:[],evidenceTracks:evidence.tracks,hasEvidenceIntent:evidence.hasIntent},null);
   current={evidence,data};return React.createElement(EvidenceStatus,{tracks:data.tracks,onRetry:evidence.retry,onCancel:evidence.cancel});
  }
  const canvas={width:20,height:20};root=createRoot(canvas);
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Mounted)));
  const fireTimers=async()=>{const queued=[...timers.values()];timers.clear();await act(async()=>{for(const callback of queued)callback();});};
  await fireTimers();assert.equal(workers.length,1,'Initial consumers share one actual source-worker job');
  await act(async()=>workers[0].onerror({message:'Controlled original compact failure'}));
  assert.equal(current.data.tracks[0].status,'failed');assert.match(text(tree),/Controlled original compact failure/);
  const retry=all(tree,node=>node.type==='button'&&text(node)==='Retry this source');assert.equal(retry.length,1);
  await act(async()=>retry[0].props.onClick());await fireTimers();
  assert.equal(workers.length,2,'Same-owner native retry starts one replacement local worker');
  const worker=workers[1],request=worker.message;
  assert.equal(request.track.id,source.id);assert.deepEqual(request.range,{genome:'hg38',chrom:'chr1',start:0,end:60});
  const output=await materializeVcfRegion(request.track,request.range);assert.equal(output.features.length>0,position===11);
  await act(async()=>worker.onmessage({data:{id:request.id,result:output}}));
  assert.equal(current.data.tracks[0].status,'ready','Actual parent retry must not be overwritten by stale failed localCompact');
  assert.equal(current.data.tracks[0].error,undefined);assert.deepEqual(current.data.tracks[0].features,output.features);
  assert.equal(all(tree,node=>node.type==='button'&&text(node)==='Retry this source').length,0);
  assert.deepEqual(state,snapshot);assert.equal(network.length,0);assert.equal(workers.length,2);
 }finally{
  try{if(root)await act(async()=>root.unmount());assert.equal(native.size,0);}finally{for(const [key,value] of Object.entries(previous)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
 }
});

test('replay local materialization and targeted retry do not depend on remote intent membership',async()=>{
 const input='##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS\n1\t11\tv\tA\tG\t50\tPASS\t.\tGT\t0/1\n';
 const options={assembly:'hg38',name:'Replay local source',contigs:{chr1:100000}};
 const dataset=createVcfSourceDataset(input,options,{samples:['S'],recordCount:1,variantCount:1,contigs:['chr1']});
 dataset.context=await createImportContext({workspaceId:'replay-local',revision:0,format:'vcf',text:input,...options});dataset.sourceSha256=dataset.context.textHash;
 const source={id:'replay-compact',kind:'custom',assembly:'hg38',source:'User VCF import',features:[],vcfDataset:dataset};
 const state={...initialState(),genome:'hg38',chrom:'chr1',start:0,end:60,sequence:'A'.repeat(60),reference:'A'.repeat(60),tracks:[source],trackIntents:[{id:'remote-only',source:'UCSC',kind:'genes'}],overlays:{}};
 const previous={Worker:globalThis.Worker,fetch:globalThis.fetch,act:globalThis.IS_REACT_ACT_ENVIRONMENT};const workers=[];let root,current;
 class Worker{constructor(){workers.push(this);}postMessage(message){this.message=message;}terminate(){}}
 try{
  globalThis.Worker=Worker;globalThis.fetch=()=>{throw Error('Replay cannot fetch live evidence');};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  function Mounted(){current=useEvidenceTracks(state,{genome:'hg38',chrom:'chr1',size:100000},{center:30,span:60},false,'replay-local');return null;}
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Mounted)));
  assert.equal(workers.length,1);await act(async()=>workers[0].onerror({message:'Replay decode failure'}));assert.equal(current.tracks[0].status,'failed');assert.equal(current.cancel,undefined);
  await act(async()=>current.retry(source.id));assert.equal(workers.length,2);
  const request=workers[1].message,output=await materializeVcfRegion(request.track,request.range);
  await act(async()=>workers[1].onmessage({data:{id:request.id,result:output}}));assert.equal(current.tracks[0].status,'ready');assert.deepEqual(current.tracks[0].features,output.features);
 }finally{try{if(root)await act(async()=>root.unmount());}finally{if(previous.Worker===undefined)delete globalThis.Worker;else globalThis.Worker=previous.Worker;if(previous.fetch===undefined)delete globalThis.fetch;else globalThis.fetch=previous.fetch;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;}}
});
