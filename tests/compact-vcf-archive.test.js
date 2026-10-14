import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../shared/model.js';
import {createVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import {createImportContext} from '../shared/import-source-context.js';
import {recordFingerprint} from '../shared/evidence.js';
import {validateProjectBundle} from '../shared/import-format.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {verifyCompactVcfSources} from '../shared/vcf-archive-validation.js';
import {archiveWorkspaceProjection} from '../shared/archive-catalog.js';

async function fixture(){
 const text='##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tfixture\n1\t4\tv1\tA\tG\t50\tPASS\t.\tGT\t0/1\n1\t8\tv2\tC\tT\t50\tPASS\t.\tGT\t1/1\n';
 const options={assembly:'hg19',name:'Compact archive fixture',contigs:{chr1:100},reference:null};
 const dataset=createVcfSourceDataset(text,options,{samples:['fixture'],recordCount:2,variantCount:2,contigs:['chr1']});
 dataset.context=await createImportContext({workspaceId:'compact-archive',revision:0,format:'vcf',text,...options});dataset.sourceSha256=dataset.context.textHash;
 const state=initialState();state.tracks=[{id:'compact-source',assembly:'hg19',sourceVersion:dataset.sourceSha256,source:'User import',features:[],vcfDataset:dataset}];
 return {workspace:{id:'compact-archive',state,initial:initialState(),events:[],revision:0},text};
}

test('compact VCF remains lossless through coherent archive and ordinary project validation',async()=>{
 const {workspace,text}=await fixture();
 const archive=await createProjectArchive(workspace);
 assert.equal(await verifyProjectArchive(archive),true);
 const imported=validateProjectBundle(JSON.parse(JSON.stringify(archive)));
 assert.equal(archiveWorkspaceProjection(imported).state.tracks[0].vcfDataset.sourceChunks.join(''),text);
 assert.ok(Buffer.byteLength(JSON.stringify(imported))<10_000_000);
});

test('legacy project verification also rejects altered source, context, counts or track assembly',async()=>{
 const {workspace}=await fixture();
 const bundle={workspace};
 for(const mutate of [
  track=>{const dataset=track.vcfDataset;dataset.sourceChunks[0]=dataset.sourceChunks[0].replace('0/1','1/1');dataset.sourceVersion=recordFingerprint(dataset.sourceChunks.join(''));},
  track=>{track.vcfDataset.options.reference={genome:'hg19',chrom:'chr1',start:0,sequence:'AAAA'};},
  track=>{track.vcfDataset.variantCount=3;},
  track=>{track.assembly='hg38';},
  track=>{track.vcfDataset.contigs=['chr2'];},
 ]){
  const changed=structuredClone(bundle);mutate(changed.workspace.state.tracks[0]);
  await assert.rejects(()=>verifyProjectArchive(changed),/Compact VCF/);
 }
 assert.equal(await verifyCompactVcfSources(bundle),true);
});
