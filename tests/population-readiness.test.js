import test from 'node:test';
import assert from 'node:assert/strict';
import {populationCompatibilityReview,populationCompatibilityReadiness,editedPopulationReview,syntheticPopulationExample,isSyntheticPopulation} from '../shared/population-readiness.js';
import {restoreComputationManifest} from '../shared/analysis-run.js';
import {mergeLinkedDraft,editedInputOwnership} from '../shared/analysis-binding.js';
import {examples} from '../shared/examples.js';
import {compatibility} from '../server/population.js';
import {populationGuideContext,verifiedPopulationSource} from '../shared/population-source.js';
import {eligibleCoverGuide} from '../shared/guide-eligibility.js';
const guide={id:'g1',sequence:'ACGT'.repeat(5),pam:'AGG',position:100,chrom:'chr1',strand:'+',efficiency:.9};
const model=()=>({candidates:[{...guide}],individuals:[{id:'person',compatibility:{g1:true}}],minEfficiency:.5});
test('linked candidates do not reuse old example compatibility or silently invent cohort DNA',()=>{
 const input=structuredClone(examples['population-crispr']),linked=mergeLinkedDraft(JSON.stringify(input),{candidates:[guide]},{}).values;
 assert.deepEqual(linked.individuals,input.individuals);assert.equal(populationCompatibilityReadiness(linked,populationCompatibilityReview(input)).ready,false);assert.match(populationCompatibilityReadiness(linked).reason,/incomplete/);
});
test('review binds map assertions to sequence, PAM, locus, strand and chromosome rather than reusable g1 ID',()=>{
 const input=model(),review=populationCompatibilityReview(input);assert.equal(populationCompatibilityReadiness(input,review).ready,true);
 for(const [field,value] of [['sequence','T'.repeat(20)],['pam','TGG'],['position',101],['chrom','chr2'],['strand','-'],['id','g2']]){
  const next=structuredClone(input);next.candidates[0][field]=value;assert.equal(editedPopulationReview(input,next,review),review);assert.equal(populationCompatibilityReadiness(next,review).ready,false,field);
 }
 const next=structuredClone(input);next.candidates[0].efficiency=.8;assert.equal(populationCompatibilityReadiness(next,review).ready,true,'Heuristic score changes do not invent another biological guide');
});
test('per-individual sequence input remains valid preparation while strict scientific evaluation rejects variant PAM',()=>{
 const input=model();input.individuals=[{id:'person',chrom:'chr1',start:100,sequence:guide.sequence+'AGG'}];
 assert.equal(populationCompatibilityReadiness(input).ready,true);assert.equal(compatibility(guide,input.individuals[0],.5),true);
 input.individuals[0].sequence=guide.sequence+'AGA';assert.equal(populationCompatibilityReadiness(input).ready,true);assert.equal(compatibility(guide,input.individuals[0],.5),false,'Readiness is not a promise of biological coverage');
});
test('explicit synthetic preset pins complete dataset and preserves simulated provenance on ledger recovery',async()=>{
 const input=syntheticPopulationExample(examples['population-crispr']),review=editedPopulationReview(null,input,null,{imported:true}),ownership=editedInputOwnership('{}',JSON.stringify(input),{},true);
 assert.equal(isSyntheticPopulation(input),true);assert.equal(populationCompatibilityReadiness(input,review).ready,true);assert.equal(ownership.$dataset,'user-supplied');
 const linked=mergeLinkedDraft(JSON.stringify(input),{candidates:[guide]},ownership);assert.deepEqual(linked.values,input);
 const manifest=await restoreComputationManifest({id:'synthetic',workspaceId:'w',action:'optimization',input:{kind:'population-crispr',input},context:{genome:'hg38',chrom:'chr1',start:100,sequence:guide.sequence+'AGG'},status:'completed',output:{selected:[guide]},createdAt:0});
 assert.equal(manifest.scope,'scenario');assert.equal(manifest.valueKind,'simulated');assert.equal(manifest.source,null);
});
test('only explicit full imports/review authorize changed map associations; candidate and partial map edits do not',()=>{
 const input=model(),review=populationCompatibilityReview(input),next=model();next.candidates[0].sequence='T'.repeat(20);
 assert.equal(populationCompatibilityReadiness(next,editedPopulationReview(input,next,review)).ready,false);
 assert.equal(populationCompatibilityReadiness(next,editedPopulationReview(input,next,review,{imported:true})).ready,true);
 next.individuals[0].compatibility.g1=false;assert.equal(populationCompatibilityReadiness(next,editedPopulationReview(input,next,review)).ready,false);next.individuals[0].compatibility.unrelated=true;assert.equal(editedPopulationReview(input,next,review),review);assert.equal(populationCompatibilityReadiness(next,populationCompatibilityReview(next)).ready,true);
});
test('unrelated cohort metadata changes cannot bless maps against a new guide or assembly',()=>{
 const input=model(),context={assembly:'hg38',source:'UCSC',sourceVersion:'v1'},review=populationCompatibilityReview(input,context),next=model();next.candidates[0].sequence='T'.repeat(20);next.individuals[0].label='Renamed person';
 assert.equal(editedPopulationReview(input,next,review,{context}),review);assert.equal(populationCompatibilityReadiness(next,review,context).ready,false);
 assert.equal(populationCompatibilityReadiness(input,review,{...context,assembly:'hg19'}).ready,false);assert.equal(populationCompatibilityReadiness(input,review,{...context,sourceVersion:'v2'}).ready,false);
});

