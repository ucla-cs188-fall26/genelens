import test from 'node:test';
import assert from 'node:assert/strict';
import {detectImportFormat} from '../shared/import-detection.js';
import {parseImport} from '../shared/import-format.js';

for(const [format,text] of [
  ['fasta','\uFEFF>alpha description\nACGTRYN\n>beta\nTTA'],
  ['bed','chr1\t0\t10\tfeature\t0\t+'],
  ['gff3','##gff-version 3\nchr1\timport\texon\t1\t10\t.\t+\t.\tID=x'],
  ['gff3','chr1\timport\texon\t1\t10\t.\t+\t.\tID=x'],
  ['gtf','chr1\timport\texon\t1\t10\t.\t+\t.\tgene_id "g"; transcript_id "t";'],
  ['vcf','##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO'],
  ['project','{"format":"biolens-project","workspace":{}}'],
])test(`content detection selects ${format} without changing text`,()=>{assert.equal(detectImportFormat(text).format,format);});

test('conflicting signatures and untyped nine-column annotations remain ambiguous',()=>{
  for(const text of ['##gff-version 3\n##fileformat=VCFv4.2','chr1\tx\texon\t1\t10\t.\t+\t.\t.','chr1\t1\t2\tA\tC\t.\tPASS\t.'])assert.deepEqual([detectImportFormat(text).status,detectImportFormat(text).format],['ambiguous',null]);
});
test('raw sequence, unrelated JSON, empty content and filename-looking text do not invent a format or assembly',()=>{
  assert.equal(detectImportFormat('').status,'empty');for(const text of ['ACGT','sample.hg38.gff','{"other":"data"}'])assert.equal(detectImportFormat(text).status,'unknown');
  assert.equal(detectImportFormat('>unknown circular?\nACGT').assembly,undefined);
});
test('detection is not validation and never removes unsupported DNA symbols',()=>{
  const text='>sequence\nACGT?';assert.equal(detectImportFormat(text).format,'fasta');assert.throws(()=>parseImport(text,{format:'fasta'}),/Unsupported DNA alphabet/);assert.equal(text,'>sequence\nACGT?');
});
test('detected FASTA keeps separate identifiers and IUPAC ambiguity; coordinates convert once',()=>{
  const fasta='>alpha\nACGTRYN\n>beta\nTTN';const parsed=parseImport(fasta,{format:detectImportFormat(fasta).format});assert.deepEqual(parsed.sequences.map(row=>[row.id,row.sequence]),[['alpha','ACGTRYN'],['beta','TTN']]);
  const bed='chr1\t0\t10',gff='chr1\ti\texon\t1\t10\t.\t+\t.\tID=x';for(const text of [bed,gff]){const result=parseImport(text,{format:detectImportFormat(text).format,assembly:'explicit',contigs:{chr1:10}});assert.equal(result.records[0].start,0);assert.equal(result.records[0].end,10);assert.equal(result.assembly,'explicit');}
});
test('an explicit parser remains authoritative and rejects conflicting content',()=>{
  const text='chr1\t0\t10';assert.equal(detectImportFormat(text).format,'bed');assert.throws(()=>parseImport(text,{format:'fasta'}),/FASTA requires/);
});
