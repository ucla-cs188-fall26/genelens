import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {resultLayers,RESULT_ADAPTERS,resultPresentation,ANALYSIS_ANCHOR_SCHEMA} from '../shared/result-layers.js';
import {tools} from '../shared/examples.js';
import {researchProjects} from '../shared/research-examples.js';
const state={genome:'custom',chrom:'construct',start:100,sequence:'AAAACCCCGGGGTTTT'};
async function record(module,result){return {result,manifest:finishAnalysisRun(await createAnalysisRun({module,input:{sequence:state.sequence},state,workspaceId:'test'}))};}
test('typed primer layer includes verified oriented sites and amplicon, never stale/example positions',async()=>{
  const run=await record('primer',{selected:[{id:'p0',start:0,end:16,forward:'AAAA',reverse:'AAAA'}]});
  const [layer]=resultLayers(run,state);
  assert.equal(layer.features.length,3);
  assert.deepEqual(layer.features.map(f=>[f.start,f.end,f.strand]),[[100,116,'.'],[100,104,'+'],[112,116,'-']]);
  assert.equal(resultLayers(run,{...state,sequence:'C'+state.sequence.slice(1)}).length,0);
  run.result.selected[0].reverse='CCCC';
  assert.equal(resultLayers(run,state).length,0);
});
test('motif result layers retain all valid records and bind the inspected run identity',async()=>{
  const hits=Array.from({length:500},()=>({start:0,end:4,strand:'+',sequence:'AAAA'}));
  const run=await record('motif',{pattern:'AAAA',hits});
  const [layer]=resultLayers(run,state);
  assert.equal(layer.features.length,500);
  assert.equal(layer.runId,run.manifest.id);
  assert.equal(resultLayers({...run,manifest:{...run.manifest,inputs:{sequence:'TTTT'}}},state).length,0);
});

test('every registered tool has an explicit spatial/proposal/nonspatial classification',()=>{
  assert.deepEqual(Object.keys(RESULT_ADAPTERS).sort(),[...tools,...researchProjects].map(([id])=>id).sort());
  for(const module of ['metabolic','sequencing','haplotype','breeding','ancestry'])assert.equal(resultPresentation(module).spatial,false);
  assert.equal(resultPresentation('nanopore').adapter,'separate-synthetic-coordinate-space');
});

test('all four guide adapters use explicit oriented intervals and verify actual sequence/PAM',async()=>{
  const source={...state,sequence:'A'.repeat(20)+'AGG'+'CCT'+'T'.repeat(20)};
  for(const module of ['crispr','minimal-guides','multiplex-crispr','population-crispr']){
    const manifest=finishAnalysisRun(await createAnalysisRun({module,input:{candidates:[]},state:source}));
    const selected=[{id:'plus',chrom:source.chrom,strand:'+',sequence:'A'.repeat(20),pam:'AGG',guideInterval:{start:100,end:120},pamInterval:{start:120,end:123}},{id:'minus',chrom:source.chrom,strand:'-',sequence:'A'.repeat(20),pam:'AGG',guideInterval:{start:126,end:146},pamInterval:{start:123,end:126}}];
    const [layer]=resultLayers({manifest,result:{selected}},source);
    assert.deepEqual(layer.features.map(item=>[item.start,item.end,item.strand]),[[100,120,'+'],[120,123,'+'],[126,146,'-'],[123,126,'-']]);
    assert.equal(resultLayers({manifest,result:{selected,feasible:false}},source).length,0);
    assert.equal(resultLayers({manifest,result:{selected}}, {...source,sequence:'C'+source.sequence.slice(1)}).length,0);
    assert.equal(resultLayers({manifest,result:{selected:[{...selected[0],guideInterval:null}]}},source).length,0);
  }
});

test('identifier-only scenarios invent no coordinates; selected declared anchors retain original identity',async()=>{
  const source={...state,reference:state.sequence};
  const anchor={assembly:state.genome,contig:state.chrom,start0:100,end0:104,coordinateDomain:'reference',revision:'source-v1'};
  for(const [module,input,result] of [
    ['knockout',{genes:[{id:'g',anchor}]},{selected:['g']}],
    ['variant-panel',{snps:[{id:'g',anchor}]},{selected:[{id:'g'}]}],
    ['regulatory',{nodes:[{id:'g',anchor}]},{interventions:[{node:'g',step:1,value:0}]}],
    ['rare',{cases:[{id:'g',anchor}]},{}],
    ['tissue',{patient:{candidate_genes:[{gene:'g',anchor}]}},{}],
  ]){
    const manifest=finishAnalysisRun(await createAnalysisRun({module,input,scope:'scenario'}));
    const layers=resultLayers({manifest,result},source);assert.equal(layers[0].features[0].anchor.revision,'source-v1');
    assert.equal(resultLayers({manifest,result},{...source,chrom:'other'}).length,0);
    const noAnchors=structuredClone(manifest);delete (noAnchors.inputs.genes||noAnchors.inputs.snps||noAnchors.inputs.nodes||noAnchors.inputs.cases||noAnchors.inputs.patient.candidate_genes)[0].anchor;
    assert.equal(resultLayers({manifest:noAnchors,result},source).length,0);
  }
});

test('5-prime PAM works on both strands; explicit schema retains absolute display coordinates',async()=>{
  for(const strand of ['+','-']){
    const source={...state,sequence:strand==='+'?'TTTA'+'C'.repeat(20):'G'.repeat(20)+'TAAA'};
    const guide={id:'cas12',chrom:state.chrom,strand,sequence:'C'.repeat(20),pam:'TTTA',guideInterval:strand==='+'?{start:104,end:124}:{start:100,end:120},pamInterval:strand==='+'?{start:100,end:104}:{start:120,end:124}};
    const manifest=finishAnalysisRun(await createAnalysisRun({module:'crispr',input:{candidates:[guide]},state:source}));
    assert.equal(resultLayers({manifest,result:{selected:[guide]}},source)[0].features.length,2);
  }
  const source={...state,reference:state.sequence,sequenceRevision:{id:'r1'}};
  const anchor={schema:ANALYSIS_ANCHOR_SCHEMA,assembly:state.genome,contig:state.chrom,coordinateDomain:'project',revision:'r1',start0:100,end0:104};
  const manifest=finishAnalysisRun(await createAnalysisRun({module:'knockout',input:{genes:[{id:'g',anchor}]},scope:'scenario'}));
  assert.equal(resultLayers({manifest,result:{selected:['g']}},source)[0].features[0].start,100);
  const local=structuredClone(manifest);Object.assign(local.inputs.genes[0].anchor,{start0:0,end0:4});
  assert.equal(resultLayers({manifest:local,result:{selected:['g']}},source).length,0);
  local.inputs.genes[0].anchor={...anchor,schema:'canonical-project-local'};
  assert.equal(resultLayers({manifest:local,result:{selected:['g']}},source).length,0);
});
