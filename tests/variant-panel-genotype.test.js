import test from 'node:test';
import assert from 'node:assert/strict';
import {patchVariantPanelGenotype as patch} from '../shared/variant-panel-genotype.js';
import {optimize} from '../server/optimization.js';

const raw=' {"samples":["A","B"],"snps":[{"id":"rs1","cost":1e+2,"genotypes":{"A":0, "B":1},"source":900719925474099312345}],"linkageConflicts":[],"unknown":1,"unknown":2} ';
test('one explicit dosage changes only the selected original cell, including exact unknown numeric bytes',()=>{
 const result=patch(raw,{markerIndex:0,sampleIndex:1,value:'2'});
 assert.equal(result.ok,true,result.error);assert.equal(result.text,raw.replace('"B":1','"B":2'));
 assert.equal(patch(raw,{markerIndex:0,sampleIndex:0,value:'0'}).text,raw);
});
test('missing is an explicit removal and adding a first call never fills other samples',()=>{
 const removed=patch(raw,{markerIndex:0,sampleIndex:1,remove:true});
 assert.equal(removed.ok,true,removed.error);assert.equal(removed.text,raw.replace(', "B":1',''));
 for(const map of ['',',"genotypes":null',',"genotypes":{}']){
  const input='{"samples":["A","B"],"snps":[{"id":"rs1"'+map+'}]}';
  const result=patch(input,{markerIndex:0,sampleIndex:1,value:'0'});assert.equal(result.ok,true,result.error);
  assert.deepEqual(JSON.parse(result.text).snps[0].genotypes,{B:0});
  assert.equal(patch(input,{markerIndex:0,sampleIndex:0,remove:true}).text,input);
 }
});
test('ambiguous identities and nested duplicate selected keys cannot silently choose a source',()=>{
 for(const input of [raw.replace('"A","B"','"B","B"'),raw.replace('"samples":','"samples":[],"samples":'),raw.replace('"snps":','"snps":[],"snps":'),raw.replace('"id":"rs1"','"id":"rs1","id":"other"'),raw.replace('"B":1','"B":1,"B":2'),raw.replace('"genotypes":','"genotypes":{},"genotypes":'),raw.replace('"genotypes":{"A":0, "B":1}','"genotypes":[]')]){
  for(const remove of [false,true]){const result=patch(input,{markerIndex:0,sampleIndex:1,value:'2',remove});assert.equal(result.ok,false,input);assert.equal(result.text,input);}
 }
});
test('incomplete or unsupported dosage and out-of-range occurrences leave original input untouched',()=>{
 for(const value of ['', ' ', '-', '0.5', '3', '-1','01','NaN',null,0]){const result=patch(raw,{markerIndex:0,sampleIndex:0,value});assert.equal(result.ok,false);assert.equal(result.text,raw);}
 for(const indices of [{markerIndex:-1,sampleIndex:0},{markerIndex:0,sampleIndex:2},{markerIndex:0.5,sampleIndex:0}])assert.equal(patch(raw,{...indices,value:'1'}).ok,false);
});
test('reserved sample identities are exact own data keys, never object prototypes',()=>{
 const input='{"samples":["__proto__","constructor"],"snps":[{"id":"rs1","genotypes":null}]}';
 const result=patch(input,{markerIndex:0,sampleIndex:0,value:'2'});assert.equal(result.ok,true,result.error);
 assert.equal(Object.hasOwn(JSON.parse(result.text).snps[0].genotypes,'__proto__'),true);
 assert.equal(JSON.parse(result.text).snps[0].genotypes.__proto__,2);
});
test('real original variant solver distinguishes explicit zero from a missing call after cell edits',async()=>{
 const input='{"samples":["A","B"],"snps":[{"id":"rs1","cost":1,"genotypes":{"A":0,"B":1}}]}';
 const original=await optimize('variant-panel',JSON.parse(input));assert.equal(original.feasible,true);assert.deepEqual(original.selected.map(row=>row.id),['rs1']);
 const missing=patch(input,{markerIndex:0,sampleIndex:0,remove:true});assert.equal(missing.ok,true);
 const absent=await optimize('variant-panel',JSON.parse(missing.text));assert.equal(absent.feasible,false);
 const restored=patch(missing.text,{markerIndex:0,sampleIndex:0,value:'0'});assert.equal(restored.ok,true);
 const solved=await optimize('variant-panel',JSON.parse(restored.text));assert.equal(solved.feasible,true);assert.deepEqual(solved.selected.map(row=>row.id),['rs1']);
});
