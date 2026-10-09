import test from 'node:test';import assert from 'node:assert/strict';
import {createAnalysisRun,finishAnalysisRun,analysisCurrency} from '../shared/analysis-run.js';
import {prepareSequenceProposal} from '../shared/sequence-proposal.js';
import {codonContextBinding,mergeLinkedFields,proposalApplicability} from '../shared/analysis-binding.js';
import {resultLayers} from '../shared/result-layers.js';
const state={genome:'custom',chrom:'construct',start:0,sequence:'ATGGCTTAA',sequenceRevision:{id:'r1'},sourceVersion:'release1'};
const create=()=>createAnalysisRun({module:'codon',state,input:{sequence:state.sequence,protein:'MA*'}}).then(run=>finishAnalysisRun(run));
test('source release changes stale sequence runs and block proposals without invalidating unrelated metadata',async()=>{
  const run=await create(),candidate={sequence:'ATGGCCTAA',status:'Optimal'};
  assert.equal(analysisCurrency(run,{...state,sourceVersion:'release2'}),'stale');assert.equal(proposalApplicability(run,{...state,sourceVersion:'release2'}).applicable,false);assert.equal(prepareSequenceProposal(run,candidate,{...state,sourceVersion:'release2'}).canApply,false);
  assert.equal(analysisCurrency(run,{...state,annotations:[{name:'note'}],layout:'classic'}),'current');assert.equal(prepareSequenceProposal(run,candidate,state).canApply,true);
  assert.equal(analysisCurrency({...run,source:{...run.source,release:'not supplied'}},{...state,sourceVersion:'release2'}),'current');
});
test('contradictory terminal or pending solver status never authorizes proposal application',async()=>{
  const run=await create();for(const status of ['cancelled','CANCELLED','running','unknown','Infeasible','Failed','provider-unrecognized']){const proposal=prepareSequenceProposal(run,{sequence:'ATGGCCTAA',status},state);assert.equal(proposal.canApply,false,status);assert.equal(proposal.canOpenSeparately,true);}
  for(const status of [undefined,'Optimal','Feasible','completed'])assert.equal(prepareSequenceProposal(run,{sequence:'ATGGCCTAA',status},state).canApply,true);
});
test('run ownership captures at invocation rather than after asynchronous hashing',async()=>{
  const ownership={sequence:'linked'},pending=createAnalysisRun({module:'codon',state,input:{sequence:state.sequence},ownership});ownership.sequence='user-supplied';assert.equal((await pending).fieldOwnership.sequence,'linked');
});
test('scientific result overlays reject contradictory output states with the same terminal rule as proposals',async()=>{
  const manifest=finishAnalysisRun(await createAnalysisRun({module:'motif',state,input:{sequence:state.sequence,pattern:'ATG'}}));
  const result={hits:[{start:0,end:3,strand:'+',sequence:'ATG'}]};
  for(const status of ['cancelled','CANCELLED','running','unknown','Infeasible','Failed','provider-unrecognized'])assert.deepEqual(resultLayers({manifest,result:{...result,status}},state),[],status);
  for(const status of [undefined,'Optimal','Feasible','completed','COMPLETE','ready','success','succeeded'])assert.equal(resultLayers({manifest,result:{...result,status}},state).length,1,status);
  assert.deepEqual(resultLayers({manifest,result:{...result,feasible:false,status:'completed'}},state),[]);
  assert.deepEqual(resultLayers({manifest,result}, {...state,sourceVersion:'changed'}),[]);
});
test('codon linkage preserves declared nonstandard code and manual interpretation overrides without inventing missing code',async()=>{
  const transcript={status:'ready',cds:state.sequence,protein:'MA*',transcript:{geneticCode:2}};
  const linked=codonContextBinding(transcript,{});assert.equal(linked.derived.geneticCode,2);assert.match(linked.status,/Standard code/);
  const merged=mergeLinkedFields({geneticCode:11},linked.derived,{geneticCode:'user-supplied'});assert.equal(merged.values.geneticCode,11);
  const own=codonContextBinding(transcript,{geneticCode:'user-supplied'});assert.equal(Object.hasOwn(own.derived,'geneticCode'),false);
  const alias=codonContextBinding(transcript,{translationTable:'user-supplied'});assert.equal(alias.derived.geneticCode,undefined);
  const unknown=codonContextBinding({...transcript,transcript:{}},{});assert.equal(unknown.derived.geneticCode,null);const run=finishAnalysisRun(await createAnalysisRun({module:'codon',state,input:unknown.derived}));assert.equal(prepareSequenceProposal(run,{sequence:'ATGGCCTAA'},state).canApply,false);
  const nonstandard=finishAnalysisRun(await createAnalysisRun({module:'codon',state,input:linked.derived}));assert.equal(prepareSequenceProposal(nonstandard,{sequence:'ATGGCCTAA'},state).validation.status,'unsupported');
});
