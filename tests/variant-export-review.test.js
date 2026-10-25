import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {exportVariantVcf,reviewVariantVcf} from '../shared/variant-export.js';
import {exportVariantVcf as original} from './helpers/variant-export-before-review.js';

const source=(sequence,start=100)=>applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr11',start,sequence,source:'SIMULATED'}});
const edit=(state,start,end,sequence)=>applyAction(state,{id:'edit',type:'edit',payload:{start,end,sequence}});
test('compatibility review shares original exact errors and download bytes through normalization and mapping decisions',()=>{
 const states=[];
 for(const sequence of ['ACGTACGT','AAAAAAAA','ACACACAC'])for(const start of [0,100]){
  const base=source(sequence,start);states.push(base);
  for(let offset=0;offset<=sequence.length;offset++)for(const replacement of ['','A','T','N'])states.push(edit(base,offset,Math.min(offset+1,sequence.length),replacement));
 }
 const reversed=source('ACGT');reversed.sequenceRevision.segments[0].orientation='-';states.push(reversed);
 const mismatched=source('ACGT');mismatched.sequenceRevision.reference.contig='other';states.push(mismatched);
 const before=structuredClone(states);let compatible=0,rejected=0;
 for(const state of states){let text,error;try{text=original(state);}catch(value){error=value.message;}
  const review=reviewVariantVcf(state);assert.equal(review.kind,'vcf');
  if(error){rejected++;assert.equal(review.compatible,false);assert.equal(review.error,error);assert.throws(()=>exportVariantVcf(state),value=>value.message===error);}
  else{compatible++;assert.equal(review.compatible,true);assert.equal(exportVariantVcf(state),text);assert.equal(review.hasDifference,text.split('\n').some(line=>line&&!line.startsWith('#')));}
 }
 assert.ok(compatible>0&&rejected>0);assert.deepEqual(states,before);
});
