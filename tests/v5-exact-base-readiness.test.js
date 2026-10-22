import test from 'node:test';
import assert from 'node:assert/strict';
import {sequenceBase,lookupSequenceBase,createSequenceBaseLookup} from '../shared/sequence-navigation.js';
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
test('tagged failure and bounds require explicit compatible authority, not absence or an unrelated failed tile',()=>{
 const reference={genome:'hg38',chrom:'chr1',start:10,end:12,sequenceStatus:'failed',sequenceError:'Controlled failure'};
 assert.equal(lookupSequenceBase(10,project,reference).status,'failed');assert.equal(lookupSequenceBase(12,project,reference).status,'unloaded');
 assert.equal(lookupSequenceBase(10,project,{...reference,chrom:'chr2'}).status,'unloaded');assert.equal(lookupSequenceBase(1000,project,null).status,'unloaded');
 assert.equal(lookupSequenceBase(20,project,{...reference,chromosomeSize:20}).status,'out-of-bounds');assert.equal(lookupSequenceBase(20,project,{...reference,chromosomeSize:NaN}).status,'unloaded');
 for(const result of [lookupSequenceBase(10,project,reference),lookupSequenceBase(12,project,reference),lookupSequenceBase(20,project,{...reference,chromosomeSize:20})])assert.equal(Object.hasOwn(result,'base'),false);
});
test('actual region response shape supports every genuine IUPAC symbol; short and invalid payloads remain unloaded',()=>{
 const sequence='ACGTRYSWKMBDHVN',response={genome:'hg38',chrom:'chr1',start:10,end:25,sequence,source:'UCSC',tracks:[],warnings:[],fetchedAt:'2026-10-22T00:00:00.000Z'},lookup=createSequenceBaseLookup(project,response);
 assert.equal(sequence.split('').map((_,index)=>lookup(index+10).base).join(''),sequence);
 for(const reference of [{...response,end:26},{...response,sequence:'ACGT?YSWKMBDHVN'},{...response,end:undefined}])assert.equal(lookupSequenceBase(10,project,reference).status,'unloaded');
 assert.equal(lookupSequenceBase(100,{...project,browsingReference:true},response).status,'unloaded','browsed reference does not reuse another working interval');
});
