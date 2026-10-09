// Isolated derivation benchmark; no React/render/browser gate claim. Run only
// while browser/timing runners are idle. No warmup or discarded samples.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {sequenceGC} from '../../src/use-sequence-gc.js';
const base='ACGT'.repeat(25000),samples=100,results=[];
const original=sequence=>sequence.length?(((sequence.match(/[GC]/g)||[]).length/sequence.length)*100).toFixed(1):'0';
// Models precisely the hook's single primitive dependency; excludes React cost.
const memo=()=>{let prior,value;return sequence=>{if(!Object.is(prior,sequence)){value=sequenceGC(sequence);prior=sequence;}return value;};};
for(const scenario of ['unchanged','changed']){
 const inputs=Array.from({length:samples},(_,i)=>scenario==='unchanged'?base:base.slice(0,i)+'N'+base.slice(i+1));
 const read=memo(),timings={original:[],direct:[],memo:[]},readers={original,direct:sequenceGC,memo:read};
 for(let index=0;index<inputs.length;index++){
  const output={};
  // Rotate all three orders, retain cold sample and every following sample.
  const names=['original','direct','memo'],offset=index%names.length;
  for(const name of [...names.slice(offset),...names.slice(0,offset)]){const start=performance.now();output[name]=readers[name](inputs[index]);timings[name].push(performance.now()-start);}
  assert.equal(output.direct,output.original);
  assert.equal(output.memo,output.original);
 }
 const summary=values=>{const ordered=[...values].sort((a,b)=>a-b);return {samples:values,median:ordered[Math.floor(ordered.length/2)],p95:ordered[Math.ceil(ordered.length*.95)-1],max:ordered.at(-1)};};
 results.push({scenario,original:summary(timings.original),direct:summary(timings.direct),memo:summary(timings.memo)});
}
console.log(JSON.stringify({kind:'isolated GC derivation, not browser acceptance',bases:base.length,warmup:0,discarded:0,results},null,2));
