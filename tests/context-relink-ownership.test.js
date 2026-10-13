import test from 'node:test';
import assert from 'node:assert/strict';
import {contextRelinkOwnership,analysisContextFields,mergeLinkedDraft,editedInputOwnership} from '../shared/analysis-binding.js';
test('using open sequence changes only context fields and retains manually supplied motif parameters',()=>{
  const previous='{ "sequence":"OLD", "pattern":"AAA", "maxMismatches":1, "threshold":4 }',ownership=editedInputOwnership('{}',previous,{}),released=contextRelinkOwnership(ownership,['sequence']),result=mergeLinkedDraft(previous,{sequence:'ACGT'},released);
  assert.deepEqual(result.values,{sequence:'ACGT',pattern:'AAA',maxMismatches:1,threshold:4});assert.equal(result.ownership.sequence,'linked');for(const key of ['pattern','maxMismatches','threshold'])assert.equal(result.ownership[key],'user-supplied');assert.equal(ownership.sequence,'user-supplied');
});
test('guide, primer and codon context relinks preserve independent constraints and supplied cohorts',()=>{
  for(const [input,fields,derived] of [
    [{targets:['old'],candidates:['old'],budget:7,individuals:[{id:'declared',sequence:'T'}]},['targets','candidates'],{targets:['new'],candidates:['new']}],
    [{sequence:'OLD',targets:['old'],candidates:['old'],length:17,tmMin:41,pools:3},['sequence','targets','candidates'],{sequence:'ACGT',targets:['new'],candidates:[]}],
    [{sequence:'OLD',protein:'OLD',geneticCode:2,gcMin:.3,avoidMotifs:['AAA']},['sequence','protein'],{sequence:'ATG',protein:'M'}],
  ]){
    const text=JSON.stringify(input),owner=editedInputOwnership('{}',text,{}),released=contextRelinkOwnership(owner,fields),merged=mergeLinkedDraft(text,derived,released);
    for(const key of Object.keys(input))assert.deepEqual(merged.values[key],fields.includes(key)?derived[key]:input[key]);
    for(const key of Object.keys(input))assert.equal(merged.ownership[key],fields.includes(key)?'linked':'user-supplied');
  }
});
test('scoped context command refuses pinned imported datasets without dropping omissions or ownership',()=>{
  const ownership={$dataset:'user-supplied',pattern:'user-supplied'},original=structuredClone(ownership);assert.throws(()=>contextRelinkOwnership(ownership,['sequence']),/Imported dataset is pinned/);assert.deepEqual(ownership,original);assert.equal(mergeLinkedDraft('{"pattern":"AAA"}',{sequence:'ACGT'},ownership).text,'{"pattern":"AAA"}');
});
test('deliberate dataset relink releases context fields and omissions but retains noncontext overrides',()=>{
  const ownership={$dataset:'user-supplied',sequence:'user-supplied',pattern:'user-supplied',temperature:'user-supplied'},released=contextRelinkOwnership(ownership,analysisContextFields('motif'),{unpinDataset:true});
  assert.deepEqual(released,{pattern:'user-supplied',temperature:'user-supplied'});const merged=mergeLinkedDraft('{"pattern":"AAA","temperature":37}',{sequence:'ACGT',pattern:'CC'},released);assert.deepEqual(merged.values,{pattern:'AAA',temperature:37,sequence:'ACGT'});assert.equal(merged.ownership.pattern,'user-supplied');assert.equal(merged.ownership.sequence,'linked');
  assert.deepEqual(analysisContextFields('population-crispr'),['targets','candidates','populationGuideContext']);assert.deepEqual(analysisContextFields('codon'),['sequence','protein','codonSourceContext']);assert.deepEqual(analysisContextFields('primer'),['sequence','targets','candidates']);assert.deepEqual(analysisContextFields('ancestry'),[]);
  const populationOwnership={$dataset:'user-supplied',targets:'user-supplied',candidates:'user-supplied',populationGuideContext:'user-supplied',individuals:'user-supplied',minEfficiency:'user-supplied'};
  const populationReleased=contextRelinkOwnership(populationOwnership,analysisContextFields('population-crispr'),{unpinDataset:true});
  assert.deepEqual(populationReleased,{individuals:'user-supplied',minEfficiency:'user-supplied'});
  const cohort=[{id:'declared',compatibility:{old:true}}],derived={targets:['new'],candidates:[{id:'new'}],populationGuideContext:{assembly:'hg38',contig:'chr1',start:100}};
  const population=mergeLinkedDraft(JSON.stringify({targets:['old'],candidates:[{id:'old'}],populationGuideContext:{assembly:'hg19'},individuals:cohort,minEfficiency:.8}),derived,populationReleased);
  assert.deepEqual(population.values,{...derived,individuals:cohort,minEfficiency:.8});
  assert.equal(population.ownership.populationGuideContext,'linked');assert.deepEqual(populationOwnership.$dataset,'user-supplied');
});
