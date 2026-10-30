import test from 'node:test';
import assert from 'node:assert/strict';
import {automaticMotifStatus} from '../src/automatic-motif-status.js';
import {initialState,applyAction} from '../shared/model.js';
import {MOTIF_COLLECTIONS,runAutomaticAnalysis} from '../shared/automatic-analysis.js';
const settings={motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false},collection=MOTIF_COLLECTIONS.find(value=>value.id===settings.collection);
function actual(sequence){const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'status-fixture',start:100,sequence,source:'SIMULATED',tracks:[]}});return runAutomaticAnalysis({state,settings,owner:'status-fixture'});}
const show=(analysis,patch={})=>automaticMotifStatus({analysis,settings,collection,enabled:true,...patch});
test('counts come from original computed output and zero requires evaluated windows',()=>{
 for(const sequence of ['GAATTC'+'C'.repeat(54),'C'.repeat(60),'N'.repeat(60)]){
  const result=actual(sequence),raw=JSON.stringify(result),status=show({status:'ready',result});assert.equal(status.inspectable,true);
  if(result.motifs.total>0)assert.match(status.message,new RegExp(result.motifs.total+' model/position predictions'));
  else if(result.motifs.coverage.evaluated>0)assert.match(status.message,/0 model\/position predictions in evaluated windows/);
  else{assert.match(status.message,/absence is unresolved/);assert.doesNotMatch(status.message,/0 model\/position predictions/);}
  assert.equal(JSON.stringify(result),raw,'formatter never changes original result/export');
 }
});
test('pending, off, pause, compatibility, stale and error never promote retained counts',()=>{
 const result=actual('GAATTC'+'C'.repeat(54));
 for(const [analysis,patch,expected]of [
  [{status:'pending',result},{},/pending/],
  [{status:'ready',result},{settings:{...settings,motifs:false}},/off/],
  [{status:'ready',result},{settings:{...settings,paused:true}},/paused/],
  [{status:'ready',result},{collection:null},/choose a compatible collection/],
  [{status:'loading profile collection',result},{},/loading/],
  [{status:'failed',result,error:'Original failure'},{},/failed/],
  [{status:'ready',result:{...result,layerStates:{motifs:{status:'paused-stale'}}}},{},/paused; retained output is stale/],
  [{status:'ready',result:{...result,layerStates:{motifs:{status:'stale'}}}},{},/stale/],
  [{status:'ready',result},{enabled:false},/unavailable/],
 ]){const status=show(analysis,patch);assert.match(status.message,expected);assert.equal(status.inspectable,false);assert.doesNotMatch(status.message,/\d+ model\/position predictions/);}
});
test('capped or unknown totals stay non-exhaustive and a one-time ready result can retain paused refresh',()=>{
 const original=actual('GAATTC'+'C'.repeat(54));
 for(const layer of [{...original.motifs,capped:true},{...original.motifs,total:null}]){
  const status=show({status:'ready',result:{...original,motifs:layer}});assert.equal(status.inspectable,true);assert.match(status.message,/listed model\/position predictions/);assert.match(status.message,/non-exhaustive output; total not established/);
 }
 const status=show({status:'ready',result:{...original,layerStates:{motifs:{status:'ready',paused:true}}}},{settings:{...settings,layers:{motifs:{paused:true}}}});assert.equal(status.inspectable,true);assert.match(status.message,/automatic refresh is paused/);assert.match(status.message,/model\/position predictions/);
});
