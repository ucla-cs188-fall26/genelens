// Diagnostic only. No production imports are modified; Node is not browser V8.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {sequenceGC} from '../../src/use-sequence-gc.js';
const count=sequence=>{let n=0;for(let i=0;i<sequence.length;i++){const c=sequence.charCodeAt(i);if(c===67||c===71)n++;}return n;};
const format=(n,length)=>length?((n/length)*100).toFixed(1):'0';
function candidate(previous,current){
 const edit=current.edit;
 if(previous&&current.parent===previous.id&&edit&&Number.isSafeInteger(edit.start)&&Number.isSafeInteger(edit.end)&&edit.start>=0&&edit.end>=edit.start&&edit.end<=previous.sequence.length&&typeof edit.sequence==='string'&&edit.removed===previous.sequence.slice(edit.start,edit.end)&&previous.sequence.slice(0,edit.start)+edit.sequence+previous.sequence.slice(edit.end)===current.sequence)
  return previous.count-count(edit.removed)+count(edit.sequence);
 return count(current.sequence);
}
const bases={dense:'CG'.repeat(50000),sparse:'A'.repeat(99998)+'GC',iupac:'ACGTRYSWKMBDHVN'.repeat(7143).slice(0,100000),utf16:'GC\ud83e\uddecacN'.repeat(14286).slice(0,100000)};
const cases=[];
for(const [alphabet,sequence] of Object.entries(bases))for(const kind of ['substitution','indel','skipped-parent']){
 const previous={id:'prior',sequence,count:count(sequence)},rows=[];
 for(let i=0;i<4;i++){
  const start=(i*7919)%99980,end=start+(kind==='indel'?i%5:1),replacement=kind==='indel'?['','G','NNAC','\ud83e\uddec'][i%4]:i%2?'A':'G';
  const edit={start,end,sequence:replacement,removed:sequence.slice(start,end)},next={parent:kind==='skipped-parent'?'other':'prior',edit,sequence:sequence.slice(0,start)+replacement+sequence.slice(end)};
  assert.equal(candidate(previous,next),count(next.sequence));assert.equal(format(candidate(previous,next),next.sequence.length),sequenceGC(next.sequence));rows.push(next);
 }
 cases.push({name:alphabet+'-'+kind,previous,rows});
}
// Supplement format boundaries and malformed transition proof without timing.
for(const sequence of ['', 'gc', 'G', 'NRYgcG', '\ud800GC\udfff'])assert.equal(format(count(sequence),sequence.length),sequenceGC(sequence));
const proof={id:'p',sequence:'ACGT',count:2};assert.equal(candidate(proof,{parent:'p',edit:{start:1,end:2,sequence:'G',removed:'C'},sequence:'TTTT'}),0);
let consumed=0;
const implementations={full:(p,row)=>count(row.sequence),incremental:candidate};
function measure(fixture,implementation,rounds){const begin=performance.now();for(let n=0;n<rounds;n++)for(const row of fixture.rows)consumed+=implementations[implementation](fixture.previous,row);return performance.now()-begin;}
for(const fixture of cases)for(const order of [['full','incremental'],['incremental','full']])for(const name of order)measure(fixture,name,1);
const trials=[];
for(let trial=0;trial<6;trial++)for(const fixture of cases){const order=trial%2?['incremental','full']:['full','incremental'],samples={};for(const name of order)samples[name]=measure(fixture,name,1);trials.push({trial,case:fixture.name,order,...samples});}
const median=values=>{const sorted=[...values].sort((a,b)=>a-b);return (sorted[2]+sorted[3])/2;};
const summary=cases.map(f=>{const rows=trials.filter(r=>r.case===f.name);return {case:f.name,operationsPerTrial:f.rows.length,fullMedianMs:median(rows.map(r=>r.full)),incrementalMedianMs:median(rows.map(r=>r.incremental)),incrementalFasterTrials:rows.filter(r=>r.incremental<r.full).length};});
console.log(JSON.stringify({node:process.version,vectors:cases.reduce((n,c)=>n+c.rows.length,0),oracle:'Exact integer counts and production sequenceGC format verified for every vector; reconstruction equality required.',consumed,summary,trials,limitations:'Node-only warmed microbenchmark; no React commits, production metadata validation, browser ropes/GC or cold-frame latency. Candidate allocates reconstructed strings. No runtime change or performance acceptance claim.'},null,2));
