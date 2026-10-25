import test from 'node:test';
import assert from 'node:assert/strict';
import {recordTranscriptDependencyInputs as record,recordOrdinaryTranscriptInputs,transcriptDiagnosticEnabled} from '../shared/transcript-dependency-diagnostic.js';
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

test('ordinary diagnostic flag off does not collect, inspect inputs or invoke flag getters',()=>{
 const host={},input={get models(){throw Error('read');}};
 recordOrdinaryTranscriptInputs(host,input);
 assert.equal(Object.hasOwn(host,'__BIOLENS_ORDINARY_TRANSCRIPT_INPUTS__'),false);
 Object.defineProperty(host,'__BIOLENS_TRANSCRIPT_DEPENDENCY_DIAGNOSTIC__',{get(){throw Error('flag getter');}});
 assert.equal(transcriptDiagnosticEnabled(host),false);
 recordOrdinaryTranscriptInputs(host,input);
 assert.equal(Object.hasOwn(host,'__BIOLENS_ORDINARY_TRANSCRIPT_INPUTS__'),false);
});
test('ordinary setup/cleanup snapshots contain opaque IDs, never evaluate predicates or retain primitive bio keys',()=>{
 const host={__BIOLENS_TRANSCRIPT_DEPENDENCY_DIAGNOSTIC__:true},controller={},models=[{sequence:'BIOLOGICAL-PAYLOAD'}];let calls=0;
 const predicate=()=>{calls++;return true;};
 for(const phase of ['dependencies','setup','cleanup'])recordOrdinaryTranscriptInputs(host,{phase,controller,models,sourceCurrent:predicate,ordinaryIdentity:'RAW-SEQUENCE-KEY',physicalSource:{secret:'BIOLOGICAL-PAYLOAD'},paired:true,get readScope(){throw Error('getter');}});
 const first=host.__BIOLENS_ORDINARY_TRANSCRIPT_INPUTS__.snapshot();
 assert.equal(calls,0);
 assert.deepEqual(first.rows.map(row=>row.phase),['dependencies','setup','cleanup']);
 assert.equal(first.rows[0].inputs.controller,first.rows[2].inputs.controller);
 assert.ok(first.rows.every(row=>Object.values(row.inputs).every(value=>typeof value==='number')));
 assert.doesNotMatch(JSON.stringify(first),/RAW-SEQUENCE|BIOLOGICAL-PAYLOAD/);
 first.rows[0].inputs.controller=999;first.rows.length=0;
 assert.equal(host.__BIOLENS_ORDINARY_TRANSCRIPT_INPUTS__.snapshot().rows.length,3);
 for(let index=0;index<200;index++)recordOrdinaryTranscriptInputs(host,{controller:{}});
 const final=host.__BIOLENS_ORDINARY_TRANSCRIPT_INPUTS__.snapshot();
 assert.equal(final.rows.length,128);assert.equal(final.overflow,true);assert.equal(calls,0);
});
