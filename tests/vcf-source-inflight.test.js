import test from 'node:test';
import assert from 'node:assert/strict';
import {createVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import {createImportContext} from '../shared/import-source-context.js';
import {materializeVcfRegion} from '../shared/vcf-materialization.js';
import {vcfSourceWork} from '../src/vcf-source-worker.js';
test('exact region consumers share one real decode with independent abort and current presentation',async()=>{
 const text='##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS\n1\t4\ta\tA\tG\t50\tPASS\t.\tGT\t0/1\n';
 const options={assembly:'hg19',name:'Inflight fixture',contigs:{chr1:100},reference:null},dataset=createVcfSourceDataset(text,options,{samples:['S'],recordCount:1,variantCount:1,contigs:['chr1']});
 dataset.context=await createImportContext({workspaceId:'inflight',revision:0,format:'vcf',text,...options});dataset.sourceSha256=dataset.context.textHash;
 const track={id:'inflight-fixture',assembly:'hg19',label:'A',vcfDataset:dataset},range={genome:'hg19',chrom:'chr1',start:0,end:10},workers=[],prior=globalThis.Worker;
 class WorkerTransport{constructor(){workers.push(this);this.terminations=0;}postMessage(payload){this.payload=payload;}terminate(){this.terminations++;}async release(){try{const result=await materializeVcfRegion(this.payload.track,this.payload.range);this.onmessage({data:{id:this.payload.id,result}});}catch(error){this.onmessage({data:{id:this.payload.id,error:error.message}});}}}
 globalThis.Worker=WorkerTransport;
 try{
  const a=new AbortController(),first=vcfSourceWork('vcf-region',{track,range},{signal:a.signal}),second=vcfSourceWork('vcf-region',{track:{...track,label:'B',color:'#abcdef'},range});
  assert.equal(workers.length,1);a.abort();await assert.rejects(first,/Cancelled/);assert.equal(workers[0].terminations,0);
  await workers[0].release();const result=await second;assert.equal(result.features.length,1);assert.equal(result.label,'B');assert.equal(result.color,'#abcdef');assert.equal(workers[0].terminations,1);
  const nextRange={...range,end:11},b=new AbortController(),c=new AbortController();const one=vcfSourceWork('vcf-region',{track,range:nextRange},{signal:b.signal}),two=vcfSourceWork('vcf-region',{track,range:nextRange},{signal:c.signal});assert.equal(workers.length,2);
  b.abort();await assert.rejects(one,/Cancelled/);assert.equal(workers[1].terminations,0);c.abort();await assert.rejects(two,/Cancelled/);assert.equal(workers[1].terminations,1);
  const thirdRange={...range,end:12},good=vcfSourceWork('vcf-region',{track,range:thirdRange}),corrupt=structuredClone(track);corrupt.vcfDataset.sourceChunks[0]=text.replace('0/1','1/1');const bad=vcfSourceWork('vcf-region',{track:corrupt,range:thirdRange});assert.equal(workers.length,4);
  await workers[2].release();await good;await workers[3].release();await assert.rejects(bad,/identity/);
  await assert.rejects(()=>vcfSourceWork('vcf-region',{track:{...track,assembly:'hg38'},range:thirdRange}),/assembly/);assert.equal(workers.length,4);
 }finally{if(prior===undefined)delete globalThis.Worker;else globalThis.Worker=prior;}
});
