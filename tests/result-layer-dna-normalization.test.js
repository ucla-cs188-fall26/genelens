import test from 'node:test';import assert from 'node:assert/strict';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {resultLayers} from '../shared/result-layers.js';
import {verifiedOptimizationSource} from '../shared/optimization-source.js';
import {guidesMatchWorkspace,motifMatchesWorkspace} from '../src/annotation-provenance.js';
import {optimize,motifs} from '../server/optimization.js';
import {reverseComplement} from '../shared/model.js';
import {examples} from '../shared/examples.js';
const source=sequence=>({genome:'custom',chrom:'declared-fixture',start:100,sequence,reference:sequence});
async function record(module,input,state,result){return {result,manifest:finishAnalysisRun(await createAnalysisRun({module,input,state,scope:'sequence'}))};}
test('actual lowercase motif solver/source/manual handoffs agree on both strands without rewriting raw data',async()=>{
 const state=source('ACGTTACG'),input={sequence:state.sequence.toLowerCase(),pattern:'ACG'},result=motifs(input),run=await record('motif',input,state,result),before=JSON.stringify(run);
 assert.equal(verifiedOptimizationSource('motif',input,state),true);assert.equal(motifMatchesWorkspace(input,state,state),true);assert.ok(result.hits.some(hit=>hit.strand==='-'));assert.ok(result.hits.some(hit=>hit.strand==='+'));
 assert.equal(resultLayers(run,state)[0].features.length,result.hits.length);assert.equal(JSON.stringify(run),before);assert.equal(run.manifest.inputs.sequence,input.sequence);
 for(const sequence of [null,123,{},undefined,' ACGTTACG','ACGTTACG\n','ACGUUACG','TTTTTTTT'])assert.deepEqual(resultLayers({...run,manifest:{...run.manifest,inputs:{...run.manifest.inputs,sequence}}},state),[]);
 const ambiguous=source('ACGNACG');const ambInput={sequence:'acgnacg',pattern:'ACG'},ambRun=await record('motif',ambInput,ambiguous,motifs(ambInput));assert.equal(resultLayers(ambRun,ambiguous)[0].features.length,ambRun.result.hits.length);
});
test('actual selected manual lowercase guides retain automatic oriented geometry and manual guard coherence',async()=>{
 const word='ACGTACGTACGTACGTACGT',state=source(word+'AGG'+'TTT'+reverseComplement(word+'AGG'));
 const guides=[{id:'plus',chrom:state.chrom,position:100,strand:'+',sequence:word.toLowerCase(),pam:'agg',guideInterval:{start:100,end:120},pamInterval:{start:120,end:123},targets:['plus'],gc:.5,offTarget:0,efficiency:.8},{id:'minus',chrom:state.chrom,position:126,strand:'-',sequence:word.toLowerCase(),pam:'agg',guideInterval:{start:129,end:149},pamInterval:{start:126,end:129},targets:['minus'],gc:.5,offTarget:0,efficiency:.8}];
 for(const module of ['crispr','minimal-guides','multiplex-crispr']){
  const input={candidates:guides,targets:['plus','minus'],spacing:0,maxGuides:2},beforeInput=JSON.stringify(input),result=await optimize(module,input),run=await record(module,input,state,result),beforeRun=JSON.stringify(run);
  assert.equal(result.feasible,true);assert.equal(result.selected.length,2);assert.equal(verifiedOptimizationSource(module,input,state),true);assert.equal(guidesMatchWorkspace(result.selected,state,state),true);assert.equal(resultLayers(run,state)[0].features.length,4);assert.equal(JSON.stringify(input),beforeInput);assert.equal(JSON.stringify(run),beforeRun);
  assert.equal(resultLayers({...run,result:{...result,selected:result.selected.map(guide=>({...guide,pam:'agg'}))}},state)[0].features.length,4);
  for(const sequence of [null,42,{},undefined,word+' ',word.replace('A','U'),'T'.repeat(20)])assert.equal(resultLayers({...run,result:{...result,selected:[{...guides[0],sequence}]}},state).length,0);
  assert.equal(resultLayers({...run,result:{...result,selected:[{...guides[0],pam:'tgg'}]}},state).length,0);assert.equal(resultLayers(run,{...state,chrom:'other'}).length,0);
 }
});
test('actual primer solvers normalize input comparison while preserving raw template and pair input',async()=>{
 const original=examples.primer.candidates[0],state=source(original.forward+'AACCGGTTAACCGGTTAACC'+reverseComplement(original.reverse)),pair={...original,start:0,end:state.sequence.length,forward:original.forward.toLowerCase(),reverse:original.reverse.toLowerCase()};
 for(const module of ['primer','multiplex-pcr']){
  const input={sequence:state.sequence.toLowerCase(),targets:original.targets,candidates:[pair],pools:1,tmTolerance:3,requireAll:true},before=JSON.stringify(input),result=await optimize(module,input),run=await record(module,input,state,result),saved=JSON.stringify(run);
  assert.equal(result.feasible,true);assert.equal(verifiedOptimizationSource(module,input,state),true);assert.equal(resultLayers(run,state)[0].features.length,3);assert.equal(JSON.stringify(input),before);assert.equal(JSON.stringify(run),saved);
  assert.equal(resultLayers({...run,result:{...result,selected:[{...result.selected[0],forward:pair.forward,reverse:pair.reverse}]}},state)[0].features.length,3);
  for(const forward of [null,42,{},undefined,pair.forward+' ',pair.forward.replace('t','u'),'A'.repeat(20)])assert.equal(resultLayers({...run,result:{...result,selected:[{...result.selected[0],forward}]}},state).length,0);
 }
});
