import test from 'node:test';
import assert from 'node:assert/strict';
import {bindSelectionOnlyResult,selectionOnlyInputs} from '../shared/selection-only-binding.js';
import {bindLocalResult} from '../shared/automatic-analysis.js';
import {createLatestOnlyController} from '../shared/latest-only-controller.js';
function fixture(){
  const input={owner:'A',domain:'project',state:{sequence:'ACGT',reference:'ACGT',genome:'custom',chrom:'a',start:0,sourceVersion:'v1',sequenceRevision:{id:'r1',segments:[]}},range:{start:0,end:1},settings:{motifs:true,orfs:true,layers:{}},coverage:{start:0,end:4,halo:{partial:false}}};
  const source={sequence:'ACGT',revision:'r1',domain:'project'},layerStates=Object.fromEntries(['motifs','orfs','transcripts','guides','primers'].map(layer=>[layer,{status:'ready',paused:false,currentFor:source,computedFor:source}]));
  const result={owner:'A',source,summary:{length:4},selection:{range:input.range},motifs:{hits:[]},orfs:{candidates:[]},transcript:{protein:'X'},guides:{candidates:[1]},primers:{candidates:[2]},layerStates};
  return {input,completed:{key:'old',refreshNonce:0,dispatchedInput:input,result},next:{...input,state:{...input.state},range:{start:1,end:3},coverage:structuredClone(input.coverage)}};
}
test('range-only presentation retains exact independent payloads, never old selection or dependent results',()=>{
  const {completed,next}=fixture(),before=structuredClone(completed),result=bindSelectionOnlyResult(completed,next);
  for(const field of ['motifs','orfs','transcript','summary','source'])assert.equal(result[field],completed.result[field]);
  for(const field of ['selection','guides','primers'])assert.equal(result[field],undefined);
  assert.equal(result.layerStates.guides.status,'pending');assert.deepEqual(result.presentation.selection,{status:'pending',range:next.range});
  assert.equal(result.layerStates.guides.dependencyKey,null);assert.deepEqual(result.layerStates.guides.requestedRange,next.range);
  assert.equal(JSON.parse(JSON.stringify(result)).presentation.status,'partial-pending');assert.deepEqual(completed,before);
  assert.equal(bindLocalResult(completed,next,'old'),completed.result);
});
test('all non-range input identities reject reuse including equal-looking new mapping and execution controls',()=>{
  const {completed,next}=fixture();
  for(const patch of [{owner:'B'},{domain:'reference'},{settings:{...next.settings}},{transcript:{}},{coverage:{...next.coverage,end:5}}])assert.equal(bindSelectionOnlyResult(completed,{...next,...patch}),null);
  for(const patch of [{sequence:'AAAA'},{reference:'AAAA'},{genome:'hg38'},{chrom:'b'},{start:1},{sourceVersion:'v2'},{sequenceRevision:{...next.state.sequenceRevision}},{draftMappingUnknown:true},{analysisHalo:{}}])assert.equal(bindSelectionOnlyResult(completed,{...next,state:{...next.state,...patch}}),null);
  assert.equal(bindSelectionOnlyResult({...completed,error:'failed'},next),null);
  assert.equal(bindSelectionOnlyResult({...completed,dispatchedInput:null},next),null);
  assert.equal(bindSelectionOnlyResult(completed,next,1),null);
  assert.equal(selectionOnlyInputs(completed.dispatchedInput,completed.dispatchedInput),false);
});
test('paused, failed and unavailable independent layers cannot be revived',()=>{
  const {completed,next}=fixture();completed.result.layerStates.motifs.paused=true;completed.result.layerStates.orfs.status='failed';completed.result.layerStates.transcripts.status='unresolved';
  assert.equal(bindSelectionOnlyResult(completed,next),null);
});
test('partial inspection retains frozen original snapshots without putting them into active fields',()=>{
  const {completed,next}=fixture();completed.result.layerStates.orfs={status:'paused-stale',paused:true,dependencyKey:'old-orfs'};
  completed.result.layerStates.guides.dependencyKey='old-guides';
  completed.result.frozenLayers={orfs:{source:{revision:'old'},result:{candidates:[1]},status:'stale'}};
  const result=bindSelectionOnlyResult(completed,next);
  assert.equal(result.frozenLayers,completed.result.frozenLayers);assert.equal(result.orfs,undefined);
  assert.equal(result.layerStates.orfs.status,'paused-stale');assert.equal(result.layerStates.guides.previousDependencyKey,'old-guides');
});
test('range-sensitive paused and failed states disclose new-range staleness without rewriting original snapshots',()=>{
  const {completed,next}=fixture();
  completed.result.layerStates.guides={status:'paused-current',paused:true,dependencyKey:'guide-old'};
  completed.result.layerStates.primers={status:'failed',paused:false,dependencyKey:'primer-old'};
  completed.result.frozenLayers={guides:{status:'paused-current',dependencyKey:'guide-old',source:{revision:'r1'},result:{candidates:[1]}},primers:{status:'stale',dependencyKey:'primer-old',result:{candidates:[2]}},orfs:{status:'paused-current',result:{candidates:[]}}};
  const before=structuredClone(completed),result=bindSelectionOnlyResult(completed,next);
  assert.equal(result.layerStates.guides.status,'paused-stale');assert.equal(result.layerStates.guides.previousStatus,'paused-current');
  assert.equal(result.layerStates.primers.status,'pending');assert.equal(result.layerStates.primers.previousStatus,'failed');
  for(const layer of ['guides','primers']){
    assert.equal(result[layer],undefined);assert.equal(result.layerStates[layer].dependencyKey,null);
    assert.equal(result.layerStates[layer].previousDependencyKey,completed.result.layerStates[layer].dependencyKey);
    assert.deepEqual(result.layerStates[layer].requestedRange,next.range);
    assert.equal(result.frozenLayers[layer].status,'stale');assert.equal(result.frozenLayers[layer].result,completed.result.frozenLayers[layer].result);
    assert.equal(result.frozenLayers[layer].dependencyKey,completed.result.frozenLayers[layer].dependencyKey);
  }
  assert.equal(result.frozenLayers.orfs,completed.result.frozenLayers.orfs);assert.deepEqual(completed,before);
});
test('locally dispatched input follows accepted completion, not worker-echoed input or stale queued task',()=>{
  let dispatched,accepted;const queue=createLatestOnlyController({send:task=>{dispatched={id:task.id,input:task.input};},publish:message=>{accepted={...message,dispatchedInput:dispatched?.id===message.id?dispatched.input:null};}});
  const first={owner:'A'},second={owner:'B'};
  const a=queue.submit({key:'a',input:first}),b=queue.submit({key:'b',input:second});
  queue.complete({id:a,key:'a',input:{owner:'forged'}});assert.equal(accepted,undefined);
  queue.complete({id:b,key:'b',dispatchedInput:{owner:'forged'}});assert.equal(accepted.dispatchedInput,second);
  queue.dispose();queue.complete({id:b,key:'b'});assert.equal(accepted.dispatchedInput,second);
});
