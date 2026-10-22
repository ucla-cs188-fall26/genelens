import test from 'node:test';
import assert from 'node:assert/strict';
import * as module from '../shared/motif-scanner.js';
import {createOriginalMotifScanner} from './helpers/motif-scanner-original.js';
const background={A:.1,C:.2,G:.3,T:.4},profile=[{A:.6,C:.1,G:.2,T:.1},{A:.05,C:.7,G:.2,T:.05},{A:.1,C:.2,G:.1,T:.6}],options={background,motifs:[{id:'profile',profile,threshold:-100},{id:'exact',pattern:'ACG'}],cap:4};
function drain(iterator){const work=[];for(let i=0;i<200000;i++){const step=iterator.next();if(step.done)return {result:step.value,work};work.push(step.value);}assert.fail('Explicit fixture work bound exceeded');}
function until(iterator,phase){for(let i=0;i<200000;i++){const step=iterator.next();assert.equal(step.done,false,'requested controlled boundary exists');if(step.value.phase===phase)return step.value;}assert.fail('Explicit fixture boundary bound exceeded');}
test('literal pre-generator scanner oracle matches original scientific and incremental output',()=>{
 const actual=module.createMotifScanner(),oracle=createOriginalMotifScanner();for(const sequence of ['ACGTACGNNACGT','ACGTTCGNNACGT','ACGTACGNNACGT','ACGACG'])assert.deepEqual(actual.scan(sequence,options),oracle.scan(sequence,options));
});
test('shared scanner work core equals literal original across edits, caps, ambiguity, background and model changes',()=>{
 assert.equal(module.MOTIF_SCAN_WORK_QUANTUM,2048);const actual=module.createMotifScanner(),oracle=createOriginalMotifScanner();assert.equal(typeof actual.scanWork,'function');
 for(const [sequence,config]of [['ACGTACGNNACGT',options],['ACGTTCGNNACGT',options],['ACGTTACGNNACGT',options],['ACGTACGNNACGT',options],['N'.repeat(80),options],['ACGT'.repeat(30),{...options,cap:1}],['ACGT'.repeat(30),{...options,background:{A:.25,C:.25,G:.25,T:.25}}]])assert.deepEqual(drain(actual.scanWork(sequence,config,{workQuantum:7})).result,oracle.scan(sequence,config));
 assert.deepEqual(actual.scan('ACGT',{...options,workQuantum:0}),oracle.scan('ACGT',{...options,workQuantum:0}));
});
test('nested DP, scoring and reporting all yield bounded scalar work including ambiguity and threshold skips',()=>{
 const scanner=module.createMotifScanner();assert.equal(typeof scanner.scanWork,'function');const done=drain(scanner.scanWork('N'.repeat(80),options,{workQuantum:7}));
 for(const phase of ['distribution','tail','score','report'])assert.ok(done.work.some(item=>item.phase===phase),phase);
 assert.ok(done.work.every(item=>item.units>=1&&item.units<=7));assert.ok(done.work.every(item=>Object.values(item).every(value=>!Array.isArray(value)&&!ArrayBuffer.isView(value))));assert.equal(done.result.coverage.evaluated,0);assert.equal(done.result.total,0);
 const skipped=drain(scanner.scanWork('ACGT'.repeat(30),{...options,motifs:[{id:'profile',profile,threshold:1000}]},{workQuantum:7}));assert.ok(skipped.work.some(item=>item.phase==='report'));assert.equal(skipped.result.total,0);
});
test('cancelled scoring/reporting leaves completed previous scan and distribution cache unchanged',()=>{
 for(const phase of ['score','report']){const actual=module.createMotifScanner(),oracle=createOriginalMotifScanner(),base='ACGT'.repeat(40),changed=base.slice(0,70)+'T'+base.slice(71),alternate={...options,motifs:[{id:'different',profile:profile.map(row=>({...row,A:row.T,T:row.A})),threshold:-100}]};
  assert.equal(typeof actual.scanWork,'function');actual.scan(base,options);oracle.scan(base,options);const held=actual.scanWork('G'.repeat(200),alternate,{workQuantum:7});until(held,phase);assert.deepEqual(held.return(),{value:undefined,done:true});assert.deepEqual(held.next(),{value:undefined,done:true});assert.deepEqual(actual.scan(changed,options),oracle.scan(changed,options));
  const rerun=drain(actual.scanWork('G'.repeat(200),alternate,{workQuantum:7}));assert.ok(rerun.work.some(item=>item.phase==='distribution'),'aborted task cannot warm committed distribution cache');assert.deepEqual(rerun.result,oracle.scan('G'.repeat(200),alternate));
 }
});
test('newer completion and explicit current-scope retirement reject stale continuation before cache commit',()=>{
 const scanner=module.createMotifScanner(),oracle=createOriginalMotifScanner();assert.equal(typeof scanner.scanWork,'function');const old=scanner.scanWork('ACGT'.repeat(50),options,{workQuantum:7});until(old,'score');assert.deepEqual(scanner.scan('TTACGT',options),oracle.scan('TTACGT',options));assert.throws(()=>old.next(),{name:'AbortError'});assert.deepEqual(scanner.scan('TTTCGT',options),oracle.scan('TTTCGT',options));
 let current=true;const held=scanner.scanWork('N'.repeat(80),options,{workQuantum:7,isCurrent:()=>current});until(held,'score');current=false;assert.throws(()=>held.next(),{name:'AbortError'});assert.deepEqual(scanner.scan('TTTCGT',options),oracle.scan('TTTCGT',options));
});

