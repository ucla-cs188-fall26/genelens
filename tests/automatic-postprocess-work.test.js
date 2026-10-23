import test from 'node:test';
import assert from 'node:assert/strict';
import * as analysis from '../shared/automatic-analysis.js';
// Frozen pre-work implementation: no production implementation copied forward.
import {sequenceSummary as originalSummary,compareMotifScans as originalCompare,runAutomaticAnalysis as originalRun} from './helpers/automatic-analysis-original.js';
function drain(work){const receipts=[];for(let i=0;i<100000;i++){const step=work.next();if(step.done)return {result:step.value,receipts};receipts.push(step.value);}assert.fail('Finite fixture step bound');}
const state=(sequence='ACGTNACGTN',segments)=>({genome:'custom',chrom:'construct',start:100,sequence,reference:'ACGTNACGTN',...(segments?{sequenceRevision:{segments}}:{})});
const hit=(id,start,end,score=3,strand='+',name='m')=>({id,start,end,score,strand,name});
const scan=(hits,capped=false)=>({hits,capped});
const fixture=()=>({before:scan([hit('b1',0,3),hit('b2',5,8),hit('b3',2,6,5,'-')]),after:scan([hit('a1',0,3,4),hit('a2',5,8),hit('a3',1,5,3,'-')]),state:state()});
test('literal original summary/comparison oracle positive controls are meaningful before new APIs exist',()=>{
 assert.deepEqual(analysis.sequenceSummary('aCnryT'),originalSummary('aCnryT'));const f=fixture();assert.deepEqual(analysis.compareMotifScans(f.before,f.after,f.state),originalCompare(f.before,f.after,f.state));assert.ok(originalCompare(f.before,f.after,f.state).changes.some(row=>row.type==='changed-score'));
});
test('summary work is exact for IUPAC/lowercase/empty and preserves refusal messages with bounded held work',()=>{
 assert.equal(typeof analysis.sequenceSummaryWork,'function');
 for(const sequence of ['', 'aCgTrYsWkMbDhVn','N'.repeat(100000)]){const actual=drain(analysis.sequenceSummaryWork(sequence,{workQuantum:7}));assert.deepEqual(actual.result,originalSummary(sequence));assert.deepEqual(analysis.sequenceSummary(sequence),originalSummary(sequence));assert.ok(actual.receipts.every(row=>row.phase==='summary'&&row.units>0&&row.units<=7));}
 for(const value of [null,'Z','A'.repeat(100001)]){let expected;try{originalSummary(value);}catch(error){expected=error.message;}assert.throws(()=>drain(analysis.sequenceSummaryWork(value)),error=>error.message===expected);}
 let live=true;const held=analysis.sequenceSummaryWork('ACGT'.repeat(100),{workQuantum:7,isCurrent:()=>live});assert.equal(held.next().done,false);live=false;assert.throws(()=>held.next(),{name:'AbortError'});
});
test('comparison work preserves exact original cap/unknown/strand/duplicate-source/insertion/deletion/order behavior',()=>{
 assert.equal(typeof analysis.compareMotifScansWork,'function');const f=fixture();
 const segments=[{length:3,referenceStart:100,orientation:'-'},{length:2,referenceStart:null},{length:3,referenceStart:105},{length:2,referenceStart:100}];
 for(const current of [f.state,state('ACNTNACGTN',segments),state('ACGTNACGTN',[{length:10,referenceStart:102}])])for(const beforeCap of [false,true])for(const afterCap of [false,true]){
  const before={...f.before,capped:beforeCap},after={...f.after,capped:afterCap},snapshot=structuredClone({before,after,current});const actual=drain(analysis.compareMotifScansWork(before,after,current,{workQuantum:3}));assert.deepEqual(actual.result,originalCompare(before,after,current));assert.deepEqual(analysis.compareMotifScans(before,after,current),actual.result);assert.deepEqual({before,after,current},snapshot);assert.ok(actual.receipts.every(row=>row.units>0&&row.units<=3));
 }
 assert.deepEqual(drain(analysis.compareMotifScansWork(scan([],true),scan([]),null)).result,originalCompare(scan([],true),scan([]),null),'empty-hit shortcut never reads missing mapping authority');
});
test('comparison cancellation at map/current/before/after boundary cannot publish or mutate original data',()=>{
 assert.equal(typeof analysis.compareMotifScansWork,'function');
 for(const phase of ['comparison-map','comparison-current','comparison-before','comparison-after']){
  const f=fixture(),snapshot=structuredClone(f);let live=true;const work=analysis.compareMotifScansWork(f.before,f.after,f.state,{workQuantum:1,isCurrent:()=>live});let held=false;
  for(let i=0;i<10000;i++){const step=work.next();assert.equal(step.done,false);if(step.value.phase===phase){held=true;break;}}assert.equal(held,true);live=false;assert.throws(()=>work.next(),{name:'AbortError'});assert.deepEqual(f,snapshot);
  const close=analysis.compareMotifScansWork(f.before,f.after,f.state,{workQuantum:1});assert.equal(close.next().done,false);assert.deepEqual(close.return(),{done:true,value:undefined});
 }
});
test('actual orchestration yields within summary/comparison and cancellation preserves prior committed cache/history',()=>{
 const input=sequence=>({owner:'actor:workspace',domain:'project',state:{genome:'custom',chrom:'construct',start:0,sequence,reference:'GAATTCACGT'.repeat(50)},settings:{motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false,suppressTranscriptLayer:true}});
 for(const phase of ['summary','comparison-map','comparison-before']){
  const cache=new Map(),oracle=new Map(),base=input('GAATTCACGT'.repeat(50));analysis.runAutomaticAnalysis(base,cache);originalRun(base,oracle);const prior=[...cache];const work=analysis.runAutomaticAnalysisWork(input('GAATTCTCGT'.repeat(50)),cache,{workQuantum:7});let held=false;
  for(let i=0;i<100000;i++){const step=work.next();if(step.done)break;if(step.value.phase===phase){held=true;break;}}assert.equal(held,true,'actual pipeline must yield '+phase);work.return();assert.deepEqual([...cache],prior);const next=input('NGAATTCACG'.repeat(50));assert.deepEqual(drain(analysis.runAutomaticAnalysisWork(next,cache,{workQuantum:7})).result,originalRun(next,oracle));assert.deepEqual([...cache.keys()],[...oracle.keys()]);
 }
});
