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
 const read=memo(),timings={original:[],memo:[]};
 for(let index=0;index<inputs.length;index++){
  const output={};
  // Alternate order, retain first/cold sample and every following sample.
  for(const name of index%2?['memo','original']:['original','memo']){const start=performance.now();output[name]=(name==='memo'?read:original)(inputs[index]);timings[name].push(performance.now()-start);}
  assert.equal(output.memo,output.original);
 }
 const summary=values=>{const ordered=[...values].sort((a,b)=>a-b);return {samples:values,median:ordered[Math.floor(ordered.length/2)],p95:ordered[Math.ceil(ordered.length*.95)-1],max:ordered.at(-1)};};
 results.push({scenario,original:summary(timings.original),memo:summary(timings.memo)});
}
console.log(JSON.stringify({kind:'isolated GC derivation, not browser acceptance',bases:base.length,warmup:0,discarded:0,results},null,2));
