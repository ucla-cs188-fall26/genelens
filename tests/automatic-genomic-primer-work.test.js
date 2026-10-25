import test from 'node:test';
import assert from 'node:assert/strict';
import * as analysis from '../shared/automatic-analysis.js';
import {primerCandidates as original,runAutomaticAnalysis as originalRun} from './helpers/automatic-analysis-original.js';

// Frozen oracle Git blob1bed2a197b902b375e70e8749b31da4e36a0fb19.
// No replacement implementation or fixture result reconstruction is used.
function drain(work){const receipts=[];for(let i=0;i<100000;i++){const step=work.next();if(step.done)return {result:step.value,receipts};receipts.push(step.value);}assert.fail('Finite fixture work bound exceeded');}
function hold(work){for(let i=0;i<100000;i++){const step=work.next();if(step.done)break;if(step.value.phase==='genomic-primer-pair')return step.value;}assert.fail('Actual genomic primer pair work must suspend');}
const make=(length=15)=>({owner:'actor:workspace',domain:'project',state:{genome:'custom',chrom:'construct',start:100,sequence:'ACGT'.repeat(200),reference:'ACGT'.repeat(200)},range:{start:300,end:350},settings:{motifs:false,orfs:false,guides:false,primers:true,primerTemplate:'genomic',primerLength:length,suppressTranscriptLayer:true}});

test('existing genomic primer export matches the frozen oracle before work API exists',()=>{
 const sequence='ACGT'.repeat(200),target={start:300,end:350},settings={length:15,flank:40,cap:1};
 assert.deepEqual(analysis.primerCandidates(sequence,target,settings),original(sequence,target,settings));assert.equal(original(sequence,target,settings).total,676);assert.equal(original(sequence,target,settings).candidates.length,1);
});

test('genomic primer work preserves full original coordinates sequences order caps statuses and target identity',()=>{
 assert.equal(typeof analysis.primerCandidatesWork,'function');
 for(const sequence of ['ACGT'.repeat(200),'acgt'.repeat(200),'ACGTNRY'.repeat(115)])for(const length of [15,20,35])for(const cap of [1,1000])for(const target of [{start:300,end:350},{start:0,end:2},{start:798,end:800},null]){
  const settings={length,flank:40,cap},snapshot=structuredClone({target,settings}),actual=drain(analysis.primerCandidatesWork(sequence,target,settings,{workQuantum:7}));
  assert.deepEqual(actual.result,original(sequence,target,settings));assert.deepEqual(analysis.primerCandidates(sequence,target,settings),actual.result);assert.deepEqual({target,settings},snapshot);
  if(actual.result.target)assert.equal(actual.result.target,target);assert.ok(actual.receipts.every(row=>row.phase==='genomic-primer-pair'&&row.units>0&&row.units<=7));
 }
});

test('after-cap and ambiguous genomic pair windows remain cooperative without changing full totals',()=>{
 assert.equal(typeof analysis.primerCandidatesWork,'function');const target={start:300,end:350},settings={length:15,flank:40,cap:1};
 for(const sequence of ['A'.repeat(800),'N'.repeat(800)]){
  const actual=drain(analysis.primerCandidatesWork(sequence,target,settings,{workQuantum:1}));assert.deepEqual(actual.result,original(sequence,target,settings));assert.equal(actual.receipts.length,676,'every physical pair including ambiguity and aftercap must yield');
 }
 const actual=drain(analysis.primerCandidatesWork('A'.repeat(800),target,settings,{workQuantum:7})).result;assert.equal(actual.total,676);assert.equal(actual.capped,true);assert.equal(actual.candidates.length,1);
});

