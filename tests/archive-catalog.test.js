import test from 'node:test';
import assert from 'node:assert/strict';
import {createVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import {createImportContext} from '../shared/import-source-context.js';
import {initialState} from '../shared/model.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {archiveWorkspaceProjection,createArchiveCatalogResolver,assertArchiveLogicalBounds} from '../shared/archive-catalog.js';
import {reconstructArchiveAncestor} from '../shared/archive-ancestors.js';
import {inputHash} from '../shared/analysis-run.js';
import {validateProjectBundle} from '../shared/import-format.js';
async function fixture(){
 const text='##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tsample\nchr1\t4\tv1\tA\tG\t50\tPASS\t.\tGT\t0/1\n';
 const options={assembly:'hg19',name:'catalog fixture',contigs:{chr1:100},reference:null};
 const dataset=createVcfSourceDataset(text,options,{samples:['sample'],recordCount:1,variantCount:1,contigs:['chr1']});dataset.context=await createImportContext({workspaceId:'catalog',revision:0,format:'vcf',text,...options});dataset.sourceSha256=dataset.context.textHash;
 const state=initialState();state.tracks=[{id:'vcf',assembly:'hg19',sourceVersion:dataset.sourceSha256,vcfDataset:dataset,features:[]}];return {id:'catalog',state,initial:structuredClone(state),events:[],revision:0};
}
test('fixed VCF catalog is lossless and repeated schema3 ancestors retain original identities',async()=>{
 const work=await fixture(),first=await createProjectArchive(work,{evidence:work.state,viewedState:work.state});
 assert.equal(first.archive.valueCatalog.length,1);assert.deepEqual(archiveWorkspaceProjection(first).state,work.state);await verifyProjectArchive(first);
 let previous=first;for(let i=0;i<3;i++){const next=await createProjectArchive({...work,archivedSnapshots:previous.archive});await verifyProjectArchive(next);assert.deepEqual(reconstructArchiveAncestor(next.archive,next.archive.ancestorIds[0]),previous.archive);assert.equal(next.archive.valueCatalog.length,1);previous=next;}
});
test('catalog rejects missing, duplicate, wrong kind, altered literals and reference cycles',async()=>{
 const first=await createProjectArchive(await fixture());
 for(const mutate of [a=>a.valueCatalog.push(a.valueCatalog[0]),a=>a.valueCatalog[0].kind='annotation',a=>a.valueCatalog[0].value.samples=['invented'],a=>a.valueCatalog[0].value=a.sections.document.state.tracks[0].vcfDataset,a=>a.sections.document.state.tracks[0].vcfDataset.id='0'.repeat(64)]){
  const bad=structuredClone(first);mutate(bad.archive);assert.throws(()=>archiveWorkspaceProjection({...bad,workspace:bad.archive.sections.document}));
 }
 const resolver=createArchiveCatalogResolver(first.archive);assert.throws(()=>resolver({...first.workspace.state.tracks[0].vcfDataset,kind:'annotation'}));
});
test('logical fanout counts every serialized occurrence despite memoized unique allocations',()=>{
 const shared={text:'x'.repeat(100000)};assert.throws(()=>assertArchiveLogicalBounds(Array(400).fill(shared)),/32 MB/);
 const cycle={};cycle.self=cycle;assert.throws(()=>assertArchiveLogicalBounds(cycle),/acyclic/);
 const accessor={};Object.defineProperty(accessor,'text',{enumerable:true,get(){throw Error('must not run getter');}});assert.throws(()=>assertArchiveLogicalBounds(accessor),/accessors/);
});
test('literal schema2 ancestor checksums and original pool ordering survive schema3 export',async()=>{
 const work=await fixture(),legacy=structuredClone(await createProjectArchive(work));
 legacy.version=4;legacy.archive.schema='biolens-coherent-archive/2';
 const dataset=work.state.tracks[0].vcfDataset;
 legacy.workspace=structuredClone(work);legacy.archive.sections.document=structuredClone(work);legacy.archive.sections.evidence.storedTracks=structuredClone(work.state.tracks);
 delete legacy.archive.valueCatalog;for(const [key,value] of Object.entries(legacy.archive.sections))legacy.archive.checksums[key]=await inputHash(value);
 const {integrity,...body}=legacy;legacy.integrity.digest=await inputHash(body);await verifyProjectArchive(legacy);
 const next=await createProjectArchive({...work,archivedSnapshots:legacy.archive});await verifyProjectArchive(next);assert.deepEqual(reconstructArchiveAncestor(next.archive,next.archive.ancestorIds[0]),legacy.archive);assert.deepEqual(archiveWorkspaceProjection(next).state.tracks[0].vcfDataset,dataset);
});
test('reference-shaped user metadata remains inert outside declared track slots',async()=>{
 const work=await fixture(),opaque={vcfDataset:{schema:'biolens-archive-vcf-source-ref/1',kind:'annotation',id:'0'.repeat(64)}};
 work.state.annotations=[{id:'opaque',kind:'highlight',start:0,end:0,label:'note',metadata:opaque}];work.state.models=[{id:'model',metadata:opaque}];
 const bundle=await createProjectArchive(work);assert.equal(await verifyProjectArchive(bundle),true);validateProjectBundle(bundle);
 assert.deepEqual(archiveWorkspaceProjection(bundle).state.annotations[0].metadata,opaque);assert.deepEqual(archiveWorkspaceProjection(bundle).state.models[0].metadata,opaque);
});
test('actual import and archive verification reject logical fanout before scientific parsing or clone',async()=>{
 const bundle=structuredClone(await createProjectArchive(await fixture()));
 // Scientific parsing this deliberately invalid literal would throw a VCF error.
 // Structural catalog/hash validation can safely bound it without source parsing.
 const value={schema:'biolens-vcf-source-dataset/1',sourceChunks:[17],padding:'x'.repeat(250000)},kind='vcf-source-dataset',id=await inputHash({kind,value});
 bundle.archive.valueCatalog.push({kind,id,value});bundle.workspace.state.tracks=Array.from({length:150},(_,i)=>({id:'fanout-'+i,vcfDataset:{schema:'biolens-archive-vcf-source-ref/1',kind,id}}));
 const original=globalThis.structuredClone;let clones=0;globalThis.structuredClone=(...args)=>{clones++;return original(...args);};
 try{assert.throws(()=>validateProjectBundle(bundle),/Expanded archive projection/);await assert.rejects(()=>verifyProjectArchive(bundle),/Expanded archive projection/);assert.equal(clones,0);}finally{globalThis.structuredClone=original;}
});
test('historical schema3 logical fanout also rejects before source parsing or clone',async()=>{
 const work=await fixture(),first=await createProjectArchive(work),bundle=structuredClone(await createProjectArchive({...work,archivedSnapshots:first.archive}));
 const value={schema:'biolens-vcf-source-dataset/1',sourceChunks:[17],padding:'x'.repeat(250000)},kind='vcf-source-dataset',id=await inputHash({kind,value}),body=bundle.archive.ancestorPool[0].body;
 bundle.archive.valueCatalog.push({kind,id,value});body.valueCatalog.push({kind,id,value});body.sections.document.state.tracks=Array.from({length:150},(_,i)=>({id:'historical-fanout-'+i,vcfDataset:{schema:'biolens-archive-vcf-source-ref/1',kind,id}}));
 const original=globalThis.structuredClone;let clones=0;globalThis.structuredClone=(...args)=>{clones++;return original(...args);};
 try{assert.throws(()=>validateProjectBundle(bundle),/Expanded archive projection/);await assert.rejects(()=>verifyProjectArchive(bundle),/Expanded archive projection/);assert.equal(clones,0);}finally{globalThis.structuredClone=original;}
});
