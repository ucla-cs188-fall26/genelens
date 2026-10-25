import test from 'node:test';
import assert from 'node:assert/strict';
import {transcriptModel} from '../shared/automatic-analysis.js';
import {createTranscriptCatalogReader} from '../shared/transcript-catalog.js';
import {countTranscriptCatalogueWork,estimateTranscriptCatalogue,parseTranscriptCatalogueWork,transcriptModelWork} from '../shared/transcript-catalogue-work.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
const drain=iterator=>{let value;do{value=iterator.next();}while(!value.done);return value.value;};
const gene=(id='SIMULATED')=>({id,name:id,start:0,end:30,strand:'+',details:{exonStarts:[0,20],exonEnds:[10,30],cdsStart:0,cdsEnd:30,chrom:'chr1',genome:'hg38'}});
for(const [name,starts,ends]of [['arrays',[0,20],[10,30]],['string','0,20,','10,30,'],['empty entries','0,, ,bad,','10,,20,30,'],['unfiltered arrays',[null,'',Infinity],[false,'4',NaN]],['sparse',Array(2),Array(2)]])test('exact scientific model Work preserves '+name,()=>{
 const input=gene();input.details.exonStarts=starts;input.details.exonEnds=ends;
 assert.deepEqual(drain(transcriptModelWork(input,{workQuantum:1})),transcriptModel(input));
});
test('all three original model shortcuts retain exact borrowed model identity',()=>{
 const model={schema:'biolens-transcript-model/1',id:'SIMULATED',exons:[{start:0,end:1}]};
 for(const feature of [model,{details:{transcriptModel:model}},{structuralAnnotation:{format:'bigGenePred',model}}])assert.equal(drain(transcriptModelWork(feature)),transcriptModel(feature));
});
test('complete16000 catalogue preserves original order and every model with bounded shared work slices',()=>{
 const rows=Array.from({length:16000},(_,index)=>gene('SIMULATED-'+index));
 const iterator=parseTranscriptCatalogueWork(rows,{workQuantum:64});let result,previous=0,yields=0;
 do{result=iterator.next();if(!result.done){assert.ok(result.value.work-previous<=64);previous=result.value.work;yields++;}}while(!result.done);
 assert.ok(yields>16000/64);assert.equal(result.value.length,16000);
 assert.deepEqual(result.value,createTranscriptCatalogReader(transcriptModel)([{features:rows}]));
 const counts=drain(countTranscriptCatalogueWork(rows));assert.equal(counts.models,16000);assert.equal(counts.exons,32000);assert.equal(counts.listEntries,0);assert.equal(counts.stringUnits,12800000);
 const reservation=estimateTranscriptCatalogue(counts).reservation,capacity=evidenceRuntimePolicy('desktop-wire-logical-v2-selected').evidence.capacity;
 for(const field of ['transientBytes','retainedBytes','rowSlots','keySlots'])assert.ok(reservation[field]<=capacity[field],'actual counted16000 output vector fits unchanged standalone policy '+field);
});
test('single huge string-list model yields during nested parse and counting',()=>{
 const input=gene();input.details.exonStarts=Array(10000).fill('0').join(',');input.details.exonEnds=Array(10000).fill('1').join(',');
 for(const iterator of [countTranscriptCatalogueWork([input],{workQuantum:32}),parseTranscriptCatalogueWork([input],{workQuantum:32})]){
  let next,previous=0,yields=0;do{next=iterator.next();if(!next.done){assert.ok(next.value.work-previous<=32);previous=next.value.work;yields++;}}while(!next.done);assert.ok(yields>100);
 }
});
test('cost tracks actual array aliases versus string-list scratch, not wire byte rows',()=>{
 const arrays=drain(countTranscriptCatalogueWork([gene()])),strings=gene();strings.details.exonStarts='0,20,';strings.details.exonEnds='10,30,';
 const text=drain(countTranscriptCatalogueWork([strings]));
 assert.equal(arrays.exons,2);assert.equal(arrays.listEntries,0);assert.equal(text.listEntries,4);assert.equal(text.exons,2);
 assert.ok(estimateTranscriptCatalogue(text).reservation.rowSlots>estimateTranscriptCatalogue(arrays).reservation.rowSlots);
});
test('representative logical outputs fit original policy while pathological and unsafe sums refuse',()=>{
 const capacity=evidenceRuntimePolicy('desktop-wire-logical-v2-selected').evidence.capacity;
 for(const counts of [{models:16000,exons:160000,listEntries:320000,properties:640000,stringUnits:14800000,sources:1},{models:20000,exons:0,listEntries:0,properties:0,stringUnits:0,sources:1}]){
  const estimate=estimateTranscriptCatalogue(counts);for(const field of ['transientBytes','retainedBytes','rowSlots','keySlots'])assert.ok(estimate.reservation[field]<=capacity[field]);
 }
 assert.ok(estimateTranscriptCatalogue({models:1,exons:1000000,listEntries:2000000,properties:40,stringUnits:20000000,sources:1}).reservation.rowSlots>capacity.rowSlots);
 assert.throws(()=>estimateTranscriptCatalogue({models:Number.MAX_SAFE_INTEGER,exons:0,listEntries:0,properties:0,stringUnits:0,sources:1}),{name:'ResourceLimitError'});
});
test('source retirement between work slices cannot publish partial catalogue',()=>{
 let live=true;const work=parseTranscriptCatalogueWork([gene(),gene('second')],{workQuantum:1,isCurrent:()=>live});assert.equal(work.next().done,false);live=false;assert.throws(()=>work.next(),{name:'AbortError'});
});
for(const field of ['cdsStart','cdsEnd','transl_table'])test('preflight bounds genePred numeric coercion '+field,()=>{
 const input=gene();input.details[field]=Array(10000).fill('0');
 assert.throws(()=>drain(countTranscriptCatalogueWork([input])),{name:'ResourceLimitError'});
});
test('primitive numeric strings retain scientific values and count temporary string units',()=>{
 const input=gene();Object.assign(input.details,{cdsStart:'0',cdsEnd:'30',transl_table:'11'});
 const counts=drain(countTranscriptCatalogueWork([input]));assert.equal(counts.stringUnits,805);
 assert.deepEqual(drain(transcriptModelWork(input)),transcriptModel(input));
});
