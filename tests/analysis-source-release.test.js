import test from 'node:test';
import assert from 'node:assert/strict';
import {createAnalysisRun,sourceReleaseMatches,analysisCurrency,restoreComputationManifest} from '../shared/analysis-run.js';
import {proposalApplicability} from '../shared/analysis-binding.js';
const state={genome:'custom',chrom:'construct',start:0,sequence:'ATGGCTTAA',sequenceRevision:{id:'r1'}};
test('sequence manifests capture canonical manifest-only source release and become stale when it changes',async()=>{
 for(const field of ['release','version','sourceVersion']){
  const current={...state,sourceManifest:{[field]:'v1'}},run=await createAnalysisRun({module:'codon',input:{protein:'MA'},state:current});
  assert.equal(run.source.release,'v1');assert.equal(analysisCurrency(run,current),'current');const changed={...state,sourceManifest:{[field]:'v2'}};
  assert.equal(analysisCurrency(run,changed),'stale');assert.equal(proposalApplicability(run,changed).applicable,false);
 }
});
test('equivalent direct and manifest release aliases retain current source identity with direct precedence',async()=>{
 const run=await createAnalysisRun({module:'codon',input:{protein:'MA'},state:{...state,sourceVersion:'v1'}});
 for(const field of ['release','version','sourceVersion'])assert.equal(analysisCurrency(run,{...state,sourceManifest:{[field]:'v1'}}),'current');
 assert.equal(sourceReleaseMatches(run.source,{sourceVersion:'v2',sourceManifest:{release:'v1'}}),false);
 assert.equal(sourceReleaseMatches(run.source,{sourceVersion:null,sourceManifest:{version:'v1',release:'v2'}}),true);
});
test('legacy absent and explicit unknown releases retain compatibility without coercing declared values',async()=>{
 for(const source of [undefined,{}, {release:null},{release:'not supplied'}])assert.equal(sourceReleaseMatches(source,{sourceManifest:{release:'new'}}),true);
 const unknown=await createAnalysisRun({module:'codon',input:{},state});assert.equal(unknown.source.release,'not supplied');
 for(const release of [0,false,'']){
  const run=await createAnalysisRun({module:'codon',input:{},state:{...state,sourceManifest:{release}}});assert.equal(run.source.release,release);assert.equal(sourceReleaseMatches(run.source,{sourceVersion:release}),true);assert.equal(sourceReleaseMatches(run.source,{sourceVersion:String(release)+'different'}),false);
 }
 assert.equal(sourceReleaseMatches({release:1},{sourceManifest:{release:'1'}}),false);assert.equal(sourceReleaseMatches({release:'1'},{sourceVersion:1}),false);
});
test('recovered durable sequence runs capture canonical release without rebinding to a later alias/version',async()=>{
 const context={...state,sourceManifest:{release:'v1'}},run=await restoreComputationManifest({id:'durable',workspaceId:'w',action:'optimization',input:{kind:'motif',input:{sequence:state.sequence,pattern:'ATG'}},context,status:'completed',output:{hits:[]},createdAt:0});
 assert.equal(run.source.release,'v1');assert.equal(analysisCurrency(run,{...state,sourceVersion:'v1'}),'current');assert.equal(analysisCurrency(run,{...state,sourceManifest:{release:'v2'}}),'stale');
 const detached=await restoreComputationManifest({id:'standalone',workspaceId:'w',action:'optimization',input:{kind:'codon',input:{protein:'MA'}},context,status:'completed',output:{sequence:'ATGGCT'},createdAt:0});assert.equal(detached.scope,'scenario');assert.equal(detached.source,null,'protein-only objectives must not inherit a source release from unrelated workspace DNA');
});
