import test from 'node:test';
import assert from 'node:assert/strict';
import {localConsequences,localConsequencesWork} from '../shared/transcript-consequences.js';
import {localConsequences as original} from './helpers/transcript-consequences-original.js';

function drain(work){for(let i=0;i<10000;i++){const step=work.next();if(step.done)return step.value;}assert.fail('Finite malformed fixture continuation bound');}
const sequence='ATGAAACCCTAA';
const state={genome:'custom',chrom:'SIMULATED',start:100,sequence,reference:sequence,analysisReferenceSegments:[{genome:'custom',chrom:'SIMULATED',start:115,end:118,sequence:'GCT'}]};
const transcript={id:'fractional-input',strand:'+',geneticCode:1,cdsStart:100,cdsEnd:118,exons:[{start:100,end:112},{start:115,end:118}]};

test('reachable fractional segment length retains original Array.from ToLength splice-membership semantics',()=>{
 const input={...state,sequenceRevision:{id:'raw-fractional',segments:[{id:'raw',offset:0,referenceStart:100,length:11.5}]}};
 const expected=original(input,transcript);assert.equal(expected.status,'ready');assert.deepEqual(expected.spliceOverlap,[112]);
 assert.deepEqual(localConsequences(input,transcript),expected);
 assert.deepEqual(drain(localConsequencesWork(input,transcript,{workQuantum:2})),expected);
 assert.equal(input.sequenceRevision.segments[0].length,11.5,'No normalization or invented validation');
});

test('other finite malformed/sparse segment cases preserve original result or original failure',()=>{
 for(const segments of [[{id:'raw',offset:0,referenceStart:100,length:0}],[{id:'raw',offset:0,referenceStart:100,length:-1}],[{id:'raw',offset:0,referenceStart:100,length:'11.5'}],Array(1)]){
  const input={...state,sequenceRevision:{id:'raw',segments}};
  const capture=fn=>{try{return {result:fn()};}catch(error){return {name:error.name,message:error.message};}};
  const expected=capture(()=>original(input,transcript));
  assert.deepEqual(capture(()=>localConsequences(input,transcript)),expected);
  assert.deepEqual(capture(()=>drain(localConsequencesWork(input,transcript,{workQuantum:2}))),expected);
 }
});
