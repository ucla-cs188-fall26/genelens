import test from 'node:test';
import assert from 'node:assert/strict';
import {localReferenceRequestIdentities,ordinaryTranscriptRequestIdentity} from '../shared/transcript-reference.js';

const state={genome:'hg38',chrom:'chr1',start:20,sequence:'ACGT',reference:'ACGT',sourceVersion:'v1'};
const identity=(models,extra={})=>localReferenceRequestIdentities({state,owner:'workspace',domain:'project',models,...extra}).transcript;
test('physical identity ignores only complete-model ordering, preserving original scientific serialization',()=>{
 const a={id:'same-name',exons:[{start:0,end:30}],geneticCode:1},b={...a,exons:[{start:0,end:100}]};
 const original=identity([a,b]),reversed=identity([b,a]);
 assert.notEqual(original,reversed);
 assert.equal(ordinaryTranscriptRequestIdentity(original),ordinaryTranscriptRequestIdentity(reversed));
 for(const changed of [identity([a]),identity([a,b,b]),identity([a,{...b,geneticCode:2}]),identity([a,{...b,sourceVersion:'v2'}]),identity([a,b],{owner:'other'}),identity([a,b],{domain:'reference'}),identity([a,b],{fullExons:true}),identity([a,b],{state:{...state,sourceVersion:'v2'}})])assert.notEqual(ordinaryTranscriptRequestIdentity(original),ordinaryTranscriptRequestIdentity(changed));
});
test('physical identity parses only existing serialization and never calls model hooks again',()=>{
 let calls=0;
 const model={toJSON(){calls++;return {id:'model',arbitrary:{all:'fields',stopCodonSegments:[{start:98,end:101}]}};}};
 const serialized=identity([model]);assert.equal(calls,1);
 ordinaryTranscriptRequestIdentity(serialized);ordinaryTranscriptRequestIdentity(serialized);
 assert.equal(calls,1);
});
