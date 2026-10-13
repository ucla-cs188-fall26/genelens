import test from 'node:test';
import assert from 'node:assert/strict';
import {createVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import {createImportContext} from '../shared/import-source-context.js';
import {materializeVcfRegion} from '../shared/vcf-materialization.js';
import {vcfSourceWork} from '../src/vcf-source-worker.js';

test('region cache preserves current track presentation and rejects changed assembly',async()=>{
 const text='##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tpublic-test\n1\t4\tv1\tA\tG\t50\tPASS\t.\tGT\t0/1\n1\t8\tv2\tC\tT\t50\tPASS\t.\tGT\t1/1\n';
 const options={assembly:'hg19',name:'Cache contract fixture',contigs:{chr1:100},reference:null};
 const dataset=createVcfSourceDataset(text,options,{samples:['public-test'],recordCount:2,variantCount:2,contigs:['chr1']});
 dataset.context=await createImportContext({workspaceId:'cache-fixture',revision:1,format:'vcf',text,...options});dataset.sourceSha256=dataset.context.textHash;
 const track={id:'cache-contract-source',assembly:'hg19',label:'Original label',color:'#111111',vcfDataset:dataset};
 const range={genome:'hg19',chrom:'chr1',start:0,end:100};
 const previousWorker=globalThis.Worker;
 class LocalWorker {
  postMessage(payload){Promise.resolve().then(()=>materializeVcfRegion(payload.track,payload.range)).then(result=>this.onmessage({data:{id:payload.id,result}}),error=>this.onmessage({data:{id:payload.id,error:error.message}}));}
  terminate(){}
 }
 globalThis.Worker=LocalWorker;
 try {
  const first=await vcfSourceWork('vcf-region',{track,range});assert.equal(first.features.length,2);
  const changed=await vcfSourceWork('vcf-region',{track:{...track,label:'Changed label',color:'#abcdef'},range});
  assert.equal(changed.label,'Changed label');assert.equal(changed.color,'#abcdef');assert.deepEqual(changed.features,first.features);
  await assert.rejects(()=>vcfSourceWork('vcf-region',{track:{...track,assembly:'hg38'},range}),/assembly differs/);
  const corrupt=structuredClone(track);corrupt.vcfDataset.sourceChunks[0]=text.replace('0/1','1/1');
  await assert.rejects(()=>vcfSourceWork('vcf-region',{track:corrupt,range}),/identity/);
 }finally{if(previousWorker===undefined)delete globalThis.Worker;else globalThis.Worker=previousWorker;}
});
