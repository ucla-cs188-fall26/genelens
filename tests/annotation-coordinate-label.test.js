import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {annotationCoordinates} from '../src/annotation-coordinates.js';
test('actual saved pins name before-first, between-base and after-last boundaries without changing native anchors',()=>{
 let state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'SIMULATED-coordinates',start:1000,sequence:'AACCGG',source:'SIMULATED',tracks:[]}});
 for(const start of [0,3,6])state=applyAction(state,{id:'pin-'+start,userId:'actor',type:'annotation',payload:{kind:'pin',start,end:start,label:'test'}});
 const original=structuredClone(state);
 assert.match(annotationCoordinates(state.annotations[0],{sequenceLength:6}),/Project boundary.*before the first base.*1/);
 assert.match(annotationCoordinates(state.annotations[1],{sequenceLength:6}),/Project boundary.*between bases 3 and 4/);
 assert.match(annotationCoordinates(state.annotations[2],{sequenceLength:6}),/Project boundary.*after the last base.*6/);
 assert.deepEqual(state,original);assert.deepEqual(state.annotations.map(item=>item.anchor.start),[0,3,6]);
});
test('boundary formatter names empty and unavailable positions without treating boundaries as base intervals',()=>{
 const pin=start=>({start,end:start,kind:'pin',anchor:{kind:'boundary',domain:'project'}});
 assert.match(annotationCoordinates(pin(0),{sequenceLength:0}),/empty sequence/);
 assert.match(annotationCoordinates(pin(7),{sequenceLength:6}),/unavailable/i);
 assert.match(annotationCoordinates(pin(2)),/between bases 2 and 3/);
 assert.equal(annotationCoordinates({start:2,end:5,anchor:{kind:'interval',domain:'project'}}),'Project 3–5');
 assert.equal(annotationCoordinates({start:100,end:105,anchor:{kind:'interval',domain:'reference',assembly:'hg38',contig:'chr11'}}),'hg38 chr11:101–105 · Reference');
});
