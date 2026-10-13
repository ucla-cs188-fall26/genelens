import test from 'node:test';
import assert from 'node:assert/strict';
import {classifierGenotypeQC,prepareClassifierInput,packClassifierInput,classifierQualityReview} from '../shared/ancestry-classifier-input.js';
const model={id:'declared',version:'1',artifactSha256:'a'.repeat(64),validationSha256:'b'.repeat(64),paritySha256:'c'.repeat(64),markerOrderSha256:'d'.repeat(64)};
const markers=Array.from({length:23770},(_,start)=>({chrom:'1',start,reference:'A',alternate:'G'}));
const metadata={model,markers};
const input=()=>({schema:'biolens-ancestry-classifier-input/1',model,sample:'explicit',assembly:'hg19',genotypes:markers.slice(0,21393).map(marker=>({...marker,dosage:0,sourceVersion:'source-v1'}))});
test('explicit 90% allele-aligned genotypes prepare missing code 3 without inventing zeros',()=>{
 const result=classifierGenotypeQC(input(),metadata);assert.equal(result.status,'prepared');assert.equal(result.qc.callRate,.9);assert.equal(result.dosages[0],0);assert.equal(result.dosages.at(-1),3);
});
test('build, model, allele and conflicting duplicate mismatches are UNKNOWN before inference',()=>{
 for(const mutate of [value=>value.assembly='hg38',value=>value.model={...model,version:'changed'},value=>value.genotypes[0].alternate='T',value=>value.genotypes.push({...value.genotypes[0],dosage:1}),value=>value.genotypes.pop(),value=>value.sample='']){
  const value=input();mutate(value);assert.equal(classifierGenotypeQC(value,metadata).status,'UNKNOWN');
 }
});
test('import preparation never infers a sample from reference DNA',()=>{
 const result=prepareClassifierInput([],metadata,'');assert.equal(result.status,'UNKNOWN');assert.equal(result.input,null);
});
test('literal-QC packing retains source digest and stays within standing-policy JSON bounds',async()=>{
 const raw=input(),compact=await packClassifierInput(raw,metadata),result=classifierGenotypeQC(compact,metadata);
 assert.equal(result.status,'prepared');assert.equal(result.qc.callRate,.9);assert.match(result.qc.policy,/does not independently verify raw REF\/ALT/);assert.match(compact.provenance.sourceRecordsSha256,/^[a-f0-9]{64}$/);assert.ok(Buffer.byteLength(JSON.stringify(compact))<65536);assert.equal(compact.dosages.at(-1),3);
 for(const mutate of [value=>value.markerOrderSha256='e'.repeat(64),value=>value.assembly='hg38',value=>value.dosages[0]=null,value=>value.dosages[0]=false,value=>value.dosages[0]=4,value=>value.provenance.sourceRecordsSha256='']){const bad=structuredClone(compact);mutate(bad);assert.equal(classifierGenotypeQC(bad,metadata).status,'UNKNOWN');}
 raw.genotypes[0].alternate='T';await assert.rejects(packClassifierInput(raw,metadata),/REF\/ALT/);
});
test('zero and 50,000 exclusions preserve bounded reproducible QC provenance',async()=>{
 const raw=input(),zero=await packClassifierInput(raw,metadata);assert.equal(zero.provenance.excludedRecordCount,0);assert.deepEqual(zero.provenance.exclusionSummary,[]);assert.ok(classifierQualityReview(zero.provenance));
 raw.provenance={sampleRecordCount:raw.genotypes.length+50000,excluded:Array.from({length:50000},(_,index)=>({id:`excluded-${index}`,reason:index%2?'Not diploid':'Not PASS'}))};
 const first=await packClassifierInput(raw,metadata),second=await packClassifierInput(raw,metadata);
 assert.equal(first.provenance.excludedRecordCount,50000);assert.equal(first.provenance.sampleRecordCount,71393);assert.equal(first.provenance.exclusionPreview.length,10);assert.equal(first.provenance.exclusionSummary.reduce((sum,item)=>sum+item.count,0),50000);assert.equal(first.provenance.exclusionsSha256,second.provenance.exclusionsSha256);assert.ok(Buffer.byteLength(JSON.stringify(first))<65536);assert.ok(classifierQualityReview(first.provenance));
 const bad=structuredClone(first.provenance);bad.excludedRecordCount--;assert.equal(classifierQualityReview(bad),null);
 const tampered=structuredClone(first);tampered.provenance.exclusionSummary[0].count++;assert.equal(classifierGenotypeQC(tampered,metadata).status,'UNKNOWN');
});
