import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState} from '../shared/model.js';
import {isImportedTrack,createImportContext} from '../shared/import-source-context.js';
import {createTranscriptCatalogReader} from '../shared/transcript-catalog.js';
import {createVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import {materializeVcfRegion} from '../shared/vcf-materialization.js';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';

const workingDisclosureURL=await actualJsxCompiler()(new URL('../src/WorkingTranscriptDisclosure.jsx',import.meta.url));

const require=createRequire(import.meta.url);
let serial=0;
async function mountedProof(run){
 const prior=Object.fromEntries(['window','localStorage','IS_REACT_ACT_ENVIRONMENT','__catalogProof'].map(key=>[key,globalThis[key]]));
 const pending=[],counts=new Map(),catalogs=[],compactSnapshots=[],values=new Map();
 const owner={React,work:(_operation,payload)=>new Promise((resolve,reject)=>pending.push({payload,resolve,reject})),
  classify:track=>{counts.set(track,(counts.get(track)||0)+1);return isImportedTrack(track);},
  reader:parse=>{const read=createTranscriptCatalogReader(parse),observe=tracks=>{const result=read(tracks);catalogs.push({tracks,result});return result;};observe.sources=()=>read.sources();return observe;}};
 globalThis.window=new EventTarget();globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.__catalogProof=owner;
 let root;
 try{
  const hookURL=new URL('../src/use-compact-vcf-tracks.js',import.meta.url);
  let hook=await readFile(hookURL,'utf8');
  const seam="import {vcfSourceWork} from './vcf-source-worker.js';";
  assert.ok(hook.includes(seam));
  hook=hook.replace(seam,'const vcfSourceWork=(...args)=>globalThis.__catalogProof.work(...args);');
  hook=hook.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,hookURL).href:pathToFileURL(require.resolve(specifier)).href)}`);
  const hookModule=await import('data:text/javascript;base64,'+Buffer.from(hook).toString('base64')+'#compact-proof-'+(++serial));
  owner.useCompactVcfTracks=(...args)=>{const result=hookModule.useCompactVcfTracks(...args);compactSnapshots.push(result);return result;};
  const url=new URL('../src/AutomaticAnalysis.jsx',import.meta.url);let source=await readFile(url,'utf8');
// Bind the actual optional hook the extracted controller now calls; omitted jasparInput keeps its legacy path.
source="import {useOwnedJasparCollection} from './use-owned-jaspar-collection.js';\n"+source;
  const jaspar=await readFile(new URL('../src/JasparCollection.jsx',import.meta.url),'utf8');
  const hookStart=jaspar.indexOf('export function useJasparCollectionController('),hookEnd=jaspar.indexOf('function JasparCollection(');
  assert.ok(hookStart>=0&&hookEnd>hookStart);
  source=source.replace("import JasparCollection,{useJasparCollectionController} from './JasparCollection.jsx';",'const JasparCollection=()=>null;'+jaspar.slice(hookStart,hookEnd).replace('export function','function'));
  source=source.replace("import {useCompactVcfTracks} from './use-compact-vcf-tracks.js';",'const {useCompactVcfTracks}=globalThis.__catalogProof;');
  source=source.replace("import {isImportedTrack,sourceScopedImportedTracks} from '../shared/import-source-context.js';",`import {sourceScopedImportedTracks} from ${JSON.stringify(new URL('../shared/import-source-context.js',url).href)};const isImportedTrack=globalThis.__catalogProof.classify;`);
  const catalogImport="import {createTranscriptCatalogReader,selectTranscriptCatalog,selectTranscriptPrioritySource} from '../shared/transcript-catalog.js';";
  assert.ok(source.includes(catalogImport),'instrument the actual current catalog import without dropping priority selection');
  source=source.replace(catalogImport,`import {selectTranscriptCatalog,selectTranscriptPrioritySource} from ${JSON.stringify(new URL('../shared/transcript-catalog.js',url).href)};const createTranscriptCatalogReader=globalThis.__catalogProof.reader;`);
  source=source.replace(/^import (\w+) from ['"]([^'"]+\.jsx)['"];$/gm,(_,name)=>`const ${name}=()=>null;`);
  source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,url).href:specifier.startsWith('file:')?specifier:pathToFileURL(require.resolve(specifier)).href)}`);
  source=source.replace('from '+JSON.stringify(new URL('./WorkingTranscriptDisclosure.jsx',url).href),'from '+JSON.stringify(workingDisclosureURL));
  source=source.replace("new URL('./automatic-analysis.worker.js',import.meta.url)",JSON.stringify(new URL('../src/automatic-analysis.worker.js',import.meta.url).href));
  source+='\nfunction capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}export function Mounted(props){AutomaticAnalysis(props);return null;}';
  source=source.replace('from '+JSON.stringify(new URL('./AnalysisCoordinatePresentation.jsx',url).href),'from '+JSON.stringify(await actualJsxCompiler()(new URL('../src/AnalysisCoordinatePresentation.jsx',import.meta.url))));
