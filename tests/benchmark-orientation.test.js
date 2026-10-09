import test from 'node:test';
import assert from 'node:assert/strict';
import {benchmarkOrientation,benchmarkOrientationLabel,benchmarkOrientationFailures,benchmarkPanDelta} from '../e2e/helpers/benchmark-orientation.js';
import {benchmarkEditorReplacement} from '../e2e/helpers/benchmark-editor-target.js';
import {eventTimingBudgetFailures} from '../problems/v4/check-event-timing-budget.mjs';
import {localFeedbackBudgetFailures} from '../problems/v4/check-local-feedback-budget.mjs';
test('orientation defaults forward, explicitly supports reverse and rejects typos',()=>{
 assert.deepEqual(benchmarkOrientation(),{name:'forward',strand:'+'});
 assert.deepEqual(benchmarkOrientation({BIOLENS_BENCHMARK_STRAND:'reverse'}),{name:'reverse',strand:'-'});
 for(const value of ['', '-', 'Reverse'])assert.throws(()=>benchmarkOrientation({BIOLENS_BENCHMARK_STRAND:value}));
});
test('legacy reports remain unspecified, not retroactively forward',()=>{
 assert.equal(benchmarkOrientationLabel({}),'legacy-unspecified');assert.deepEqual(benchmarkOrientationFailures({}),[]);
 assert.equal(benchmarkOrientationFailures({orientation:null}).length,1);
});
test('reverse pans mirror forward inward-first motion without dropping alternations',()=>{
 const forward=Array.from({length:10},(_,i)=>benchmarkPanDelta(i,benchmarkOrientation()));
 const reverse=Array.from({length:10},(_,i)=>benchmarkPanDelta(i,benchmarkOrientation({BIOLENS_BENCHMARK_STRAND:'reverse'})));
 assert.deepEqual(forward,[-10,10,-10,10,-10,10,-10,10,-10,10]);
 assert.deepEqual(reverse,forward.map(value=>-value));
});
test('symmetric reverse fixture requires canonical high-end target and matching declared strand',()=>{
 const target=benchmarkEditorReplacement({start:0,sequence:'ACGT'},{bounds:'1-4',label:'Edit DNA - strand',value:'ACGT',selectionStart:0,selectionEnd:1});
 assert.equal(target.start,3);assert.equal(target.sequence,'A');assert.equal(target.expectedSequence,'ACGA');
 const report={orientation:benchmarkOrientation({BIOLENS_BENCHMARK_STRAND:'reverse'}),operations:[{kind:'edit',editTarget:target}]};
 assert.deepEqual(benchmarkOrientationFailures(report),[]);
 assert.equal(benchmarkOrientationLabel(report),'reverse');
 assert.equal(benchmarkOrientationFailures({...report,orientation:benchmarkOrientation()}).length,1);
 for(const patch of [{strand:'+'},{start:-1},{end:8},{sequence:'AA'}])assert.equal(benchmarkOrientationFailures({...report,operations:[{kind:'keyboard-substitution',editTarget:{...target,...patch}}]}).length,1);
});
test('both acceptance gates reject contradictory orientation without changing legacy checks',()=>{
 for(const gate of [eventTimingBudgetFailures,localFeedbackBudgetFailures]){
  const report={orientation:{name:'reverse',strand:'+'},operations:[]};
  assert.ok(gate(report).includes('Invalid declared benchmark orientation.'));
  assert.ok(!gate({operations:[]}).some(message=>message.includes('orientation')));
 }
});
