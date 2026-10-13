import test from 'node:test';
import assert from 'node:assert/strict';
import {parseVcfImport} from '../shared/vcf-import.js';
import {prepareAncestryInput,validateAncestryPanel} from '../shared/ancestry-input.js';
const panel={schema:'biolens-ancestry-panel/1',id:'synthetic',version:'1',assembly:'hg38',source:'Synthetic test only',markerPolicy:'Independent synthetic positions',markers:[{id:'m1',chrom:'chr1',start:100,reference:'A',alternate:'G'},{id:'m2',chrom:'chr2',start:200,reference:'C',alternate:'T'}],populations:[{name:'A',frequencies:{m1:.2,m2:.4}},{name:'B',frequencies:{m1:.8,m2:.6}}]};
function imported(){return parseVcfImport('##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tPerson\tOther\nchr1\t101\trs1\tA\tG\t50\tPASS\t.\tGT\t0/1\t0/0\nchr2\t201\trs2\tC\tT\t50\tPASS\t.\tGT\t1|1\t0|1',{assembly:'hg38'}).variants;}
test('recognizes allele-aligned VCF genotypes across chromosomes with explicit sample and pinned panel provenance',()=>{
  const records=imported(),result=prepareAncestryInput(records,panel,'Person');
  assert.equal(result.status,'prepared');assert.deepEqual(result.input.variants,[{id:'m1',dosage:1},{id:'m2',dosage:2}]);assert.equal(result.input.provenance.sample,'Person');assert.equal(result.input.provenance.markers[0].sourceVersion,records[0].sourceVersion);assert.equal(result.input.provenance.panel.version,'1');assert.deepEqual(result.input.populations,panel.populations);assert.equal(prepareAncestryInput(records,panel,'').input,null);assert.equal(prepareAncestryInput(records,panel,'Missing').input,null);
});
test('refuses wrong assembly, orientation, filter, missing alleles and baseline mismatches without inventing dosage',()=>{
  const original=imported().filter(record=>record.genotype.sample==='Person');
  for(const change of [{genome:'hg19'},{reference:'G',alternates:['A']},{filter:'.'},{filter:'LowQual'},{genotype:{sample:'Person',alleles:[0,null]}},{referenceMatch:false},{sourceVersion:null}]){
    const result=prepareAncestryInput(original.map(record=>({...record,...change})),panel,'Person');assert.equal(result.input,null);assert.equal(result.excluded.length,2);
  }
  const shortSequence=prepareAncestryInput([{sequence:'ACGT',genotype:{sample:'Person',alleles:[0,1]}}],panel,'Person');assert.equal(shortSequence.input,null);
});
test('duplicates cannot inflate independent-marker evidence and conflicting genotypes exclude marker',()=>{
  const records=imported().filter(record=>record.genotype.sample==='Person'),duplicate={...records[0]};
  assert.equal(prepareAncestryInput([...records,duplicate],panel,'Person').input.variants.length,2);
  const result=prepareAncestryInput([...records,{...duplicate,genotype:{sample:'Person',alleles:[1,1]}}],panel,'Person');assert.deepEqual(result.input.variants,[{id:'m2',dosage:2}]);assert.deepEqual(result.input.provenance.qc.conflictingMarkers,['m1']);
});
test('declared panel validation refuses missing frequency, duplicate coordinates, ambiguous alleles and unnamed provenance',()=>{
  for(const invalid of [{...panel,source:''},{...panel,markers:[...panel.markers,{...panel.markers[0],id:'another'}]},{...panel,populations:[panel.populations[0],{name:'B',frequencies:{m1:.8}}]},{...panel,markers:[{...panel.markers[0],alternate:'N'}]}])assert.throws(()=>validateAncestryPanel(invalid));
  assert.equal(validateAncestryPanel(panel),panel);
});