const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'capture'});
  const {Mounted}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#catalog-proof-'+(++serial));
  const canvas={width:20,height:20};root=createRoot(canvas);
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  let props;
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Mounted,props)));};
  await run({render,pending,counts,catalogs,compactSnapshots,props:()=>props});
 }finally{
  try{if(root)await act(async()=>root.unmount());}finally{for(const [key,value] of Object.entries(prior)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
 }
}

for(const disposition of ['complete','failed'])test(`actual compact ${disposition} publication preserves unchanged projected catalog classification`,async()=>{
 await mountedProof(async({render,pending,counts,catalogs,compactSnapshots,props})=>{
  const workingOrdinary={id:'working-only',kind:'gene',features:[{name:'working',start:0,end:10}]};
  const transcript={schema:'biolens-transcript-model/1',id:'projected-transcript',genome:'hg38',chrom:'chr1',strand:'+',exons:[{start:20,end:30}],cdsStart:20,cdsEnd:29,geneticCode:1,sourceVersion:'controlled-source',version:'1'};
  const projectedOrdinary={id:'projected-only',kind:'gene',features:[{name:'projected',start:20,end:30,provenance:{source:'fixture ordinary'},details:{transcriptModel:transcript}}]};
  const text='##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS\n1\t11\tv\tA\tG\t50\tPASS\t.\tGT\t0/1\n';
  const options={assembly:'hg38',name:'Generated catalog proof fixture',contigs:{chr1:100000}};
  const dataset=createVcfSourceDataset(text,options,{samples:['S'],recordCount:1,variantCount:1,contigs:['chr1']});
  dataset.context=await createImportContext({workspaceId:'proof-owner',revision:0,format:'vcf',text,...options});dataset.sourceSha256=dataset.context.textHash;
  const compact={id:'compact-source',kind:'variant',assembly:'hg38',source:'User VCF import',features:[],vcfDataset:dataset};
  const state={...initialState(),genome:'hg38',chrom:'chr1',start:0,end:60,sequence:'A'.repeat(60),reference:'A'.repeat(60),tracks:[workingOrdinary,compact],overlays:{}};
  const projected=[projectedOrdinary];
  const originalState=structuredClone(state),originalProjected=structuredClone(projected);
  await render({state,tracks:projected,owner:'proof-owner',selected:null,range:null,reference:state,enabled:false,presentationVisible:false});
  assert.notEqual(state.tracks,projected);assert.notEqual(workingOrdinary,projectedOrdinary);
  assert.equal(pending.length,1);assert.equal(pending[0].payload.track,compact);
  assert.deepEqual(pending[0].payload.range,{genome:'hg38',chrom:'chr1',start:0,end:60});
  assert.equal(counts.get(workingOrdinary),1);assert.equal(counts.get(projectedOrdinary),1);
  const first=catalogs.at(-1);assert.deepEqual(first.tracks.map(track=>track.id),['projected-only','compact-source']);
  assert.equal(first.tracks[0],projectedOrdinary);assert.equal(first.tracks[1].status,'loading');assert.deepEqual(first.result,[transcript]);
  await render({presentationVisible:false});
  assert.equal(counts.get(projectedOrdinary),1,'ordinary unchanged rerender alone does not reclassify');
  let materialized;
  if(disposition==='complete'){
   materialized=await materializeVcfRegion(pending[0].payload.track,pending[0].payload.range);
   assert.ok(materialized.features.length>0,'Real verified VCF materializer produces source records');
   await act(async()=>pending[0].resolve(materialized));
  }
  else await act(async()=>pending[0].reject(new Error('controlled materialization failure')));
  assert.equal(props().tracks,projected);assert.equal(props().state,state);assert.equal(pending.length,1);
  assert.equal(counts.get(workingOrdinary),1,'working-state classification stays memoized');
  assert.equal(counts.get(projectedOrdinary),1,'real compact publication updates catalog without repeating unchanged ordinary classification');
  const last=catalogs.at(-1);assert.deepEqual(last.tracks.map(track=>track.id),['projected-only','compact-source']);
  assert.equal(last.tracks[0],projectedOrdinary);assert.deepEqual(last.result,first.result);
  assert.equal(last.tracks[1].assembly,'hg38');assert.deepEqual(last.tracks[1].vcfDataset.context,dataset.context);
  if(disposition==='complete'){
   assert.equal(compactSnapshots.at(-1).tracks[0].status,'ready');
   assert.deepEqual(compactSnapshots.at(-1).tracks[0].features,materialized.features);
   assert.equal(last.tracks[1].status,'ready');assert.equal(last.tracks[1].error,undefined);
   assert.deepEqual(last.tracks[1].features,materialized.features,'Scoped catalog retains actual verified materialization records');
   assert.deepEqual(last.tracks[1].materializedRange,materialized.materializedRange);
  }else{
   // Scoped presentation must retain the failed lifecycle, not flatten it
   // into an unmaterialized declaration while catalog classification is reused.
   assert.equal(last.tracks[1].status,'failed');
   assert.equal(last.tracks[1].error,'controlled materialization failure');
   assert.deepEqual(last.tracks[1].features,[]);
   assert.equal(compactSnapshots.at(-1).tracks[0].status,'failed');
   assert.equal(compactSnapshots.at(-1).tracks[0].error,'controlled materialization failure');
  }
  assert.deepEqual(state,originalState);assert.deepEqual(projected,originalProjected);
  assert.equal(props().state.sequence,'A'.repeat(60));
  await render({tracks:[...projected]});assert.equal(counts.get(projectedOrdinary),2,'new projected array is an independent invalidation');
  assert.equal(counts.get(workingOrdinary),1);
  await render({owner:'next-owner'});
  assert.equal(pending.length,2,'Owner transition uses actual compact request lifecycle');
  assert.equal(counts.get(projectedOrdinary),2,'Owner transition does not reclassify unchanged projected inputs');
  assert.deepEqual(catalogs.at(-1).result,[transcript]);
  const otherScope={...state,genome:'hg19',chrom:'chr2'};
  await render({state:otherScope,reference:otherScope});
  assert.equal(counts.get(projectedOrdinary),2,'Source-scope transition does not invalidate context-independent classification');
  assert.equal(catalogs.at(-1).tracks[1].status,'unavailable','Imported scope is independently re-evaluated');
  assert.match(catalogs.at(-1).tracks[1].error,/another assembly\/contig/);
  const changedProjected={...projectedOrdinary,features:projectedOrdinary.features.map(feature=>({...feature,provenance:{source:'User import'}}))};
  await render({tracks:[changedProjected]});
  assert.equal(counts.get(changedProjected),1,'Immutable provenance replacement is freshly classified');
  assert.deepEqual(catalogs.at(-1).tracks.map(track=>track.id),['compact-source']);
  assert.deepEqual(catalogs.at(-1).result,[],'Previously ordinary transcript does not survive import reclassification');
  assert.deepEqual(state,originalState);assert.deepEqual(projected,originalProjected);
 });
});
