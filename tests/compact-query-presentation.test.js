import test from 'node:test';
import assert from 'node:assert/strict';
import {createVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import {createImportContext,projectImportedTracks} from '../shared/import-source-context.js';
import {materializeVcfRegion} from '../shared/vcf-materialization.js';
import {compactEmptyQueryMessage} from '../shared/compact-query-presentation.js';
import {emptyEvidenceMessage} from '../shared/evidence-display-status.js';
import {evidenceCoverageLabel} from '../shared/evidence.js';
import {initialState,applyAction} from '../shared/model.js';
const range={genome:'hg38',chrom:'chr1',start:100,end:160};
export async function queryFixture(position=1001){
 const text=`##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS\n1\t${position}\tv\tA\tG\t50\tPASS\t.\tGT\t0/1\n`;
 const options={assembly:'hg38',name:'Empty query fixture',contigs:{chr1:100000}};
 const dataset=createVcfSourceDataset(text,options,{samples:['S'],recordCount:1,variantCount:1,contigs:['chr1']});
 dataset.context=await createImportContext({workspaceId:'empty-query',revision:0,format:'vcf',text,...options});dataset.sourceSha256=dataset.context.textHash;
 const track={id:'query-source',label:'Local source',kind:'custom',type:'vcf',assembly:'hg38',source:'User VCF import',status:'ready',features:[],vcfDataset:dataset};
 return {track,range,result:await materializeVcfRegion(track,range)};
}
test('actual materializer records bounded source query outcome, never genome or working-display absence',async()=>{
 const {result}=await queryFixture();assert.equal(result.localQuery.returnedRecords,0);assert.ok(result.localQuery.warnings.length>0,'Parser advisory warnings remain available');
 const message=compactEmptyQueryMessage(result,range);assert.match(message,/Local VCF query returned no records for hg38 chr1:\[100,160\) \(reference coordinates\)/);assert.match(message,/Current display coverage and genome-wide absence are not established/);
 assert.equal(emptyEvidenceMessage(result,range),message);assert.equal(evidenceCoverageLabel(result),message);
 const foreign=emptyEvidenceMessage(result,{genome:'hg38',chrom:'chr2'});assert.match(foreign,/Coverage unresolved/);
});
test('declaration, stale binding, unknown receipt, partial flags and malformed metadata remain unresolved',async()=>{
 const {track,result}=await queryFixture();assert.equal(compactEmptyQueryMessage(track), '');
 const mutations=[r=>delete r.localQuery,r=>r.localQuery.schema='future',r=>r.localQuery.sourceSha256='b'.repeat(64),r=>r.localQuery.parserVersion='future',r=>r.localQuery.sourceVersion='other',r=>r.localQuery.domain='project',r=>r.localQuery.returnedRecords=1,r=>r.localQuery.start=-1,r=>r.localQuery.end=100,r=>r.materializedRange.end++,r=>r.localQuery.chrom='chr2',r=>r.vcfDataset.context.textHash='b'.repeat(64),r=>r.vcfDataset.contigs={},r=>r.localQuery.warnings='unknown',r=>r.localQuery.warnings=['x'.repeat(4097)],r=>r.localQuery.partial=true,r=>r.localQuery.truncated=true,r=>r.status='loading',r=>r.status='failed',r=>r.status='unknown',r=>r.error='failed',r=>r.truncated=true,r=>r.viewportCoverage={partial:true},r=>r.completeness={complete:false}];
 for(const mutate of mutations){const altered=structuredClone(result);mutate(altered);assert.equal(compactEmptyQueryMessage(altered),'',mutate.toString());}
 for(const mutate of [r=>{r.vcfDataset.parserVersion='future';r.localQuery.parserVersion='future';},r=>{delete r.vcfDataset.parserVersion;delete r.localQuery.parserVersion;},r=>r.vcfDataset.schema='future',r=>r.vcfDataset.context.schema='future',r=>r.vcfDataset.context.format='bed',r=>{delete r.vcfDataset.sourceVersion;delete r.localQuery.sourceVersion;},r=>{r.vcfDataset.sourceVersion='unbounded version';r.localQuery.sourceVersion='unbounded version';}]){
  const altered=structuredClone(result);mutate(altered);assert.equal(compactEmptyQueryMessage(altered),'',mutate.toString());
 }
 assert.match(emptyEvidenceMessage({...track,status:'complete',completeness:{complete:true}}),/Coverage unresolved/,'Generic completeness cannot certify compact query');
});
test('nonempty source query mapped away by a real deletion is not relabeled empty',async()=>{
 const {result}=await queryFixture(111);assert.ok(result.features.length>0);assert.ok(result.localQuery.returnedRecords>0);
 const base=applyAction(initialState(),{id:'seed',type:'load',payload:{...range,sequence:'A'.repeat(60),source:'SIMULATED',tracks:[result]}});
 const edited=applyAction(base,{id:'delete-source',type:'edit',payload:{start:0,end:60,sequence:''}});
 const [projected]=projectImportedTracks([result],edited);assert.deepEqual(projected.features,[]);assert.ok(projected.localQuery.returnedRecords>0);assert.equal(compactEmptyQueryMessage(projected),'');assert.match(emptyEvidenceMessage(projected),/Coverage unresolved/);assert.match(evidenceCoverageLabel(projected),/Coverage unresolved/);
});