test('invocation captures generation before first next and obsolete unstarted work cannot replace current cache',()=>{
 const scanner=module.createMotifScanner(),oracle=createOriginalMotifScanner();assert.equal(typeof scanner.scanWork,'function');const old=scanner.scanWork('ACGT'.repeat(50),options,{workQuantum:7});assert.deepEqual(scanner.scan('TTACGT',options),oracle.scan('TTACGT',options));assert.throws(()=>old.next(),{name:'AbortError'});assert.deepEqual(scanner.scan('TTTCGT',options),oracle.scan('TTTCGT',options));
});
test('work API preserves original invalid-input errors and has no invalid-quantum scientific fallback',()=>{
 const scanner=module.createMotifScanner();assert.equal(typeof scanner.scanWork,'function');for(const workQuantum of [0,-1,1.5,2049])assert.throws(()=>drain(scanner.scanWork('ACGT',options,{workQuantum})),/quantum|work/i);
 for(const [sequence,config]of [['invalid!',options],['ACGT',{...options,cap:0}],['ACGT',{...options,background:{A:0,C:0,G:0,T:1}}]]){let expected;try{createOriginalMotifScanner().scan(sequence,config);}catch(error){expected=error;}assert.ok(expected);assert.throws(()=>drain(scanner.scanWork(sequence,config,{workQuantum:7})),{name:expected.name,message:expected.message});}
});

test('alternating synchronous/work edits retain exact literal original results and incremental accounting',()=>{
 const scanner=module.createMotifScanner(),oracle=createOriginalMotifScanner();let sequence='ACGTNNACG'.repeat(10),seed=41;
 for(let index=0;index<40;index++){seed=(seed*1664525+1013904223)>>>0;const start=seed%(sequence.length+1),insert=['A','NG',''][index%3];sequence=sequence.slice(0,start)+insert+sequence.slice(start+index%3);const config={...options,cap:index%4===0?1:4},actual=index%2?scanner.scan(sequence,config):drain(scanner.scanWork(sequence,config,{workQuantum:7})).result;assert.deepEqual(actual,oracle.scan(sequence,config));}
});

test('reentrant current predicate cannot complete an older task after a newer scan commits',()=>{
 const scanner=module.createMotifScanner(),oracle=createOriginalMotifScanner(),config={motifs:[{id:'exact',pattern:'ACG'}]};let checksUntilReplacement=Infinity;
 const held=scanner.scanWork('ACGACG',config,{workQuantum:7,isCurrent:()=>{if(--checksUntilReplacement===0)assert.deepEqual(scanner.scan('TTACGT',config),oracle.scan('TTACGT',config));return true;}});until(held,'report');checksUntilReplacement=2;assert.throws(()=>held.next(),{name:'AbortError'});assert.deepEqual(scanner.scan('TTTCGT',config),oracle.scan('TTTCGT',config));
});
