import test from 'node:test';
import assert from 'node:assert/strict';
import {associateSceneCallWindows} from './scene-call-attribution.mjs';
function fixture(){
  const snapshot={schema:'biolens-scene-call-profile/1',buildMode:'scene-call-profile-v1',diagnosticOnly:true,acceptanceEligible:false,limit:2048,dropped:0,invalid:0,pending:0,complete:true,scope:'Synchronous invocation/body elapsed; gl.render includes driver CPU, not GPU completion, reconciler, DOM layout, paint or exclusive CPU',records:['BasePairs.matrix-bounds','BasePairs.bond-colors','BasePairs.glyphs','WebGLRenderer.render'].map((label,index)=>({label,startTime:index*2+1,endTime:index*2+2}))};
  const operations=['Studio','Immersive'].flatMap(layout=>['key','click'].flatMap(kind=>Array.from({length:10},(_,index)=>({id:`${layout}-${kind}-${index}`,layout,kind:kind==='key'?'keyboard-substitution':'dock-toggle',visibleVerified:true,events:[{name:kind==='key'?'keydown':'click',trusted:true}]}))));
  operations.forEach((op,index)=>{op.began=100+index*20;op.verifiedAt=op.began+10;op.events[0].startTime=op.began+3;});
  return {snapshot,observation:{instrumented:true,sceneCallInstrumentation:{enabled:true,targetCertification:false},scientific:0,errors:[],unexpected:[],protocolFailures:[],scope:{bases:100000,genes:400,signals:2000,profiles:5},operations}};
}
test('all startup, nested completion-order, interior, crossing and edge records retained without mutation',()=>{
  const {snapshot,observation}=fixture();
  snapshot.records.push({label:'WebGLRenderer.render',startTime:104,endTime:106},{label:'BasePairs.glyphs',startTime:102,endTime:108},{label:'WebGLRenderer.render',startTime:110,endTime:110},{label:'WebGLRenderer.render',startTime:109,endTime:121},{label:'WebGLRenderer.render',startTime:111,endTime:119});
  const original=structuredClone({snapshot,observation}),result=associateSceneCallWindows(snapshot,observation);
  assert.deepEqual({snapshot,observation},original);assert.equal(result.recordCount,9);
  assert.deepEqual(result.rows.slice(0,4).map(row=>row.classification),Array(4).fill('outside-operation-windows'));
  assert.equal(result.rows[4].operationId,'Studio-key-0');assert.equal(result.rows[4].nativeRelation,'after-native-event');
  assert.equal(result.rows[5].nativeRelation,'spans-or-touches-native-event');
  assert.equal(result.rows[6].classification,'overlap-or-boundary');assert.deepEqual(result.rows[7].candidateOperationIds,['Studio-key-0','Studio-key-1']);
  assert.equal(result.rows[8].classification,'outside-operation-windows');assert.equal(result.acceptanceEligible,false);
});
test('incomplete, pending, capped, malformed and wrong-mode snapshots rejected',()=>{
  for(const patch of [{pending:1},{dropped:1},{invalid:1},{complete:false},{limit:4096},{schema:'wrong'},{acceptanceEligible:true}]){
    const {snapshot,observation}=fixture();assert.throws(()=>associateSceneCallWindows({...snapshot,...patch},observation));
  }
  for(const record of [{label:'unknown',startTime:1,endTime:2},{label:'WebGLRenderer.render',startTime:3,endTime:2},{label:'WebGLRenderer.render',startTime:NaN,endTime:2}]){
    const {snapshot,observation}=fixture();snapshot.records.push(record);assert.throws(()=>associateSceneCallWindows(snapshot,observation));
  }
});
test('missing label and changed original operation order, trust, windows or scope rejected',()=>{
  const mutations=[f=>f.snapshot.records.pop(),f=>f.observation.operations.reverse(),f=>f.observation.operations[0].events[0].trusted=false,f=>f.observation.operations[1].began=101,f=>f.observation.scope.bases=400,f=>f.observation.instrumented=false,f=>f.observation.scientific=1];
  for(const mutate of mutations){const f=fixture();mutate(f);assert.throws(()=>associateSceneCallWindows(f.snapshot,f.observation));}
});
test('canonical sceneCallInstrumentation required; similar synthetic field is not accepted',()=>{
  const {snapshot,observation}=fixture();observation.sceneInstrumentation=observation.sceneCallInstrumentation;delete observation.sceneCallInstrumentation;
  assert.throws(()=>associateSceneCallWindows(snapshot,observation));
});
