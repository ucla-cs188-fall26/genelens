import test from 'node:test';
import assert from 'node:assert/strict';
import {ancestry} from '../server/optimization.js';
import {examples} from '../shared/examples.js';
import {prepareAncestryInput} from '../shared/ancestry-input.js';

test('manual JSON cannot count a repeated marker as independent likelihood evidence',()=>{
  const input=structuredClone(examples.ancestry);input.variants.push({...input.variants[0]});assert.throws(()=>ancestry(input),/repeated markers cannot count as independent evidence/);
  input.variants.at(-1).dosage=0;assert.throws(()=>ancestry(input),/marker IDs.*distinct/);
  for(const id of ['', '  ',null,42,{},[]]){const malformed=structuredClone(examples.ancestry);malformed.variants[0].id=id;assert.throws(()=>ancestry(malformed),/marker IDs/);}
});
test('manual population names and frequency maps require explicit finite observations with own-marker coverage',()=>{
  const duplicate=structuredClone(examples.ancestry);duplicate.populations[1].name=duplicate.populations[0].name;assert.throws(()=>ancestry(duplicate),/population names.*distinct/);
  for(const name of ['', '  ',null,42,{},[]]){const malformed=structuredClone(examples.ancestry);malformed.populations[0].name=name;assert.throws(()=>ancestry(malformed),/population names/);}
  for(const frequencies of [null,[],42,'frequencies',new Map([['rs1',.5]])]){const malformed=structuredClone(examples.ancestry);malformed.populations[0].frequencies=frequencies;assert.throws(()=>ancestry(malformed),/plain marker-to-frequency object/);}
  for(const frequency of [null,true,false,'0.5','',NaN,Infinity,-Infinity,-.01,1.01]){const malformed=structuredClone(examples.ancestry);malformed.populations[0].frequencies.rs1=frequency;assert.throws(()=>ancestry(malformed),/frequencies between 0 and 1/);}
  const missing=structuredClone(examples.ancestry);delete missing.populations[0].frequencies.rs1;assert.throws(()=>ancestry(missing),/All populations need frequencies/);
  assert.throws(()=>ancestry({variants:[{id:'toString',dosage:0}],populations:[{name:'Explicit',frequencies:{}}]}),/All populations need frequencies/);
});
function oracle(input){
  const scores=input.populations.map(population=>({population:population.name,markers:input.variants.length,logLikelihood:input.variants.reduce((sum,variant)=>{const q=Math.max(1e-6,Math.min(1-1e-6,population.frequencies[variant.id]));return sum+(variant.dosage*Math.log(q)+(2-variant.dosage)*Math.log(1-q)+(variant.dosage===1?Math.log(2):0));},0)})),maximum=Math.max(...scores.map(score=>score.logLikelihood)),sum=scores.reduce((total,score)=>total+Math.exp(score.logLikelihood-maximum),0);return scores.map(score=>({...score,relativeLikelihood:Math.exp(score.logLikelihood-maximum)/sum}));
}
test('established examples and prepared allele-aligned panels retain exact HWE likelihood math, bounds and labels',()=>{
  const panel={schema:'biolens-ancestry-panel/1',id:'test',version:'1',assembly:'custom',source:'Synthetic',markerPolicy:'Independent synthetic markers',markers:[{id:'m0',chrom:'x',start:0,reference:'A',alternate:'G'},{id:'m1',chrom:'x',start:1,reference:'C',alternate:'T'}],populations:[{name:'A',frequencies:{m0:0,m1:1}},{name:'B',frequencies:{m0:1,m1:0}}]},records=panel.markers.map((marker,index)=>({id:marker.id,genome:'custom',chrom:'x',start:marker.start,reference:marker.reference,alternates:[marker.alternate],genotype:{sample:'Person',alleles:index?[0,1]:[0,0]},filter:'PASS',sourceVersion:'synthetic-input'})),prepared=prepareAncestryInput(records,panel,'Person').input;
  for(const input of [examples.ancestry,prepared]){const before=structuredClone(input),output=ancestry(input);assert.deepEqual(output.scores,oracle(input));assert.equal(output.status,'Complete');assert.match(output.assumptions,/relative likelihoods, not ancestry percentages or an admixture estimate/);assert.deepEqual(input,before);assert.ok(output.scores.every(score=>Number.isFinite(score.relativeLikelihood)));}
  const nullPrototype={variants:[{id:'m',dosage:2}],populations:[{name:'A',frequencies:Object.assign(Object.create(null),{m:.5})}]};assert.deepEqual(ancestry(nullPrototype).scores,oracle(nullPrototype));
});
