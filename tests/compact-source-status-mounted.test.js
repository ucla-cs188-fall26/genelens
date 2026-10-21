import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import {createImportContext,sourceScopedImportedTracks,projectImportedTracks} from '../shared/import-source-context.js';
import {materializeVcfRegion} from '../shared/vcf-materialization.js';
import {projectEvidenceData} from '../shared/automatic-presentation.js';
import {initialState} from '../shared/model.js';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';

const require=createRequire(import.meta.url);
const scope={genome:'hg38',chrom:'chr1',start:0,end:60};
const range={...scope};
async function fixture(position=11){
 const text=`##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS\n1\t${position}\tv\tA\tG\t50\tPASS\t.\tGT\t0/1\n`;
 const options={assembly:'hg38',name:'Controlled compact source',contigs:{chr1:100000}};
 const dataset=createVcfSourceDataset(text,options,{samples:['S'],recordCount:1,variantCount:1,contigs:['chr1']});
 dataset.context=await createImportContext({workspaceId:'status-owner',revision:0,format:'vcf',text,...options});dataset.sourceSha256=dataset.context.textHash;
 return {id:'compact-status',label:'Controlled compact source',kind:'custom',type:'vcf',assembly:'hg38',source:'User VCF import',features:[],status:'ready',vcfDataset:dataset};
}
const all=(node,predicate)=>!node||typeof node!=='object'?[]:[...(predicate(node)?[node]:[]),...(node.children||[]).flatMap(child=>all(child,predicate))];
const text=node=>typeof node==='string'||typeof node==='number'?String(node):!node||typeof node!=='object'?'':(node.children||[]).map(text).join('');

test('compact empty scope preserves explicit lifecycle/error but requires materialization for ready-empty',async()=>{
 const base=await fixture(),snapshot=structuredClone(base);
 for(const status of ['failed','loading','disabled','partial','unavailable','cancelled','retrying']){
  const track={...base,status,error:'Retained '+status};
  for(const project of [sourceScopedImportedTracks,projectImportedTracks]){
   const [actual]=project([track],scope);assert.equal(actual.status,status);assert.equal(actual.error,track.error);assert.deepEqual(actual.features,[]);
  }
 }
 for(const status of [undefined,'ready','complete','empty']){
  assert.equal(sourceScopedImportedTracks([{...base,status}],scope)[0].status,'waiting');
  if(status)assert.equal(sourceScopedImportedTracks([{...base,status,materializedRange:range}],scope)[0].status,status);
 }
 for(const materializedRange of [{...range,genome:'mm39'},{...range,chrom:'chr2'},{...range,start:-1},{...range,end:NaN},{...range,end:-1}]){
  assert.equal(sourceScopedImportedTracks([{...base,materializedRange}],scope)[0].status,'waiting');
 }
 for(const foreign of [{...scope,genome:'mm39'},{...scope,chrom:'chr2'}]){
  const [actual]=sourceScopedImportedTracks([{...base,status:'failed',error:'Original failure'}],foreign);
  assert.equal(actual.status,'unavailable');assert.match(actual.error,/another assembly\/contig/);assert.equal(actual.vcfDataset,base.vcfDataset);
 }
 assert.deepEqual(base,snapshot);
});

let serial=0;
for(const position of [11,1001])test(`actual hook projection and EvidenceStatus retain failure/retry and ${position===11?'nonempty':'ready-empty'} completion`,async()=>{
 const track=await fixture(position),snapshot=structuredClone(track),pending=[],retried=[];
 const prior=Object.fromEntries(['__compactStatus','IS_REACT_ACT_ENVIRONMENT'].map(key=>[key,globalThis[key]]));
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.__compactStatus={work:(_operation,payload)=>new Promise((resolve,reject)=>pending.push({payload,resolve,reject}))};
 const native=createMountedNativeHost(),tree={get children(){return native.snapshot().children;}};
 let root,current,props={owner:'status-owner'};
 try{
  const hookURL=new URL('../src/use-compact-vcf-tracks.js',import.meta.url);
  let hook=await readFile(hookURL,'utf8');
  assert.ok(hook.includes("import {vcfSourceWork} from './vcf-source-worker.js';"));
  hook=hook.replace("import {vcfSourceWork} from './vcf-source-worker.js';",'const vcfSourceWork=(...args)=>globalThis.__compactStatus.work(...args);');
  hook=hook.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`);
  hook=hook.replace("from '../shared/evidence-retrieval-state.js'",`from ${JSON.stringify(new URL('../shared/evidence-retrieval-state.js',hookURL).href)}`);
  const {useCompactVcfTracks}=await import('data:text/javascript;base64,'+Buffer.from(hook).toString('base64')+'#status-hook-'+(++serial));
  const statusURL=new URL('../src/EvidenceStatus.jsx',import.meta.url);
  let source=await readFile(statusURL,'utf8');
  source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,statusURL).href:pathToFileURL(require.resolve(specifier)).href)}`);
  globalThis.__compactStatus.capture=native.create;
  source+='\nconst capture=globalThis.__compactStatus.capture;';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'});
  const {default:EvidenceStatus}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#status-ui-'+(++serial));
  const state={...initialState(),...scope,sequence:'A'.repeat(60),reference:'A'.repeat(60),tracks:[track]};
  const tracks=[track],overlays={};
  function Mounted(){
   const compact=useCompactVcfTracks(tracks,range,props.owner,overlays);
   const data=projectEvidenceData({sourceData:state,state,historyIndex:null,draftPending:false,workspaceId:props.owner,analyses:[],evidenceTracks:compact.tracks,hasEvidenceIntent:true},null);
   current={compact,data};return React.createElement(EvidenceStatus,{tracks:data.tracks,onRetry:id=>retried.push(id)});
  }
  const canvas={width:20,height:20};root=createRoot(canvas);
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Mounted)));};
  await render({});assert.equal(pending.length,1);assert.equal(current.data.tracks[0].status,'loading');assert.match(text(tree),/Controlled compact source · loading/);
  await act(async()=>pending[0].reject(new Error('Controlled decode failure')));
  assert.equal(current.compact.tracks[0].status,'failed');assert.equal(current.data.tracks[0].status,'failed');assert.match(text(tree),/Controlled decode failure/);
  const retry=all(tree,node=>node.type==='button'&&text(node)==='Retry this source');assert.equal(retry.length,1);
  await act(async()=>retry[0].props.onClick());assert.deepEqual(retried,['compact-status']);
  // Explicit owner-key refresh reissues the actual local hook. The UI callback
  // above proves exact targeted retry forwarding, not App's retry scheduling.
  await render({owner:'status-owner-refresh'});assert.equal(pending.length,2);assert.equal(current.data.tracks[0].status,'loading');
  const output=await materializeVcfRegion(pending[1].payload.track,pending[1].payload.range);
  assert.equal(output.features.length>0,position===11);
  await act(async()=>pending[1].resolve(output));
  assert.equal(current.data.tracks[0].status,'ready');assert.equal(current.data.tracks[0].error,undefined);
  assert.deepEqual(current.data.tracks[0].features,output.features);assert.deepEqual(current.data.tracks[0].materializedRange,range);
  assert.equal(all(tree,node=>node.type==='button'&&text(node)==='Retry this source').length,0);
  assert.match(text(tree),/Controlled compact source · ready/);assert.deepEqual(track,snapshot);
 }finally{
  try{if(root)await act(async()=>root.unmount());assert.equal(native.size,0);}finally{for(const [key,value] of Object.entries(prior)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
 }
});
