import test from 'node:test';
import assert from 'node:assert/strict';
import {proteinTaskSourceSummary as summary} from '../shared/protein-task-source.js';

test('accession summary requires declared verification and linkage, not merely a matching identifier',()=>{
 assert.match(summary({task:'existing'}),/No accession specified/);
 assert.match(summary({task:'existing',accession:'P12345',accessionLinked:false,verifiedAccession:true,accessionProvenance:{source:'verified metadata'}}),/User-entered/);
 assert.match(summary({task:'existing',accession:'P12345',accessionLinked:true}),/source unavailable/);
 assert.match(summary({task:'existing',accession:'P12345',accessionLinked:true,verifiedAccession:true,accessionProvenance:{source:'SIMULATED metadata',version:0}}),/SIMULATED metadata; version: 0/);
});
test('similarity never invents a source from a prepared query or current record',()=>{
 assert.match(summary({task:'similarity',hasSequence:false}),/No sequence specified; origin not recorded/);
 assert.match(summary({task:'similarity',hasSequence:true,accession:'P12345',verifiedAccession:true}),/Origin not recorded/);
});
test('prediction distinguishes explicit working linkage, complete translation, manual preparation and unknown interpretation',()=>{
 const value={task:'predict',mainType:'dna',sequenceLinked:'dna',workingIdentity:{genome:'custom',chrom:'SIMULATED',source:'SIMULATED',sourceVersion:'r1'}};
 assert.match(summary(value),/Linked working DNA.*custom \/ SIMULATED; source: SIMULATED; version: r1/);
 assert.match(summary({...value,mainType:'protein',sequenceLinked:true,translationStatus:'ready',translationIdentity:{genome:'custom',chrom:'SIMULATED',sourceVersion:0}}),/Linked annotated translation.*source: unavailable; version: 0/);
 assert.match(summary({...value,mainType:'protein',sequenceLinked:true,translationStatus:'unresolved'}),/definitive annotated translation is not established/);
 assert.match(summary({...value,sequenceLinked:false}),/User-supplied dna.*source not recorded/);
 assert.match(summary({...value,sequenceLinked:null}),/Source linkage unavailable/);
});
test('history is local preparation and cannot borrow present-day source/provider metadata',()=>{
 for(const task of ['existing','similarity','predict']){
  const result=summary({task,historical:true,mainType:'protein',accession:'P12345',verifiedAccession:true,sequenceLinked:true,workingIdentity:{source:'DO NOT BORROW LIVE SOURCE'}});
  assert.match(result,/Replay-local.*not recorded job input/);assert.doesNotMatch(result,/DO NOT BORROW|P12345/);
 }
});
test('malformed metadata is unavailable rather than stringified scientific provenance, with immutable input',()=>{
 const input={task:'predict',mainType:'dna',sequenceLinked:true,workingIdentity:{genome:{foreign:'object'},chrom:null,source:[],sourceVersion:NaN}},before=structuredClone(input);
 assert.match(summary(input),/location unavailable; source: unavailable; version: unavailable/);assert.deepEqual(input,before);
 assert.equal(summary({task:'unknown'}),'Preparation source unavailable.');
});
