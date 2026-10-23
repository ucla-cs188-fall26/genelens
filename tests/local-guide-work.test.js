import test from 'node:test';
import assert from 'node:assert/strict';
import * as current from '../shared/local-guides.js';
import {guideCandidates as original,GUIDE_CONFIGURATIONS} from './helpers/local-guides-original.js';
function drain(work){const receipts=[];for(let i=0;i<100000;i++){const step=work.next();if(step.done)return {result:step.value,receipts};receipts.push(step.value);}assert.fail('Finite guide fixture bound');}
test('literal original helper positive covers both strands and shipped PAM configurations before new API',()=>{
 assert.deepEqual(current.GUIDE_CONFIGURATIONS,GUIDE_CONFIGURATIONS);for(const config of GUIDE_CONFIGURATIONS){const sequence=('TTTAGGG'+'ACGT'.repeat(10)+'CCCGAAA').repeat(6),expected=original(sequence,{...config,cap:1});assert.ok(expected.total>1);assert.equal(expected.capped,true);assert.deepEqual(current.guideCandidates(sequence,{...config,cap:1}),expected);}
});
test('guide work preserves exact shipped/custom PAM/strand/target/cap/coverage/GC output and does not mutate scientific inputs',()=>{
 assert.equal(typeof current.guideCandidatesWork,'function');
 const sequence=('TTTAGGG'+'ACGT'.repeat(10)+'CCCGAAA').repeat(4);
 for(const pam of ['NGG','TTTV','N','RYSWKMBDHVNN'])for(const pamSide of ['3prime','5prime'])for(const length of [15,35])for(const target of [null,{start:25,end:26},{start:0,end:sequence.length}]){
  const options={pam,pamSide,length,target,cap:1,label:'Synthetic local geometry'},snapshot=structuredClone(options),actual=drain(current.guideCandidatesWork(sequence,options,{workQuantum:7}));assert.deepEqual(actual.result,original(sequence,options));assert.deepEqual(current.guideCandidates(sequence,options),actual.result);assert.deepEqual(options,snapshot);assert.ok(actual.receipts.every(row=>row.units>0&&row.units<=7));
 }
});
test('target-excluded/ambiguous/aftercap windows all yield without changing actual coverage denominators',()=>{
 assert.equal(typeof current.guideCandidatesWork,'function');
 for(const [sequence,options]of [['G'.repeat(120),{pam:'NGG',length:15,cap:1}],['N'.repeat(120),{pam:'N',length:15,target:{start:60,end:61}}],['A'.repeat(120),{pam:'N',length:15,target:{start:0,end:1}}]]){
  const actual=drain(current.guideCandidatesWork(sequence,options,{workQuantum:1}));assert.deepEqual(actual.result,original(sequence,options));const width=(options.length||20)+(options.pam||'NGG').length;assert.equal(actual.receipts.filter(row=>row.phase==='guide-window').length,2*Math.max(0,sequence.length-width+1));
 }
 const zero=drain(current.guideCandidatesWork('ACGT',{length:15})).result,ambiguous=drain(current.guideCandidatesWork('N'.repeat(100),{length:15})).result;assert.equal(zero.coverage.windows,0);assert.ok(ambiguous.coverage.windows>0);assert.equal(ambiguous.coverage.evaluated,0);assert.equal(ambiguous.coverage.skipped,ambiguous.coverage.windows);
});
test('reverse/window/report held cancellation returns no partial guide list and performs no further visits',()=>{
 assert.equal(typeof current.guideCandidatesWork,'function');for(const phase of ['guide-reverse','guide-window','guide-report']){let live=true,calls=0;const work=current.guideCandidatesWork('G'.repeat(120),{length:15,cap:1},{workQuantum:1,isCurrent:()=>{calls++;return live;}});let held=false;for(let i=0;i<10000;i++){const step=work.next();assert.equal(step.done,false);if(step.value.phase===phase){held=true;break;}}assert.equal(held,true);live=false;assert.throws(()=>work.next(),{name:'AbortError'});const ended=calls;assert.equal(work.next().done,true);assert.equal(calls,ended);}
 const work=current.guideCandidatesWork('ACGT'.repeat(20),{},{workQuantum:1});assert.equal(work.next().done,false);assert.deepEqual(work.return(),{done:true,value:undefined});
});
test('seeded/lowercase/100kb and original refusal messages remain exact; sync ignores work-only options',()=>{
 assert.equal(typeof current.guideCandidatesWork,'function');let seed=47;const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
 for(let trial=0;trial<30;trial++){const sequence=Array.from({length:100+random(60)},()=> 'ACGTNRY'[random(7)]).join(''),options={pam:trial%2?'NGG':'TTTV',pamSide:trial%3?'3prime':'5prime',length:15+random(21),cap:1+random(5),target:trial%2?{start:10,end:30}:null};assert.deepEqual(drain(current.guideCandidatesWork(sequence,options,{workQuantum:1+random(13)})).result,original(sequence,options));}
 for(const sequence of ['', 'acgtryswkmbdhvn','N'.repeat(100000)])assert.deepEqual(drain(current.guideCandidatesWork(sequence,{}, {workQuantum:2048})).result,original(sequence));
 for(const [sequence,options]of [[null,{}],['Z',{}],['A'.repeat(100001),{}],['ACGT',{pam:''}],['ACGT',{pam:'N'.repeat(13)}],['ACGT',{length:14}],['ACGT',{pamSide:'other'}],['ACGT',{cap:0}],['ACGT',{target:{start:0,end:5}}]]){let message;try{original(sequence,options);}catch(error){message=error.message;}assert.throws(()=>drain(current.guideCandidatesWork(sequence,options)),error=>error.message===message);}
 for(const workQuantum of [0,-1,NaN,1.5])assert.throws(()=>drain(current.guideCandidatesWork('ACGT',{}, {workQuantum})),/positive safe integer/);assert.deepEqual(current.guideCandidates('ACGT',{workQuantum:0}),original('ACGT'));
});
