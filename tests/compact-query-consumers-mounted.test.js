import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {createVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import {createImportContext} from '../shared/import-source-context.js';
import {materializeVcfRegion} from '../shared/vcf-materialization.js';
import {projectEvidenceData} from '../shared/automatic-presentation.js';
import {vcfSourceWork} from '../src/vcf-source-worker.js';
import {useCompactVcfTracks} from '../src/use-compact-vcf-tracks.js';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
import {createProjectionTestScheduler} from './helpers/projection-scheduler.js';
const require=createRequire(import.meta.url),range={genome:'hg38',chrom:'chr1',start:100,end:160};
const text=node=>typeof node==='string'||typeof node==='number'?String(node):!node||typeof node!=='object'?'':(node.children||[]).map(text).join('');
let serial=0;
async function fixture(position){
 const input=`##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS\n1\t${position}\tv\tA\tG\t50\tPASS\t.\tGT\t0/1\n`;
 const options={assembly:'hg38',name:'Mounted query fixture',contigs:{chr1:100000}};
 const dataset=createVcfSourceDataset(input,options,{samples:['S'],recordCount:1,variantCount:1,contigs:['chr1']});
 dataset.context=await createImportContext({workspaceId:'mounted-query',revision:0,format:'vcf',text:input,...options});dataset.sourceSha256=dataset.context.textHash;
 return {id:'mounted-query-'+position,label:'Mounted local query',kind:'custom',type:'vcf',assembly:'hg38',source:'User VCF import',features:[],vcfDataset:dataset};
}
async function component(file,native){
 const url=new URL('../src/'+file,import.meta.url);let source=await readFile(url,'utf8');
 source=source.replace("import WindowResize from './PersistedWindowResize.jsx';",'const WindowResize=()=>null;').replace('import { TRACK_COLORS } from "./SequenceTracks.jsx";','const TRACK_COLORS={custom:"#b4bece",genes:"#66dfb1"};');
 source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
 if(native){globalThis.__compactQueryNative=native.create;source+='\nconst capture=globalThis.__compactQueryNative;';}
 else source+='\nfunction capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}';
 const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'});
 const result=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#query-consumer-'+(++serial))).default;
 if(native)delete globalThis.__compactQueryNative;
 return result;
}
for(const mappedGap of [false,true])test(`actual context, graph and evidence status disclose ${mappedGap?'mapped gap as unresolved':'original empty query without absence inference'}`,async()=>{
 const projectionScheduler=createProjectionTestScheduler();
 const track=await fixture(mappedGap?111:1001),result=await materializeVcfRegion(track,range);
 let state=applyAction(initialState(),{id:'seed',type:'load',payload:{...range,sequence:'A'.repeat(60),source:'SIMULATED',tracks:[result]}});
 if(mappedGap)state=applyAction(state,{id:'delete',type:'edit',payload:{start:0,end:60,sequence:''}});
 const data=projectEvidenceData({sourceData:state,state,historyIndex:null,draftPending:false,workspaceId:'mounted-query',analyses:[],evidenceTracks:[],hasEvidenceIntent:false},null);
 assert.deepEqual(data.tracks[0].features,[]);assert.equal(data.tracks[0].localQuery.returnedRecords,mappedGap?1:0);
 const native=createMountedNativeHost();
 const [GenomeContext,SequenceTracks,EvidenceStatus]=await Promise.all(['GenomeContext.jsx','SequenceTracks.jsx','EvidenceStatus.jsx'].map(file=>component(file,file==='EvidenceStatus.jsx'?native:null)));
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let root,observed;
 function Mounted(){
  const view={center:130,span:60};
  observed={context:GenomeContext({state,view,data,level:'sequence',onTracks(){}}),graph:SequenceTracks.type({projectionScheduler,workspaceId:'mounted-query',state,view,data,peers:[],onSelect(){},onZoom(){},onHover(){},onRange(){}}),status:{get children(){return native.snapshot().children;}}};return React.createElement(EvidenceStatus,{tracks:data.tracks,onRetry(){}});
 }
 try{
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Mounted)));
  await projectionScheduler.drain();
  for(const [consumer,tree]of Object.entries(observed)){
   if(mappedGap){assert.doesNotMatch(text(tree),/Local VCF query returned no records/,consumer);if(consumer!=='status')assert.match(text(tree),/Coverage unresolved/,consumer);}
   else{assert.match(text(tree),/Local VCF query returned no records for hg38 chr1:\[100,160\) \(reference coordinates\)/,consumer);assert.match(text(tree),/Current display coverage and genome-wide absence are not established/,consumer);}
  }
 }finally{try{if(root)await act(async()=>root.unmount());assert.equal(native.size,0);}finally{if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}}
});
test('actual service dedup/cache and mounted compact hook preserve the original query receipt',async()=>{
 const priorWorker=globalThis.Worker,priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT;let root,observed;
 try{
  delete globalThis.Worker;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  const track=await fixture(1001),snapshot=structuredClone(track);
  const first=await vcfSourceWork('vcf-region',{track,range}),cached=await vcfSourceWork('vcf-region',{track,range});
  assert.equal(first.localQuery.returnedRecords,0);assert.deepEqual(cached.localQuery,first.localQuery);
  const tracks=[track],overlays={};function Mounted(){observed=useCompactVcfTracks(tracks,range,'mounted-query',overlays);return null;}
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Mounted)));
  assert.equal(observed.tracks[0].status,'ready');assert.deepEqual(observed.tracks[0].localQuery,first.localQuery);assert.deepEqual(track,snapshot);
 }finally{try{if(root)await act(async()=>root.unmount());}finally{if(priorWorker===undefined)delete globalThis.Worker;else globalThis.Worker=priorWorker;if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;}}
});
