import test from 'node:test';
import assert from 'node:assert/strict';
import {sequenceBase} from '../shared/sequence-navigation.js';
const project={genome:'hg38',chrom:'chr1',start:100,sequence:'ACGT'};
test('real retrieved ambiguity remains a base, but missing sequence is never synthesized N',()=>{
 assert.equal(sequenceBase(10,project,{genome:'hg38',chrom:'chr1',start:10,end:12,sequence:'NR'}),'N');
 assert.equal(sequenceBase(11,project,{genome:'hg38',chrom:'chr1',start:10,end:12,sequence:'NR'}),'R');
 assert.equal(sequenceBase(12,project,null),null);
});
test('wrong-locus and short declared reference responses cannot supply exact bases',()=>{
 assert.equal(sequenceBase(10,project,{genome:'hg19',chrom:'chr1',start:10,end:11,sequence:'A'}),null);
 assert.equal(sequenceBase(10,project,{genome:'hg38',chrom:'chr2',start:10,end:11,sequence:'A'}),null);
 assert.equal(sequenceBase(10,project,{genome:'hg38',chrom:'chr1',start:10,end:12,sequence:'A'}),null);
});
test('acknowledged working DNA retains precedence over reference flanks including genuine N',()=>{
 const working={...project,sequence:'NRYA'},reference={genome:'hg38',chrom:'chr1',start:98,end:106,sequence:'CCCCCCCC'};
 assert.equal(sequenceBase(100,working,reference),'N');assert.equal(sequenceBase(101.5,working,reference),'R');assert.equal(sequenceBase(98,working,reference),'C');
});