test('pinned map reviews bind declared guide context, preventing detached-to-linked assembly edits without review',()=>{
 const input=model(),state={genome:'hg38',chrom:'chr1',start:100,sequence:guide.sequence+'AGG',sourceVersion:'v1',sequenceRevision:{id:'revision-1'}};
 input.populationGuideContext={...populationGuideContext(state),assembly:'hg19'};
 const review=populationCompatibilityReview(input,null);assert.equal(populationCompatibilityReadiness(input,review,null).ready,true);assert.equal(verifiedPopulationSource(input,state),false);
 const linked=structuredClone(input);linked.populationGuideContext=populationGuideContext(state);assert.equal(verifiedPopulationSource(linked,state),true);
 assert.notEqual(populationCompatibilityReview(linked,null),review);assert.equal(editedPopulationReview(input,linked,review),review);assert.equal(populationCompatibilityReadiness(linked,review,null).ready,false);
 assert.equal(populationCompatibilityReadiness(linked,populationCompatibilityReview(linked,null),null).ready,true,'Explicit confirmation rebinds the supplied assertions, not an automatic source edit');
 for(const [field,value] of [['assembly','hg19'],['contig','chr2'],['start',101],['sequence',state.sequence+'A'],['sourceVersion','v2'],['sequenceRevision','revision-2']]){
  const changed=structuredClone(linked);changed.populationGuideContext[field]=value;assert.equal(populationCompatibilityReadiness(changed,populationCompatibilityReview(linked,null),null).ready,false,field);
 }
 const missing=structuredClone(linked);delete missing.populationGuideContext;assert.equal(populationCompatibilityReadiness(missing,populationCompatibilityReview(linked,null),null).ready,false);
});
test('readiness uses exact solver eligibility and does not demand maps for excluded guides',()=>{
 for(const rejected of [{gc:.9},{offTarget:.9},{unique:false},{localUnique:false},{localMatches:2},{pam:'AGA'},{efficiency:.1},{motifs:['avoid']},{genomeWideUnique:false}]){
  const input=model();input.avoidMotifs=['avoid'];if('genomeWideUnique' in rejected){input.requireGenomeWideUnique=true;input.candidates[0].genomeWideUnique=true;}input.candidates.push({...guide,id:'missing-map',...rejected});
  assert.equal(eligibleCoverGuide(input.candidates[1],input,'population-crispr'),false);assert.equal(populationCompatibilityReadiness(input,populationCompatibilityReview(input)).ready,true);
 }
 const input=model();input.candidates.push({...guide,id:'retained'});assert.equal(populationCompatibilityReadiness(input,populationCompatibilityReview(input)).ready,false);
 assert.throws(()=>eligibleCoverGuide({...guide,gc:'0.5'},input,'population-crispr'),/finite/);assert.throws(()=>eligibleCoverGuide(guide,{...input,gcMin:NaN},'population-crispr'),/finite/);
});
test('detached manual populations retain input provenance without adopting current workspace source, including recovery',async()=>{
 const input=model(),state={genome:'hg38',chrom:'chr1',start:100,sequence:guide.sequence+'AGG',sourceVersion:'v1'};
 assert.equal(verifiedPopulationSource(input,state),false);
 const base={id:'manual',workspaceId:'w',action:'optimization',input:{kind:'population-crispr',input},context:state,status:'completed',output:{selected:[guide]},createdAt:0};
 assert.equal((await restoreComputationManifest(base)).source,null);
 input.populationGuideContext=populationGuideContext(state);assert.equal(verifiedPopulationSource(input,state),true);const restored=await restoreComputationManifest(base);assert.equal(restored.scope,'sequence');assert.equal(restored.source.assembly,'hg38');
 assert.equal(verifiedPopulationSource(input,{...state,genome:'hg19'}),false);assert.equal(verifiedPopulationSource(input,{...state,sourceVersion:'v2'}),false);input.candidates[0].pam='TGG';assert.equal(verifiedPopulationSource(input,state),false);
 input.candidates[0].pam='AGG';const alias={...state,sourceVersion:undefined,sourceManifest:{release:'v1'}};assert.equal(verifiedPopulationSource(input,alias),true);assert.equal(verifiedPopulationSource(input,{...alias,sourceManifest:{release:'v2'}}),false);assert.equal(verifiedPopulationSource(input,{...state,sequenceRevision:{id:'edited'}}),false);
});
