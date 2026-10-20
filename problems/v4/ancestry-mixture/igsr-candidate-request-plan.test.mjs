// Generated fixtures only. No retained metadata/genotype reads or transport.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {IGSR_EXACT_CANDIDATES,IGSR_CANDIDATE_METADATA_PIN,IGSR_CANDIDATE_REQUEST_LIMITS,validateIGSRCandidateRows,planIGSRCandidateRequests} from './igsr-candidate-request-plan.mjs';
const generated=()=>IGSR_EXACT_CANDIDATES.map(row=>({...row,highQuality:false,related:true,relatedSamples:['generated-only']}));

test('literal inventory retains all62 rows,51 canonical IDs and11 technical IDs in stable order',()=>{
  assert.equal(IGSR_EXACT_CANDIDATES.length,62);assert.equal(new Set(IGSR_EXACT_CANDIDATES.map(row=>row.sourceSampleId)).size,62);
  assert.equal(IGSR_EXACT_CANDIDATES.filter(row=>/^HGDP[0-9]{5}$/.test(row.sourceSampleId)).length,51);
  assert.equal(IGSR_EXACT_CANDIDATES.filter(row=>!/^HGDP[0-9]{5}$/.test(row.sourceSampleId)).length,11);
  assert.deepEqual(IGSR_EXACT_CANDIDATES.map(row=>row.sourceSampleId),IGSR_EXACT_CANDIDATES.map(row=>row.sourceSampleId).sort());
  assert.deepEqual(Object.fromEntries(['Colombian','Surui','Maya','Karitiana','Pima'].map(population=>[population,IGSR_EXACT_CANDIDATES.filter(row=>row.population===population).length])),{Colombian:7,Surui:8,Maya:21,Karitiana:12,Pima:14});
  assert.ok(Object.isFrozen(IGSR_EXACT_CANDIDATES[0]));
});
test('actual membership helper accepts permutation, ignores outcome/QC flags and rejects substitutions or labels',()=>{
  assert.equal(validateIGSRCandidateRows(generated().reverse()),IGSR_EXACT_CANDIDATES);
  for(const mutate of [rows=>rows.pop(),rows=>rows.push({...rows[0]}),rows=>{rows[0]={...rows[1]};},rows=>{rows[0].population='Mayan';},rows=>{rows[0].project='SGDP';},rows=>{rows[0].geneticRegion='EUR';},rows=>{rows.find(row=>row.sourceSampleId==='LP6005441-DNA_G07').sourceSampleId='HGDP00855';},rows=>{rows.find(row=>row.sourceSampleId==='LP6005441-DNA_G06').sourceSampleId='HGDP01012';}]){
    const rows=generated();mutate(rows);assert.throws(()=>validateIGSRCandidateRows(rows),/candidate-/);
  }
});
test('plan rejects wrong bytes or SHA before interpreting source-shaped generated rows',()=>{
  for(const value of [undefined,null,'metadata',[],new Uint8Array(68626)])assert.throws(()=>planIGSRCandidateRequests(value),/metadata-bytes/);
  assert.throws(()=>planIGSRCandidateRequests(new Uint8Array(68627)),/metadata-sha256/);
  const fixture=new TextEncoder().encode(JSON.stringify({schema:IGSR_CANDIDATE_METADATA_PIN.schema,candidateRows:generated()}).padEnd(68627,' '));
  assert.equal(fixture.byteLength,68627);assert.throws(()=>planIGSRCandidateRequests(fixture),/metadata-sha256/);
  // No fake digest injection and no positive retained-pin assertion from a
  // generated preimage. Root must separately review any actual plan creation.
});
test('fixed transport proposal is serial bounded and grants no runtime or scientific authority',async()=>{
  assert.deepEqual(IGSR_CANDIDATE_REQUEST_LIMITS,{maxRequests:62,concurrency:1,maxResponseBytes:65536,maxAggregateResponseBytes:4063232,perRequestSoftDeadlineMs:20000,batchSoftDeadlineMs:300000,maxRetries:0,redirect:'error',followAliases:false,hardKernelDeadline:false,cancellationCompletionCertified:false});
  assert.equal(62*65536,IGSR_CANDIDATE_REQUEST_LIMITS.maxAggregateResponseBytes);
  const source=await readFile(new URL('./igsr-candidate-request-plan.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(source,/\bfetch\s*\(|\bhttps?\.request\s*\(|\bprocess\.env\b|from\s*['"]node:(?:fs|http|https|child_process)/);
  assert.match(source,/encodeURIComponent\(row\.sourceSampleId\)/);assert.match(source,/PROPOSAL_NO_EXECUTION_AUTHORITY/);
  assert.match(source,/scientificAcceptance:false,eligibilityAssessed:false,rightsAssessed:false,independenceAssessed:false,actualEntryGO:false/);
});