test('genomic work preserves original errors fast-path statuses and100kb source bound',()=>{
 assert.equal(typeof analysis.primerCandidatesWork,'function');
 for(const [sequence,target,settings] of [[null,null,{}],['Z',null,{}],['A'.repeat(100001),null,{}],['ACGT',null,{flank:0}],['ACGT',null,{flank:1001}],['ACGT',null,{cap:0}],['ACGT',null,{cap:1001}]]){
  let message;try{original(sequence,target,settings);}catch(error){message=error.message;}assert.ok(message);assert.throws(()=>drain(analysis.primerCandidatesWork(sequence,target,settings)),error=>error.message===message);
 }
 for(const target of [null,{start:1,end:1},{start:-1,end:1},{start:0,end:100001}])assert.deepEqual(drain(analysis.primerCandidatesWork('A'.repeat(100000),target,{}, {workQuantum:7})).result,original('A'.repeat(100000),target));
 for(const workQuantum of [0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>drain(analysis.primerCandidatesWork('ACGT',null,{}, {workQuantum})),/positive safe integer/);
 let live=false;assert.throws(()=>drain(analysis.primerCandidatesWork('ACGT',null,{}, {isCurrent:()=>live})),{name:'AbortError'});
});

test('the real default genomic pair window suspends at default2048 quantum rather than relying on tiny test options',()=>{
 assert.equal(typeof analysis.primerCandidatesWork,'function');const sequence='A'.repeat(800),target={start:300,end:350};
 const actual=drain(analysis.primerCandidatesWork(sequence,target));assert.deepEqual(actual.result,original(sequence,target));assert.equal(actual.result.total,6561);assert.ok(actual.receipts.length>=3);assert.ok(actual.receipts.every(row=>row.phase==='genomic-primer-pair'&&row.units<=2048));
 const input=make(20),pipeline=drain(analysis.runAutomaticAnalysisWork(input));assert.ok(pipeline.receipts.some(row=>row.phase==='genomic-primer-pair'),'actual default pipeline must suspend inside pair work');assert.deepEqual(pipeline.result,originalRun(input));
});

test('held genomic pair cancellation and return publish no partial results or further work',()=>{
 assert.equal(typeof analysis.primerCandidatesWork,'function');
 for(const mode of ['abort','return']){let live=true,calls=0;const work=analysis.primerCandidatesWork('A'.repeat(800),{start:300,end:350},{length:15,flank:40,cap:1},{workQuantum:1,isCurrent:()=>{calls++;return live;}});hold(work);
  if(mode==='abort'){live=false;assert.throws(()=>work.next(),{name:'AbortError'});}else assert.deepEqual(work.return(),{done:true,value:undefined});const ended=calls;assert.equal(work.next().done,true);assert.equal(calls,ended);
 }
});

test('actual genomic analysis work retains exact cache order and complete-hit reuse across scientific changes',()=>{
 const cache=new Map(),oracle=new Map();
 for(const length of [15,16,20,35]){const input=make(length),actual=drain(analysis.runAutomaticAnalysisWork(input,cache,{workQuantum:7}));assert.deepEqual(actual.result,originalRun(input,oracle));assert.ok(actual.receipts.some(row=>row.phase==='genomic-primer-pair'));assert.deepEqual([...cache.keys()],[...oracle.keys()]);assert.ok(cache.size<=12);}
 const input=make(35),hit=drain(analysis.runAutomaticAnalysisWork(input,cache,{workQuantum:7}));assert.equal(hit.receipts.some(row=>row.phase==='genomic-primer-pair'),false);assert.deepEqual(hit.result,originalRun(input,oracle));
});

test('actual genomic pipeline keeps original committed cache on held cancellation and same-cache supersession',()=>{
 for(const mode of ['abort','return','supersede']){const cache=new Map(),oracle=new Map(),base=make(15);analysis.runAutomaticAnalysis(base,cache);originalRun(base,oracle);const before=[...cache];let live=true;const input=make(16),work=analysis.runAutomaticAnalysisWork(input,cache,{workQuantum:7,isCurrent:()=>live});hold(work);
  if(mode==='return')work.return();else if(mode==='abort'){live=false;assert.throws(()=>work.next(),{name:'AbortError'});}else{const latest=drain(analysis.runAutomaticAnalysisWork(base,cache,{workQuantum:7}));assert.deepEqual(latest.result,originalRun(base,oracle));assert.throws(()=>work.next(),{name:'AbortError'});}
  assert.deepEqual([...cache],before);assert.deepEqual(drain(analysis.runAutomaticAnalysisWork(input,cache,{workQuantum:7})).result,originalRun(input,oracle));assert.deepEqual([...cache.keys()],[...oracle.keys()]);
 }
});

test('genomic explicit refresh bypasses only exact layer cache and fast-path completion rechecks retirement',()=>{
 assert.equal(typeof analysis.primerCandidatesWork,'function');const base=make(20),cache=new Map(),oracle=new Map();analysis.runAutomaticAnalysis(base,cache);originalRun(base,oracle);
 const explicit={...base,settings:{...base.settings,layers:{primers:{paused:true,runNonce:1}}}},actual=drain(analysis.runAutomaticAnalysisWork(explicit,cache,{workQuantum:7}));assert.deepEqual(actual.result,originalRun(explicit,oracle));assert.ok(actual.receipts.some(row=>row.phase==='genomic-primer-pair'));assert.deepEqual([...cache.keys()],[...oracle.keys()]);
 let checks=0;assert.throws(()=>drain(analysis.primerCandidatesWork('ACGT',null,{}, {isCurrent:()=>++checks===1})),{name:'AbortError'});assert.ok(checks>=2,'unresolved fast path does not publish after retirement');
 assert.deepEqual(analysis.primerCandidates(base.state.sequence,base.range,{workQuantum:0,isCurrent:()=>false}),original(base.state.sequence,base.range),'legacy sync signature ignores work-only keys');
});

test('genomic unresolved target inspection cannot publish after reentrant source retirement',()=>{
 assert.equal(typeof analysis.primerCandidatesWork,'function');let live=true;
 const target={get start(){live=false;return undefined;},end:2};assert.throws(()=>drain(analysis.primerCandidatesWork('ACGT',target,{}, {isCurrent:()=>live})),{name:'AbortError'});
});
