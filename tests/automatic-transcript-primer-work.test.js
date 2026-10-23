import test from 'node:test';
import assert from 'node:assert/strict';
import {runAutomaticAnalysis,runAutomaticAnalysisWork} from '../shared/automatic-analysis.js';
import {runAutomaticAnalysis as original} from './helpers/automatic-analysis-original.js';
import {reviseSequence} from '../shared/coordinate-model.js';
const input=(strand='+')=>({owner:'actor:workspace',domain:'project',state:{genome:'custom',chrom:'construct',start:100,sequence:'ACGT'.repeat(40),reference:'ACGT'.repeat(40)},transcript:{id:'tx',genome:'custom',chrom:'construct',strand,exons:[{start:100,end:160},{start:190,end:260}]},range:{start:45,end:95},settings:{motifs:false,orfs:false,guides:false,primers:true,primerTemplate:'transcript',primerLength:15,layers:{transcripts:{paused:true}}}});
function drain(work){const receipts=[];for(let i=0;i<100000;i++){const step=work.next();if(step.done)return {result:step.value,receipts};receipts.push(step.value);}assert.fail('Finite orchestration fixture bound');}
function hold(work,phase){for(let i=0;i<100000;i++){const step=work.next();if(step.done)break;if(step.value.phase===phase)return;}assert.fail('Actual pipeline must yield '+phase);}
test('actual automatic pipeline yields transcript assembly/pair/mapping work and keeps exact original both-strand output and 12-entry cache order',()=>{
 for(const strand of ['+','-']){const cache=new Map(),oracle=new Map(),base=input(strand);for(const change of [null,{start:30,end:32,sequence:'TTTT'},{start:8,end:9,sequence:'N'}]){const current=change?{...base,state:{...base.state,sequence:base.state.sequence.slice(0,change.start)+change.sequence+base.state.sequence.slice(change.end),sequenceRevision:reviseSequence(base.state,change,'edit')}}:base,actual=drain(runAutomaticAnalysisWork(current,cache,{workQuantum:7}));assert.deepEqual(actual.result,original(current,oracle));assert.deepEqual([...cache.keys()],[...oracle.keys()]);assert.ok(cache.size<=12);for(const phase of ['template-map','primer-target','primer-pair','primer-mapping'])assert.ok(actual.receipts.some(row=>row.phase===phase),phase);}}
});
test('held obsolete transcript primer work never mutates committed results/history; return and current-authority abort retain exact future equivalence',()=>{
 for(const mode of ['return','abort'])for(const phase of ['template-map','primer-pair','primer-mapping']){
  const cache=new Map(),oracle=new Map(),base=input('-');runAutomaticAnalysis(base,cache);original(base,oracle);const changed={...base,state:{...base.state,sequence:'TCGT'+base.state.sequence.slice(4)}},prior=[...cache];let live=true;const work=runAutomaticAnalysisWork(changed,cache,{workQuantum:7,isCurrent:()=>live});hold(work,phase);if(mode==='return')work.return();else{live=false;assert.throws(()=>work.next(),{name:'AbortError'});}assert.deepEqual([...cache],prior);assert.deepEqual(drain(runAutomaticAnalysisWork(changed,cache,{workQuantum:7})).result,original(changed,oracle));assert.deepEqual([...cache.keys()],[...oracle.keys()]);
 }
});
test('complete exact primer cache hits do not force helper work; latest compatible invocation retires older held task without changing latest commit',()=>{
 const cache=new Map(),base=input();runAutomaticAnalysis(base,cache);const hit=drain(runAutomaticAnalysisWork(base,cache,{workQuantum:7}));assert.equal(hit.receipts.some(row=>row.phase.startsWith('template-')||row.phase.startsWith('primer-')),false);assert.deepEqual(hit.result,original(base));
 const changed={...base,range:{start:44,end:94}},old=runAutomaticAnalysisWork(changed,cache,{workQuantum:7});hold(old,'primer-pair');const latest=drain(runAutomaticAnalysisWork(base,cache,{workQuantum:7})),committed=[...cache];assert.throws(()=>old.next(),{name:'AbortError'});assert.deepEqual([...cache],committed);assert.deepEqual(latest.result,original(base));
});
test('ordinary transcript refusals and explicitly requested layer refresh retain original status/results rather than control cancellation',()=>{
 for(const patch of [{transcript:null},{state:{...input().state,draftMappingUnknown:true}},{settings:{...input().settings,primerLength:14}},{range:{start:70,end:80}}]){const current={...input(),...patch};assert.deepEqual(drain(runAutomaticAnalysisWork(current,new Map(),{workQuantum:7})).result,original(current));}
 const base=input(),cache=new Map(),oracle=new Map();runAutomaticAnalysis(base,cache);original(base,oracle);const explicit={...base,settings:{...base.settings,layers:{...base.settings.layers,primers:{paused:true,runNonce:1}}}},actual=drain(runAutomaticAnalysisWork(explicit,cache,{workQuantum:7}));assert.deepEqual(actual.result,original(explicit,oracle));assert.ok(actual.receipts.some(row=>row.phase==='primer-pair'));assert.deepEqual([...cache.keys()],[...oracle.keys()]);
});
