import test from 'node:test';
import assert from 'node:assert/strict';
import {runAncestryClassifier,ancestryClassifierMetadata} from '../server/ancestry-classifier.js';
import {executeSolver,localSolverOutcome} from '../server/local-solver-execution.js';
import {mkdtemp,cp,appendFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {packClassifierInput,classifierQualityReview} from '../shared/ancestry-classifier-input.js';
const model={id:'declared',version:'1',artifactSha256:'a'.repeat(64),validationSha256:'b'.repeat(64),paritySha256:'c'.repeat(64),markerOrderSha256:'d'.repeat(64)};
const markers=Array.from({length:23770},(_,start)=>({chrom:'1',start,reference:'A',alternate:'G'}));
const metadata={model,markers,labels:['AFR','AMR','EAS','EUR','SAS','UNKNOWN'],meaning:'Categorical classifier, not admixture percentages.'};
const data=()=>({schema:'biolens-ancestry-classifier-input/1',model,sample:'explicit',assembly:'hg19',genotypes:markers.slice(0,21393).map(marker=>({...marker,dosage:1,sourceVersion:'observed-v1'}))});
test('server result retains bounded quality review from the captured compact input',async()=>{
 const raw=data();raw.provenance={excluded:[{id:'excluded-1',reason:'Not a complete diploid biallelic genotype.'}],sampleRecordCount:raw.genotypes.length+1};
 const compact=await packClassifierInput(raw,{model,markers});
 const expected=classifierQualityReview(compact.provenance);
 const result=await runAncestryClassifier(compact,{loadMetadata:async()=>({model,markers,labels:['EUR','UNKNOWN'],meaning:'Reference-group classifier, not percentages.'}),execute:async()=>({classification:'EUR',classifierConfidence:.8})});
 assert.deepEqual(result.qualityReview,expected);
 assert.equal(result.qualityReview.excludedRecordCount,1);
 assert.equal(result.qualityReview.exclusionPreview[0].id,'excluded-1');
 assert.equal(result.qualityReview.sampleRecordCount,21394);
 assert.match(result.qualityReview.exclusionsSha256,/^[a-f0-9]{64}$/);
});
test('actual bundled artifact or evidence corruption blocks metadata before inference',async()=>{
 const directory=await mkdtemp(path.join(tmpdir(),'biolens-classifier-integrity-'));
 const bundle=fileURLToPath(new URL('../problems/v4/ancestry-reference/runtime-bundle/',import.meta.url));
 try {
  for(const name of ['classifier.npz','validation.json','numeric-parity.json']){
   await cp(bundle,directory,{recursive:true});
   await appendFile(path.join(directory,name),'corruption');
   await assert.rejects(()=>ancestryClassifierMetadata({directory}),/digest mismatch/);
  }
 }finally{await rm(directory,{recursive:true,force:true});}
});
test('bundled metadata verifies actual model/evidence and worker returns QC UNKNOWN without Python',async()=>{
 const metadata=await ancestryClassifierMetadata();
 assert.equal(metadata.status,'ready');assert.equal(metadata.markers.length,23770);
 assert.equal(metadata.model.id,'peddy-derived-grch37-seed42-v1');
 const output=await executeSolver('ancestry-classifier',{schema:'biolens-ancestry-classifier-input/1',model:metadata.model,sample:'incompatible-build',assembly:'hg38',genotypes:[]});
 assert.equal(output.classification,'UNKNOWN');assert.match(output.reason,/GRCh37/);
 assert.equal(output.executionState,'completed');assert.equal(localSolverOutcome(output),'completed');
});
test('actual server adapter rejects immutable-model and genotype QC before invoking local ML',async()=>{
 let calls=0;
 const options={loadMetadata:async()=>metadata,execute:async()=>{calls++;return {classification:'AFR',classifierConfidence:.8};}};
 for(const mutate of [input=>input.assembly='hg38',input=>input.model={...model,version:'foreign'},input=>input.genotypes[0].alternate='T',input=>input.genotypes.push({...input.genotypes[0],dosage:2}),input=>input.genotypes.pop()]){
  const input=data();mutate(input);const result=await runAncestryClassifier(input,options);assert.equal(result.classification,'UNKNOWN');assert.equal(calls,0);
 }
 const result=await runAncestryClassifier(data(),{...options,execute:async payload=>{calls++;assert.equal(payload.dosages.length,23770);assert.equal(payload.dosages.at(-1),3);assert.deepEqual(payload.model,model);return {classification:'AFR',classifierConfidence:.8};}});
 assert.equal(calls,1);assert.equal(result.classification,'AFR');assert.equal(result.classifierConfidence,.8);assert.equal(result.qc.callRate,.9);assert.equal(result.sample,'explicit');assert.match(result.interpretation,/not admixture/);
});
