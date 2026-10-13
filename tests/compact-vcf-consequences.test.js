import test from 'node:test';
import assert from 'node:assert/strict';
import {parseVcfImport} from '../shared/vcf-import.js';
import {createVcfSourceDataset} from '../shared/vcf-source-dataset.js';
import {createImportContext} from '../shared/import-source-context.js';
import {prepareCompactVariantRequest} from '../shared/vcf-materialization.js';
import {prepareVariantRequest} from '../shared/variant-consequences.js';
const header='##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS\tOTHER\n';
const state={genome:'hg19',chrom:'chr1',start:10,reference:'AAAAAAAAAA'};
async function fixture(rows,assembly='hg19'){
 const text=header+rows.join('\n')+'\n',options={assembly,name:'Declared phase fixture',contigs:{chr1:10000},reference:{...state,genome:assembly,sequence:state.reference}};
 const parsed=parseVcfImport(text,options),dataset=createVcfSourceDataset(text,options,{samples:['S','OTHER'],recordCount:rows.length,variantCount:rows.length*2,contigs:['chr1']});
 dataset.context=await createImportContext({workspaceId:'phase',revision:0,format:'vcf',text,...options});dataset.sourceSha256=dataset.context.textHash;
 const id='phase-'+assembly,records=parsed.variants.map(record=>({...record,sourceTrack:id}));
 return {track:{id,assembly,vcfDataset:dataset,features:[]},records};
}
test('compact consequences preserve inside/outside phase membership and expanded semantics',async()=>{
 for(const [format,gt] of [['GT:PS','1|0:11'],['GT:PSL','1|0:a,b'],['GT','0/1']]){
  const f=await fixture([`1\t11\ta\tA\tG\t50\tPASS\t.\t${format}\t${gt}\t0/0`,`1\t101\tb\tA\tT\t50\tPASS\t.\t${format}\t${gt}\t0/0`]);
  const actual=await prepareCompactVariantRequest({tracks:[f.track],state,sample:'S'});
  assert.deepEqual(actual,prepareVariantRequest(state,f.records,'S'));assert.equal(actual.records.length,2);assert.equal(actual.scope.outsideBaseline,1);
  assert.deepEqual(await prepareCompactVariantRequest({tracks:[f.track],state,sample:'OTHER'}),prepareVariantRequest(state,f.records,'OTHER'));
  assert.equal((await prepareCompactVariantRequest({tracks:[{...f.track,enabled:false}],state,sample:'S'})).records.length,0);
 }
});
test('compact mixed-assembly sources retain exact enabled and other-locus counts',async()=>{
 const rows=['1\t11\ta\tA\tG\t50\tPASS\t.\tGT:PS\t1|0:11\t0/0'],a=await fixture(rows),b=await fixture(rows,'hg38');
 const actual=await prepareCompactVariantRequest({tracks:[a.track,b.track],state,sample:'S'});
 assert.deepEqual(actual,prepareVariantRequest(state,[...a.records,...b.records],'S'));assert.equal(actual.scope.otherLocus,1);assert.equal(actual.scope.totalEnabledRecords,4);
});
test('compact whole-chromosome preparation does not evade original cap or unknown baseline',async()=>{
 const f=await fixture(Array.from({length:101},(_,i)=>`1\t${11+i}\tv${i}\tA\tG\t50\tPASS\t.\tGT:PS\t1|0:11\t0/0`));
 const actual=await prepareCompactVariantRequest({tracks:[f.track],state,sample:'S'});assert.deepEqual(actual,prepareVariantRequest(state,f.records,'S'));assert.equal(actual.capped,true);assert.equal(actual.omittedForLimit,101);assert.equal(actual.records.length,0);
 const unknown={...state,reference:''};assert.deepEqual(await prepareCompactVariantRequest({tracks:[f.track],state:unknown,sample:'S'}),prepareVariantRequest(unknown,f.records,'S'));
 const corrupt=structuredClone(f.track);corrupt.vcfDataset.options.reference.sequence='CCCC';await assert.rejects(()=>prepareCompactVariantRequest({tracks:[corrupt],state,sample:'S'}),/baseline|context/i);
});
