import test from 'node:test';
import assert from 'node:assert/strict';
import * as analysis from '../shared/automatic-analysis.js';
import {runAutomaticAnalysis as original} from './helpers/automatic-analysis-original.js';
function input(sequence){return {owner:'actor:workspace',domain:'project',state:{genome:'custom',chrom:'construct',start:0,sequence,reference:sequence,sourceVersion:'fixture-v1'},range:null,settings:{motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false,suppressTranscriptLayer:true}};}
function drain(iterator){const receipts=[];for(let i=0;i<100000;i++){const step=iterator.next();if(step.done)return {result:step.value,receipts};receipts.push(step.value);}assert.fail('Explicit analysis fixture bound exceeded');}
function until(iterator,phase){for(let i=0;i<100000;i++){const step=iterator.next();assert.equal(step.done,false);if(step.value.phase===phase)return;}assert.fail('Controlled phase boundary absent');}
test('shared automatic analysis work returns exact synchronous output and scientific cache order across edits',()=>{
 assert.equal(typeof analysis.runAutomaticAnalysisWork,'function');const cache=new Map(),oracle=new Map();
 for(const sequence of ['GAATTCACGT'.repeat(20),'GAATTCTCGT'.repeat(20),'NGAATTCACGT'.repeat(20)]){const current=input(sequence),actual=drain(analysis.runAutomaticAnalysisWork(current,cache,{workQuantum:7}));assert.deepEqual(actual.result,original(current,oracle));assert.deepEqual([...cache.keys()],[...oracle.keys()]);assert.ok(actual.receipts.some(value=>value.phase==='score'));assert.ok(actual.receipts.some(value=>value.phase==='report'));}
});
test('cancelled automatic motif work cannot mutate committed layer history or incremental scanner state',()=>{
 assert.equal(typeof analysis.runAutomaticAnalysisWork,'function');const cache=new Map(),oracle=new Map(),base=input('GAATTCACGT'.repeat(20));analysis.runAutomaticAnalysis(base,cache);original(base,oracle);const before=[...cache],held=analysis.runAutomaticAnalysisWork(input('TTTTGAATTC'.repeat(40)),cache,{workQuantum:7});until(held,'report');assert.deepEqual(held.return(),{value:undefined,done:true});assert.deepEqual([...cache],before);
 const next=input('GAATTCTCGT'.repeat(20));assert.deepEqual(drain(analysis.runAutomaticAnalysisWork(next,cache,{workQuantum:7})).result,original(next,oracle));
});
test('current-source retirement propagates AbortError rather than a failed-layer scientific result',()=>{
 assert.equal(typeof analysis.runAutomaticAnalysisWork,'function');let current=true;const cache=new Map(),held=analysis.runAutomaticAnalysisWork(input('GAATTCACGT'.repeat(30)),cache,{workQuantum:7,isCurrent:()=>current});until(held,'score');current=false;assert.throws(()=>held.next(),{name:'AbortError'});assert.equal(cache.size,0);
});
test('ordinary invalid scientific settings retain layer failure/status rather than becoming cancellation',()=>{
 assert.equal(typeof analysis.runAutomaticAnalysisWork,'function');const current=input('GAATTC');current.settings.background={A:0,C:0,G:0,T:1};assert.deepEqual(drain(analysis.runAutomaticAnalysisWork(current,new Map(),{workQuantum:7})).result,original(current,new Map()));
});
