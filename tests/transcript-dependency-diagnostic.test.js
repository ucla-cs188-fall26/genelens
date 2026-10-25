import test from 'node:test';
import assert from 'node:assert/strict';
import {recordTranscriptDependencyInputs as record} from '../shared/transcript-dependency-diagnostic.js';
const snapshot=host=>host.__BIOLENS_TRANSCRIPT_DEPENDENCY_INPUTS__.snapshot();

test('absent flag collects nothing and does not read input or flag getters',()=>{
 const inputs={get model(){throw Error('Getter invoked');}},host={};record(host,inputs);assert.equal(Object.hasOwn(host,'__BIOLENS_TRANSCRIPT_DEPENDENCY_INPUTS__'),false);
 Object.defineProperty(host,'__BIOLENS_TRANSCRIPT_DEPENDENCY_DIAGNOSTIC__',{get(){throw Error('Flag getter invoked');}});record(host,inputs);assert.equal(Object.hasOwn(host,'__BIOLENS_TRANSCRIPT_DEPENDENCY_INPUTS__'),false);
});

test('enabled committed evidence contains stable opaque IDs, snapshot copies and no functions or private payload',()=>{
 const host={__BIOLENS_TRANSCRIPT_DEPENDENCY_DIAGNOSTIC__:true,__BIOLENS_TRANSCRIPT_DEPENDENCY_OPERATION__:'before-overlay'},object={secret:'not exported'},fn=()=>{throw Error('Predicate invoked');};
 record(host,{owner:object,referenceOwner:object,remoteCurrent:fn,sourceKey:'canonical-a',get model(){throw Error('Input getter invoked');}});
 record(host,{owner:object,referenceOwner:object,remoteCurrent:fn,sourceKey:'canonical-a'});
 const first=snapshot(host);assert.equal(first.rows.length,2);assert.equal(first.overflow,false);assert.equal(first.rows[0].operation,'before-overlay');
 assert.equal(first.rows[0].inputs.owner,first.rows[1].inputs.owner);assert.equal(first.rows[0].inputs.owner,first.rows[0].inputs.referenceOwner);assert.equal(first.rows[0].inputs.remoteCurrent,first.rows[1].inputs.remoteCurrent);assert.notEqual(first.rows[0].inputs.owner,first.rows[0].inputs.remoteCurrent);
 assert.equal(JSON.stringify(first).includes('canonical-a'),false);assert.equal(JSON.stringify(first).includes('secret'),false);assert.ok(Object.values(first.rows[0].inputs).every(value=>typeof value==='number'));
 first.rows[0].inputs.owner=999;first.rows.length=0;const again=snapshot(host);assert.equal(again.rows.length,2);assert.notEqual(again.rows[0].inputs.owner,999);
});

test('rows and primitive identity table are bounded and report overflow',()=>{
 const host={__BIOLENS_TRANSCRIPT_DEPENDENCY_DIAGNOSTIC__:true};for(let index=0;index<200;index++)record(host,{sourceKey:'key-'+index});const result=snapshot(host);assert.equal(result.rows.length,128);assert.equal(result.overflow,true);assert.ok(result.rows.some(row=>row.inputs.sourceKey==='primitive-overflow'));
});
