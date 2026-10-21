import test from 'node:test';
import assert from 'node:assert/strict';
import {attributeReactRenderWindows} from './react-profiler-attribution.mjs';

function fixture(){
  const operations=['Studio','Immersive'].flatMap(layout=>['key','click'].flatMap(kind=>Array.from({length:10},(_,i)=>({id:`${layout}-${kind}-${i}`,layout,kind:kind==='key'?'keyboard-substitution':'dock-toggle',visibleVerified:true,events:[{name:kind==='key'?'keydown':'click',trusted:true}]}))));
  operations.forEach((op,i)=>{op.began=100+i*100;op.events[0].startTime=op.began+10;op.verifiedAt=op.began+50;});
  const record=(id,phase,startTime,commitTime)=>({id,phase,startTime,commitTime,actualDuration:3,baseDuration:8});
  const records=[record('App','mount',1,20),record('Editor.dock','mount',2,20),record('App','update',115,140),record('Editor.dock','update',120,140)];
  return {snapshot:{schema:'biolens-react-render-profile/1',buildMode:'react-render-profile-v1',diagnosticOnly:true,acceptanceEligible:false,limit:2048,dropped:0,invalid:0,complete:true,canvasInternals:'unmeasured',durations:'inclusive-overlapping-render-only',records},observation:{instrumented:true,reactRenderInstrumentation:{enabled:true,targetCertification:false},scientific:0,errors:[],unexpected:[],protocolFailures:[],scope:{bases:100000,genes:400,signals:2000,profiles:5},operations},record};
}

test('retains startup and nested inclusive rows without summing their durations',()=>{
  const {snapshot,observation}=fixture(),before=structuredClone({snapshot,observation});
  const result=attributeReactRenderWindows(snapshot,observation);
  assert.deepEqual(result.rows.map(row=>row.classification),['outside-operation-windows','outside-operation-windows','within-operation-window','within-operation-window']);
  assert.deepEqual(result.rows.slice(2).map(row=>row.operationId),['Studio-key-0','Studio-key-0']);
  assert.equal(result.rows[2].actualDuration,3);assert.equal(result.rows[3].actualDuration,3);
  assert.equal(result.acceptanceEligible,false);assert.equal(result.recordCount,4);
  assert.deepEqual({snapshot,observation},before);assert.ok(!('totalDuration' in result));
});

test('cross-window, exact edge contacts and native-event straddles are not clipped',()=>{
  const {snapshot,observation,record}=fixture();
  snapshot.records.push(record('AutomaticAnalysis','update',145,220),record('App','update',150,150),record('App','update',105,115));
  const rows=attributeReactRenderWindows(snapshot,observation).rows;
  assert.deepEqual(rows[4].candidateOperationIds,['Studio-key-0','Studio-key-1']);
  assert.equal(rows[4].operationId,null);assert.equal(rows[4].actualDuration,3);
  assert.equal(rows[5].classification,'overlap-or-boundary');
  assert.equal(rows[6].nativeRelation,'spans-or-touches-native-event');
});

test('rejects overflow, malformed or payload-bearing snapshots and missing callbacks',()=>{
  for(const mutate of [s=>s.dropped=1,s=>s.invalid=1,s=>s.limit=8192,s=>s.complete=false,s=>s.records[0].actualDuration=NaN,s=>s.records[0].sequence='ACGT',s=>s.records=[],s=>s.records[0].startTime=21,s=>s.records=Array(2049).fill(s.records[0])]){
    const {snapshot,observation}=fixture();mutate(snapshot);assert.throws(()=>attributeReactRenderWindows(snapshot,observation));
  }
});

test('rejects partial/reordered/untrusted/overlapping operations and acceptance-mode confusion',()=>{
  for(const mutate of [o=>o.instrumented=false,o=>o.reactRenderInstrumentation.targetCertification=true,o=>o.operations.pop(),o=>o.operations.reverse(),o=>o.operations[0].events[0].trusted=false,o=>o.operations[0].events[0].startTime=99,o=>o.operations[1].began=140,o=>o.errors.push('failed'),o=>o.scope.bases=400]){
    const {snapshot,observation}=fixture();mutate(observation);assert.throws(()=>attributeReactRenderWindows(snapshot,observation));
  }
});
