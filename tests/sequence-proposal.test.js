import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {prepareSequenceProposal,replacementDifference} from '../shared/sequence-proposal.js';

const state={genome:'custom',chrom:'construct',start:0,sequence:'ATGGCTTAA',sequenceRevision:{id:'r1'}};
async function run(input={sequence:state.sequence,protein:'MA*'}){return finishAnalysisRun(await createAnalysisRun({module:'codon',input,state,workspaceId:'A'}));}
test('synonymous proposal carries exact difference and translation validation; applying remains explicit',async()=>{
  const proposal=prepareSequenceProposal(await run(),{sequence:'ATGGCCTAG',feasible:true},state);
  assert.equal(proposal.canApply,true);assert.equal(proposal.validation.status,'passed');
  assert.equal(proposal.original,'ATGGCTTAA');assert.equal(state.sequence,'ATGGCTTAA');
  assert.equal(state.sequence.slice(0,proposal.difference.start)+proposal.difference.inserted+state.sequence.slice(proposal.difference.end),proposal.candidate);
});
test('changed DNA or mapping cannot be overwritten; candidate remains available as separate construct',async()=>{
  const manifest=await run();
  for(const changed of [{...state,sequence:'ATGGCATAA'},{...state,sequenceRevision:{id:'r2'}}]){
    const proposal=prepareSequenceProposal(manifest,{sequence:'ATGGCCTAG'},changed);
    assert.equal(proposal.canApply,false);assert.equal(proposal.canOpenSeparately,true);
  }
});
test('protein changes, incomplete interpretation, infeasible result and spliced inputs block direct application',async()=>{
  assert.equal(prepareSequenceProposal(await run(),{sequence:'ATGTTTTAA'},state).validation.status,'failed');
  assert.equal(prepareSequenceProposal(await run(),{sequence:'ATGGCNTAA'},state).canApply,false);
  assert.equal(prepareSequenceProposal(await run(),{sequence:'ATGGCCTAG',feasible:false},state).canApply,false);
  const spliced=prepareSequenceProposal(await run({sequence:'GCT',protein:'A'}),{sequence:'GCC'},state);
  assert.equal(spliced.validation.status,'passed');assert.equal(spliced.canApply,false);assert.equal(spliced.canOpenSeparately,true);
});
test('difference envelope handles insertion, deletion and unchanged candidates without offset guessing',()=>{
  assert.deepEqual(replacementDifference('ACGT','ACTGT'),{start:2,end:2,removed:'',inserted:'T',unchangedPrefix:2,unchangedSuffix:2});
  assert.equal(replacementDifference('ACGT','AC').removed,'GT');
  assert.equal(replacementDifference('ACGT','ACGT').inserted,'');
  assert.equal(replacementDifference(null,'ACGT'),null);
});

test('assembly validates original oriented reads without pretending they are a replaceable genomic baseline',async()=>{
  const manifest=finishAnalysisRun(await createAnalysisRun({module:'assembly',input:{reads:['ACGT','GTAA']},scope:'scenario'}));
  const proposal=prepareSequenceProposal(manifest,{sequence:'ACGTAA',feasible:true},state);
  assert.equal(proposal.validation.status,'passed');assert.equal(proposal.canApply,false);assert.equal(proposal.canOpenSeparately,true);
  assert.equal(proposal.original,null);assert.equal(proposal.difference,null);assert.deepEqual(proposal.sourceSequences,['ACGT','GTAA']);
  assert.equal(prepareSequenceProposal(manifest,{sequence:'ACGTCC'},state).validation.status,'failed');
  assert.equal(prepareSequenceProposal({...manifest,module:'haplotype'},{sequence:'ACGTAA'},state),null);
});
