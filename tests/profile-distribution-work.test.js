import test from 'node:test';
import assert from 'node:assert/strict';
import * as statistics from '../shared/motif-statistics.js';

// Literal original implementation retained independently of the successor.
const BASES=['A','C','G','T'];
function original(profile,background,{resolution=100,maxStates=200000}={}) {
  let distribution=new Float64Array([1]),minimum=0;
  for(const row of profile){
    const transitions=BASES.filter(base=>row[base]>0).map(base=>({probability:background[base],score:Math.floor(Math.log2(row[base]/background[base])*resolution)}));
    if(!transitions.length)throw new Error('A profile column must have positive probability.');
    const low=Math.min(...transitions.map(item=>item.score)),high=Math.max(...transitions.map(item=>item.score));
    const length=distribution.length+high-low;
    if(length>maxStates)throw new Error('Profile significance exceeds the bounded score-distribution budget; reduce model width or background extremes.');
    const next=new Float64Array(length);
    for(let index=0;index<distribution.length;index++)if(distribution[index])for(const item of transitions)next[index+item.score-low]+=distribution[index]*item.probability;
    distribution=next;minimum+=low;
  }
  const tail=new Float64Array(distribution.length+1);
  for(let index=distribution.length-1;index>=0;index--)tail[index]=tail[index+1]+distribution[index];
  return {minimum,resolution,width:profile.length,tail,method:'Conservative discretized zero-order null tail; 0.01-bit bins',
    upperTail(score){if(score===-Infinity)return 1;if(!Number.isFinite(score))return null;const cutoff=Math.floor(score*resolution)-profile.length;const index=Math.max(0,cutoff-minimum);return Math.min(1,(index>=tail.length?0:tail[index])+Number.EPSILON*32);}};
}
const background={A:.1,C:.2,G:.3,T:.4};
const profile=Array.from({length:12},(_,i)=>i%2?{A:.4,C:.3,G:.2,T:.1}:{A:.05,C:.15,G:.3,T:.5});
function equalDistribution(actual,expected){for(const key of ['minimum','resolution','width','method'])assert.equal(actual[key],expected[key]);assert.deepEqual(actual.tail,expected.tail);for(const score of [-Infinity,Infinity,NaN,-100,0,.001,1e-7,1,5.12,100])assert.equal(actual.upperTail(score),expected.upperTail(score));}
function drain(iterator){const yields=[];for(let i=0;i<100000;i++){const step=iterator.next();if(step.done)return {result:step.value,yields};yields.push(step.value);}assert.fail('Fixture generator did not terminate within explicit operation bound');}

test('literal original DP and current synchronous API match exact tails and errors before refactor',()=>{
 equalDistribution(statistics.profileScoreDistribution(profile,background),original(profile,background));
 for(const input of [[{A:0,C:0,G:0,T:0}],profile]){const options=input===profile?{maxStates:2}:{};let expected;try{original(input,background,options);}catch(error){expected=error;}assert.ok(expected);assert.throws(()=>statistics.profileScoreDistribution(input,background,options),{name:expected.name,message:expected.message});}
});
test('shared generator gives exact original result on both oriented backgrounds, empty, sparse and ordinary profiles',()=>{
 assert.equal(typeof statistics.profileScoreDistributionWork,'function');
 for(const matrix of [[],[{A:0,C:0,G:0,T:1}],profile])for(const strand of ['+','-'])for(const resolution of [10,100]){const bg=statistics.orientedBackground(background,strand),options={resolution,workQuantum:7},done=drain(statistics.profileScoreDistributionWork(matrix,bg,options));equalDistribution(done.result,original(matrix,bg,{resolution}));equalDistribution(statistics.profileScoreDistribution(matrix,bg,{resolution,workQuantum:0}),original(matrix,bg,{resolution}));}
});
test('DP/tail work yields deterministic bounded dense-index visits without reordering arithmetic',()=>{
 assert.equal(statistics.PROFILE_DP_WORK_QUANTUM,2048);const a=drain(statistics.profileScoreDistributionWork(profile,background,{workQuantum:7})),b=drain(statistics.profileScoreDistributionWork(profile,background,{workQuantum:7}));
 assert.ok(a.yields.length>2);assert.deepEqual(a.yields,b.yields);assert.ok(a.yields.some(item=>item.phase==='distribution'));assert.ok(a.yields.some(item=>item.phase==='tail'));assert.ok(a.yields.every(item=>Number.isSafeInteger(item.units)&&item.units>=1&&item.units<=7));assert.ok(a.yields.every(item=>item.transitionVisits<=4*item.units));equalDistribution(a.result,original(profile,background));
});
test('held generator boundary can be cancelled without executing another work slice or returning a scientific result',()=>{
 assert.equal(typeof statistics.profileScoreDistributionWork,'function');const iterator=statistics.profileScoreDistributionWork(profile,background,{workQuantum:7}),held=iterator.next();assert.equal(held.done,false);assert.equal(held.value.units,7);assert.deepEqual(iterator.return(),{value:undefined,done:true});assert.deepEqual(iterator.next(),{value:undefined,done:true});
 const fresh=drain(statistics.profileScoreDistributionWork(profile,background,{workQuantum:7}));equalDistribution(fresh.result,original(profile,background));
});
test('new work API refuses invalid quantum while preserving original DP refusal messages',()=>{
 assert.equal(typeof statistics.profileScoreDistributionWork,'function');for(const workQuantum of [0,-1,1.5,Infinity,2049])assert.throws(()=>drain(statistics.profileScoreDistributionWork(profile,background,{workQuantum})),/quantum|work/i);
 for(const [matrix,options]of [[[ {A:0,C:0,G:0,T:0}],{}],[profile,{maxStates:2}]]){let expected;try{original(matrix,background,options);}catch(error){expected=error;}assert.throws(()=>drain(statistics.profileScoreDistributionWork(matrix,background,{...options,workQuantum:7})),{name:expected.name,message:expected.message});}
});

test('refusal after a held work boundary returns no partial arrays or scientific result',()=>{
 const matrix=[...profile,{A:0,C:0,G:0,T:0}],iterator=statistics.profileScoreDistributionWork(matrix,background,{workQuantum:7});let expected;try{original(matrix,background);}catch(error){expected=error;}
 const held=iterator.next();assert.equal(held.done,false);assert.equal(Object.values(held.value).some(value=>ArrayBuffer.isView(value)||Array.isArray(value)),false);
 assert.throws(()=>drain(iterator),{name:expected.name,message:expected.message});assert.deepEqual(iterator.next(),{value:undefined,done:true});
});
