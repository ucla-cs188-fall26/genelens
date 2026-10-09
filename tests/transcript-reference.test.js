import test from 'node:test';
import assert from 'node:assert/strict';
import {transcriptReferenceIntervals} from '../shared/transcript-reference.js';
const state={genome:'hg38',chrom:'chr1',start:100,reference:'A'.repeat(20)};
const model={genome:'hg38',chrom:'chr1',exons:[{start:80,end:115},{start:118,end:150}],cdsStart:90,cdsEnd:140,stopCodonSegments:[{start:140,end:143}]};
test('reference completion unions isoforms and separate stop codons without fetching working bases',()=>{
  assert.deepEqual(transcriptReferenceIntervals([model,structuredClone(model)],state),{intervals:[{start:90,end:100},{start:120,end:143}],totalBases:33});
});
test('full transcript template includes UTRs, not merely CDS',()=>{
  assert.deepEqual(transcriptReferenceIntervals([model],state,{fullExons:true}),{intervals:[{start:80,end:100},{start:120,end:150}],totalBases:50});
});
test('fully untranslated exons do not create inverted coding fetch intervals',()=>{
  const withUtr={...model,exons:[{start:50,end:60},...model.exons]};
  assert.equal(transcriptReferenceIntervals([withUtr],state).error,undefined);
  assert.equal(transcriptReferenceIntervals([withUtr],state).totalBases,33);
});
test('reference completion preserves gaps and excludes incompatible sources',()=>{
  const disjoint={...model,cdsSegments:[{start:70,end:75},{start:80,end:85}],stopCodonSegments:[]};
  assert.deepEqual(transcriptReferenceIntervals([disjoint,{...model,chrom:'chr2'}],state).intervals,[{start:70,end:75},{start:80,end:85}]);
});
test('reference limits apply to deduplicated union and never truncate silently',()=>{
  assert.equal(transcriptReferenceIntervals([model,model],state,{maxBases:33}).error,undefined);
  const result=transcriptReferenceIntervals([model],state,{maxBases:32});
  assert.match(result.error,/exceeds/);assert.deepEqual(result.intervals,[]);
  assert.match(transcriptReferenceIntervals([{...model,cdsSegments:[{start:-1,end:2}]}],state).error,/invalid/);
});
