import test from 'node:test';
import assert from 'node:assert/strict';
import {parseImport} from '../shared/import-format.js';
import {createImportContext} from '../shared/import-source-context.js';
import {createVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import {materializeVcfRegion} from '../shared/vcf-materialization.js';
import {collectImportedVariants} from '../shared/variant-consequences.js';

test('compact materialization retains baseline mismatches, phase and literal source alleles',async()=>{
 const text='##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS\n1\t11\ta\tA\tG\t50\tPASS\t.\tGT:PS\t1|0:11\n1\t12\tb\tA\tT\t50\tPASS\t.\tGT:PSL\t1|0:a,b\n';
 const options={assembly:'hg19',name:'Declared QC fixture',contigs:{chr1:100},reference:{genome:'hg19',chrom:'chr1',start:10,sequence:'AC'}};
 const parsed=parseImport(text,{...options,format:'vcf'}),dataset=createVcfSourceDataset(text,options,{samples:['S'],recordCount:2,variantCount:2,contigs:['chr1']});
 dataset.context=await createImportContext({workspaceId:'qc',revision:0,format:'vcf',text,...options});dataset.sourceSha256=dataset.context.textHash;
 const track={id:'qc-source',assembly:'hg19',vcfDataset:dataset,features:[]},region=await materializeVcfRegion(track,{genome:'hg19',chrom:'chr1',start:10,end:12});
 const collected=collectImportedVariants([region],{});assert.equal(collected.records.length,2);assert.equal(collected.recordCount,2);
 const variants=region.features.flatMap(feature=>feature.details.variantRecords);
 assert.deepEqual(variants.map(v=>v.referenceMatch),[true,false]);assert.equal(variants[0].genotype.phaseSet,'11');assert.equal(variants[1].genotype.phased,false);
 assert.deepEqual(variants.map(v=>v.sourceFields),parsed.variants.map(v=>v.sourceFields));assert.equal(variants[0].chrom,'chr1');assert.equal(variants[0].sourceFields[0],'1');
 const corrupt=structuredClone(track);corrupt.vcfDataset.options.reference.sequence='AA';await assert.rejects(()=>materializeVcfRegion(corrupt,{genome:'hg19',chrom:'chr1',start:10,end:12}),/baseline|context/i);
});
