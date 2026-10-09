import test from 'node:test';
import assert from 'node:assert/strict';
import {bindLocalResult,localDependencyKey,runAutomaticAnalysis} from '../shared/automatic-analysis.js';
const state={sequence:'ATGAAATAA',reference:'ATGAAATAA',genome:'custom',chrom:'construct',start:0,sequenceRevision:{id:'draft-1',segments:[{id:'base',offset:0,length:9,referenceStart:0}]},draftMappingUnknown:false};
const input={state,owner:'a',domain:'project',settings:{motifs:true,collection:'restriction-v1'},transcript:{id:'tx',strand:'+',cdsStart:0,cdsEnd:9,geneticCode:1,exons:[{start:0,end:9}]}};
test('draft acknowledgment reuses values but explicitly rebinds every current revision provenance',()=>{
  const completed={key:localDependencyKey(input),result:runAutomaticAnalysis(input)};
  const acknowledged={...input,state:{...state,draftMappingUnknown:undefined,sequenceRevision:{...state.sequenceRevision,id:'committed-99'}}};
  assert.equal(localDependencyKey(acknowledged),completed.key);
  const rebound=bindLocalResult(completed,acknowledged);
  assert.equal(rebound.source.revision,'committed-99');assert.equal(rebound.transcript.revision,'committed-99');assert.equal(rebound.transcript.origin.revision,'committed-99');assert.equal(rebound.consequences.current.origin.revision,'committed-99');assert.equal(rebound.consequences.current.revision,'committed-99');
  assert.equal(rebound.transcript.residues,completed.result.transcript.residues);assert.equal(rebound.motifs,completed.result.motifs);assert.equal(rebound.consequences.baseline,completed.result.consequences.baseline);assert.equal(completed.result.source.revision,'draft-1');
  for(const isoform of rebound.isoforms||[]){assert.equal(isoform.context.origin.revision,'committed-99');if(isoform.consequences?.current)assert.equal(isoform.consequences.current.origin.revision,'committed-99');}
});
test('unknown mapping, owner, locus, baseline, source identity, and sequence changes forbid rebinding',()=>{
  const completed={key:localDependencyKey(input),result:runAutomaticAnalysis(input)};
  for(const change of [{owner:'other'},{state:{...state,draftMappingUnknown:true}},{state:{...state,chrom:'other'}},{state:{...state,reference:'ATGACATAA'}},{state:{...state,sequence:'ATGACATAA'}},{state:{...state,sequenceRevision:{...state.sequenceRevision,segments:[{id:'inserted-other',offset:0,length:9,referenceStart:null}]}}}])assert.equal(bindLocalResult(completed,{...input,...change}),null);
  assert.equal(bindLocalResult({key:completed.key,error:'failed'},input),null);
});
test('unchanged revision keeps stable result identity across presentation-only renders',()=>{
  const completed={key:localDependencyKey(input),result:runAutomaticAnalysis(input)};assert.equal(bindLocalResult(completed,{...input,state:{...state,view:{center:99}}}),completed.result);
});
