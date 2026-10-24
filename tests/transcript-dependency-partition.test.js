import test from 'node:test';
import assert from 'node:assert/strict';
import * as reference from '../shared/transcript-reference.js';
import {transcriptSelectionKey} from '../shared/transcript-selection.js';
import {literalTranscriptReferenceIntervals} from './helpers/transcript-reference-original.js';
const state={genome:'hg38',chrom:'chr1',start:20,reference:'ACGT'.repeat(5)},dna=start=>Array.from({length:2000},(_,i)=>'ACGT'[(i+start)%4]).join('');
const model=(id,exons,strand='+',version='v1')=>({id,genome:'hg38',chrom:'chr1',sourceVersion:version,version,strand,exons:exons.map(([start,end])=>({start,end})),cdsStart:0,cdsEnd:2000,geneticCode:1});
const models=[model('same-name',[[0,30],[35,60]]),model('same-name',[[10,25],[40,70]],'-','v2')];
function originalSegments(intervals){return intervals.map(({start,end})=>({genome:state.genome,chrom:state.chrom,start,end,sequence:dna(0).slice(start,end)}));}
test('exact chosen identity partitions all-model union without promoting other-model-only bases and reconstructs original ordered science',()=>{
 const original=reference.transcriptReferenceIntervals(models,state),before=structuredClone(models),plan=reference.transcriptDependencyPlan(models,state,{selectedModelKey:transcriptSelectionKey(models[0])});assert.deepEqual(plan.intervals,original.intervals);assert.equal(plan.totalBases,original.totalBases);assert.deepEqual(plan.parts,[{start:0,end:20,context:'transcript-tool'},{start:40,end:60,context:'transcript-tool'},{start:60,end:70,context:null}]);assert.equal(plan.selectionStatus,'selected');
 const replies=originalSegments(plan.acquisitionOrder);assert.deepEqual(reference.reconstructTranscriptDependencySegments(plan,replies),originalSegments(original.intervals));assert.deepEqual(models,before);
});
test('minus strand stop segments full-exon controls preserve literal original coverage and chosen-first acquisition order',()=>{
 const chosen=model('minus',[[5,25],[40,50]],'-');chosen.stopCodonSegments=[{start:50,end:53}];const other=model('other',[[0,20],[55,65]]);const all=[other,chosen];for(const fullExons of [false,true]){const original=reference.transcriptReferenceIntervals(all,state,{fullExons}),plan=reference.transcriptDependencyPlan(all,state,{fullExons,selectedModelKey:transcriptSelectionKey(chosen)});assert.deepEqual(plan.intervals,original.intervals);assert.equal(plan.totalBases,original.totalBases);assert.ok(plan.acquisitionOrder[0].context==='transcript-tool');assert.ok(plan.parts.some(part=>part.end===53&&part.context==='transcript-tool'));assert.deepEqual(reference.reconstructTranscriptDependencySegments(plan,originalSegments(plan.acquisitionOrder)),originalSegments(original.intervals));}
});
test('missing or ambiguous chosen identity keeps all original analysis ordinary rather than falling back to first',()=>{
 for(const [all,key,status]of [[models,undefined,'none'],[models,'missing','unavailable'],[[models[0],structuredClone(models[0])],transcriptSelectionKey(models[0]),'unavailable']]){const original=reference.transcriptReferenceIntervals(all,state),plan=reference.transcriptDependencyPlan(all,state,{selectedModelKey:key});assert.equal(plan.selectionStatus,status);assert.deepEqual(plan.intervals,original.intervals);assert.ok(plan.parts.every(part=>part.context===null));if(status==='unavailable')assert.ok(plan.reason);}
});
test('original scientific limits are unchanged and transport partition is bounded without truncation',()=>{
 const many=Array.from({length:64},(_,i)=>[100+i*10,108+i*10]),chosen=Array.from({length:64},(_,i)=>[102+i*10,106+i*10]),all=[model('all',many),model('chosen',chosen)],plan=reference.transcriptDependencyPlan(all,{...state,start:0,reference:''},{selectedModelKey:transcriptSelectionKey(all[1])});assert.equal(plan.intervals.length,64);assert.equal(plan.parts.length,192);assert.equal(plan.totalBases,512);assert.equal(plan.parts.reduce((n,part)=>n+part.end-part.start,0),512);assert.equal(plan.acquisitionOrder.filter(part=>part.context==='transcript-tool').length,64);
 const exceeded=[model('too-many',Array.from({length:65},(_,i)=>[100+i*10,105+i*10]))],original=reference.transcriptReferenceIntervals(exceeded,state),refused=reference.transcriptDependencyPlan(exceeded,state,{selectedModelKey:transcriptSelectionKey(exceeded[0])});assert.equal(refused.error,original.error);assert.deepEqual(refused.parts,[]);
});
test('reconstruction refuses missing duplicate wrong locus or altered partition replies without fabricating ready coverage',()=>{
 const plan=reference.transcriptDependencyPlan(models,state,{selectedModelKey:transcriptSelectionKey(models[0])}),valid=originalSegments(plan.acquisitionOrder);for(const bad of [valid.slice(1),[...valid,valid[0]],valid.map((value,i)=>i?value:{...value,chrom:'chr2'}),valid.map((value,i)=>i?value:{...value,sequence:value.sequence+'N'})])assert.throws(()=>reference.reconstructTranscriptDependencySegments(plan,bad));assert.deepEqual(reference.reconstructTranscriptDependencySegments(plan,valid),originalSegments(plan.intervals));
});

