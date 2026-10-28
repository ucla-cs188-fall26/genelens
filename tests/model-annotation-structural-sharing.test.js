import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';

test('creating an annotation retains every unrelated scientific source identity and leaves the native parent unchanged',()=>{
 const base=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'local',start:100,sequence:'ACGT'.repeat(20),source:'SIMULATED',tracks:[{id:'original',kind:'genes',features:[{id:'one',start:102,end:110,details:{sourceHash:'COMPLETE_ORIGINAL_HASH',nested:{unusual:'scientific value'}}}]}]}}),state={...base,scientificEvidence:{deep:{fullOriginal:[1,2,3]}}},before=structuredClone(state);
 Object.freeze(state.annotations);Object.freeze(state.tracks);Object.freeze(state);
 const next=applyAction(state,{id:'annotation1',userId:'u',type:'annotation',payload:{start:2,end:8,label:'Original highlight',color:'#66dfb1'}});
 assert.equal(next.tracks,state.tracks);assert.equal(next.sequenceRevision,state.sequenceRevision);assert.equal(next.scientificEvidence,state.scientificEvidence);assert.notEqual(next.annotations,state.annotations);assert.equal(next.annotations.length,1);assert.equal(next.annotations[0].anchor.start,2);assert.equal(next.annotations[0].anchor.end,8);assert.deepEqual(state,before);
});
