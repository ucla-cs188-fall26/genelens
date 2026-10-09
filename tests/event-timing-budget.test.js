import test from 'node:test';
import assert from 'node:assert/strict';
import {eventTimingBudgetFailures,extractEventTimingReports} from '../problems/v4/check-event-timing-budget.mjs';

function fixture(){return {calibrationBefore:{delivered:true},calibrationAfter:{delivered:true},scientific:0,errors:[],unexpected:[],operations:['Studio','Immersive'].flatMap(layout=>['keyboard-substitution','dock-toggle'].flatMap(kind=>Array.from({length:10},()=>({layout,kind,status:'observed',visibleVerified:true,events:[{trusted:true}],entries:[{duration:40}],duration:40}))))};}
test('budget accepts complete under-target observations without claiming broad certification',()=>assert.deepEqual(eventTimingBudgetFailures(fixture()),[]));
test('budget fails missed or quantization-overlapping targets regardless of summary verdict',()=>{
  for(const duration of [48,88,152]){const report=fixture();report.operations[0].duration=duration;report.operations[0].entries[0].duration=duration;report.reports=[{verdict:'met'}];assert.match(eventTimingBudgetFailures(report).join('\n'),/does not establish <50ms/);}
});
test('missing, censored, untrusted, invalid and instrumented evidence cannot pass',()=>{
  for(const mutate of [r=>r.operations.pop(),r=>r.operations[0].status='censored-candidate',r=>r.operations[0].events[0].trusted=false,r=>r.operations[0].duration=null,r=>r.operations[0].entries=[],r=>r.calibrationAfter.delivered=false,r=>r.cpuInstrumentation={enabled:true},r=>r.errors.push('failure')]){const report=fixture();mutate(report);assert.ok(eventTimingBudgetFailures(report).length);}
});
test('extracts all observations, never silently choosing the fastest retry',()=>{
  const first=fixture(),second=fixture();second.operations[0].duration=88;second.operations[0].entries[0].duration=88;
  const reports=extractEventTimingReports({suites:[{specs:[{tests:[{results:[{stdout:[{text:'AUT42_EVENT_TIMING '+JSON.stringify(first)+'\n'}]},{stdout:[{text:'AUT42_EVENT_TIMING '+JSON.stringify(second)+'\n'}]}]}]}]}]});
  assert.equal(reports.length,2);assert.equal(eventTimingBudgetFailures(reports[0]).length,0);assert.ok(eventTimingBudgetFailures(reports[1]).length);
  assert.deepEqual(extractEventTimingReports({suites:[]}),[]);
});

test('fast timeline and commit diagnostics cannot be mistaken for acceptance runs',()=>{
  for(const field of ['cpuInstrumentation','timelineInstrumentation','commitInstrumentation']){
    const report=fixture();report[field]={enabled:true,targetCertification:false};
    assert.match(eventTimingBudgetFailures(report).join('\n'),/instrumented timing is diagnostic/);
    report[field].enabled=false;
    assert.deepEqual(eventTimingBudgetFailures(report),[]);
  }
});