test('literal original differential cohort preserves exact scientific union errors and reconstructed sequence on both strands',()=>{
 for(let seed=0;seed<36;seed++)for(const fullExons of [false,true]){
  const all=Array.from({length:4},(_,m)=>{const exons=Array.from({length:5},(_,n)=>[seed+m*7+n*40,seed+m*7+n*40+12+(seed%9)]),value=model('isoform-'+m,exons,m%2?'-':'+','version-'+m);value.cdsStart=10;value.cdsEnd=170;value.stopCodonSegments=[{start:180+m,end:183+m}];return value;}),input={...state,start:25+seed,reference:'N'.repeat(seed%25)},original=literalTranscriptReferenceIntervals(all,input,{fullExons}),plan=reference.transcriptDependencyPlan(all,input,{fullExons,selectedModelKey:transcriptSelectionKey(all[seed%4])});
  assert.deepEqual(reference.transcriptReferenceIntervals(all,input,{fullExons}),original);assert.deepEqual(plan.intervals,original.intervals);assert.equal(plan.totalBases,original.totalBases);assert.ok(plan.parts.length<=192);assert.equal(plan.parts.reduce((sum,part)=>sum+part.end-part.start,0),original.totalBases);
  const replies=plan.acquisitionOrder.map(({start,end})=>({genome:input.genome,chrom:input.chrom,start,end,sequence:dna(0).slice(start,end)})),expected=original.intervals.map(({start,end})=>({genome:input.genome,chrom:input.chrom,start,end,sequence:dna(0).slice(start,end)}));assert.deepEqual(reference.reconstructTranscriptDependencySegments(plan,replies),expected);
 }
 for(const end of [101000,101001]){const all=[{...model('wide',[[1000,end]]),cdsEnd:end}],input={...state,start:0,reference:''},original=literalTranscriptReferenceIntervals(all,input),plan=reference.transcriptDependencyPlan(all,input,{selectedModelKey:transcriptSelectionKey(all[0])});assert.deepEqual(plan.intervals,original.intervals);assert.equal(plan.totalBases,original.totalBases);assert.equal(plan.error,original.error);if(original.error)assert.deepEqual(plan.parts,[]);}
 const invalid=[model('invalid',[[0.5,3]])],original=literalTranscriptReferenceIntervals(invalid,state),plan=reference.transcriptDependencyPlan(invalid,state,{selectedModelKey:transcriptSelectionKey(invalid[0])});assert.equal(plan.error,original.error);assert.deepEqual(plan.parts,[]);
});

test('forged or cloned scheduling plan cannot bypass exact bounded reconstruction shape',()=>{
 const plan=reference.transcriptDependencyPlan(models,state,{selectedModelKey:transcriptSelectionKey(models[0])}),valid=originalSegments(plan.acquisitionOrder);assert.throws(()=>reference.reconstructTranscriptDependencySegments(structuredClone(plan),valid));assert.throws(()=>reference.reconstructTranscriptDependencySegments({...plan},valid));assert.deepEqual(reference.reconstructTranscriptDependencySegments(plan,valid),originalSegments(plan.intervals));
});
