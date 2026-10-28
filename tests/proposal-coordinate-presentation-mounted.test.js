import test from 'node:test';
import assert from 'node:assert/strict';
import {proposalDifferenceLabel} from '../shared/proposal-coordinate-presentation.js';
import {replacementDifference,prepareSequenceProposal} from '../shared/sequence-proposal.js';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';

for(const [original,candidate,label]of [
 ['ACGT','ATGT','Original-input base 2'],['ACGT','ATTA','Original-input bases 2\u20134'],
 ['ACGT','TACGT','Original-input insertion before the first base (base 1)'],['ACGT','ACGTA','Original-input insertion after the last base (base 4)'],['ACGT','ACTGT','Original-input insertion between bases 2 and 3'],
 ['','AC','Original-input insertion into the empty sequence'],['ACGT','ACGT','No sequence change in the original input'],
])test(`proposal human target preserves local original-input domain: ${label}`,()=>{
 const proposal={original,candidate,difference:replacementDifference(original,candidate)},before=structuredClone(proposal);assert.equal(proposalDifferenceLabel(proposal),label);assert.deepEqual(proposal,before);
});
test('missing baseline and invalid native bounds do not manufacture human targets',()=>{
 assert.equal(proposalDifferenceLabel({original:null,difference:null}),null);assert.equal(proposalDifferenceLabel({original:'AC',difference:{start:3,end:4}}),null);
});
test('actual spliced codon proposal presents local base3, retains exact native envelope and does not gain current-source apply authority',async()=>{
 const state={genome:'custom',chrom:'SIMULATED proposal source',start:1000,sequence:'ATGGCTTAA',reference:'ATGGCTTAA',source:'SIMULATED',sequenceRevision:{id:'r1'}},result={sequence:'GCC',feasible:true},manifest=finishAnalysisRun(await createAnalysisRun({module:'codon',input:{sequence:'GCT',protein:'A'},state,workspaceId:'proposal-display'})),proposal=prepareSequenceProposal(manifest,result,state),before=structuredClone({state,result,manifest});
 assert.equal(proposal.canApply,false);assert.equal(proposal.validation.status,'passed');let applies=0,creates=0;
 await mountedChrome('SequenceProposal',{manifest,result,state,readOnly:false,onApply:()=>applies++,onCreate:()=>creates++,onError(){throw Error('Unexpected render error');}},async({all})=>{
  const paragraphs=all.filter(node=>node.type==='p').map(chromeText);assert.ok(paragraphs.some(value=>value.includes('Original-input base 3: remove 1, insert 1 bases.')));assert.ok(paragraphs.some(value=>value.includes('replacement envelope [2, 3) (0-based, end-exclusive).')));assert.equal(paragraphs.some(value=>value.includes('base 1,003')||value.includes('base 1003')),false);
  assert.equal(all.find(node=>node.type==='button'&&chromeText(node)==='Apply reviewed proposal').props.disabled,true);assert.equal(all.find(node=>node.type==='button'&&chromeText(node)==='Open proposal as separate construct').props.disabled,false);assert.equal(applies,0);assert.equal(creates,0);
 });assert.deepEqual({state,result,manifest},before);
});
