import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readTissuePreparationInputFields as read,patchTissuePreparationField as patch} from '../shared/tissue-preparation-fields.js';
const complete={complete:true};
test('complete Tissue model enumerates actual20 configuration fields and10 methods without changing legacy4 API',async()=>{
 const source=await readFile(new URL('../research/src/biolens_research/tissue.py',import.meta.url),'utf8'),config=source.slice(source.indexOf('class TissueConfig:'),source.indexOf('DEFAULT_TISSUES='));
 const keys=[...config.matchAll(/^    (\w+):/gm)].map(match=>match[1]);assert.equal(keys.length,20);
 const result=read('{}',complete);assert.equal(result.ok,true);assert.deepEqual(result.fields.map(field=>field.key).sort(),keys.sort());assert.equal(result.fields.every(field=>!field.provided),true);assert.equal(result.method.provided,false);
 const baselines=JSON.parse(source.match(/^BASELINES=(\[.*\])/m)[1].replaceAll("'",'"'));assert.deepEqual(result.method.choices,['exact','milp',...baselines]);assert.equal(result.method.choices.length,10);assert.equal(read('{}').fields.length,4);
});
test('additional effective model edits retain original shadow bytes unknowns and omitted defaults',()=>{
 const raw='{ "patient":{"dispersion":4,"seed":42},"config":{"dispersion":5,"vendor":900719925474099312345},"unknown":{"x":1,"x":2} }';
 const result=patch(raw,'dispersion','5.125',complete);assert.equal(result.ok,true);assert.deepEqual(result.path,['config','dispersion']);assert.equal(result.text,raw.replace('"dispersion":5','"dispersion":5.125'));
 assert.equal(patch(raw,'usable_read_fraction','2',complete).ok,true,'source has no upper1 bound');assert.equal(patch(raw,'cost_per_million','0',complete).ok,true);assert.equal(patch(raw,'sigmoid_scale','0',complete).ok,false);
 const method=patch(raw,'$method','greedy',complete);assert.equal(method.ok,true);assert.equal(JSON.parse(method.text).method,'greedy');assert.ok(method.text.includes('"vendor":900719925474099312345'));assert.equal(patch(raw,'dispersion','5.125').ok,false,'legacy common patch boundary preserved');
});
test('depths preserve positive fractions and lexical noops while rejecting duplicate or invalid values',()=>{
 const raw='{"patient":{"depth_options":[3e1, 50.5]},"unknown":900719925474099312345}';assert.equal(patch(raw,'depth_options','[30,50.5]',complete).text,raw);
 const edited=patch(raw,'depth_options','[30.25,50.5]',complete);assert.equal(edited.ok,true);assert.deepEqual(edited.path,['patient','depth_options']);
 for(const draft of ['[]','[0,30]','[-1,30]','[30,30]','[true,30]','["30"]'])assert.equal(patch(raw,'depth_options',draft,complete).ok,false,draft);
});
test('MILP grid is conditional and original advanced seeds retain failed or unused state',()=>{
 assert.equal(patch('{"method":"milp"}','coverage_grid','2.5',complete).ok,false);assert.equal(patch('{"method":"milp"}','coverage_grid','2',complete).ok,true);
 assert.equal(patch('{"method":"exact"}','coverage_grid','2.5',complete).ok,true,'unused exact parameter is not a new Run restriction');
 for(const seed of [null,[1,2],-1,9007199254740992]){const raw=JSON.stringify({patient:{seed}}),result=read(raw,complete);assert.equal(result.fields.find(field=>field.key==='seed').advancedOnly,true);assert.deepEqual(JSON.parse(raw).patient.seed,seed);}
 assert.equal(patch('{"config":{"detection_model":"poisson","detection_model":"sigmoid"}}','detection_model','negative_binomial',complete).ok,false);
});

test('complete model rejects unsupported choices and nonfinite drafts without tightening fractional source bounds',()=>{
 for(const key of ['dispersion','sigmoid_scale','splice_read_multiplier','ase_read_multiplier','usable_read_fraction','time_limit']){
  assert.equal(patch('{}',key,'0.125',complete).ok,true,key);
  for(const raw of ['0','-1','1e999','NaN'])assert.equal(patch('{}',key,raw,complete).ok,false,key+raw);
 }
 for(const key of ['cost_per_million','cost_penalty','invasiveness_penalty','turnaround_penalty','risk_penalty','robustness_sigma'])assert.equal(patch('{}',key,'0.125',complete).ok,true,key);
 assert.equal(patch('{}','$method','invented',complete).ok,false);assert.equal(patch('{}','detection_model','invented',complete).ok,false);
 const raw='{"method":"exact","patient":{"seed":[1,2]},"config":{"vendor":900719925474099312345}}';
 const result=patch(raw,'detection_model','poisson',complete);assert.equal(result.ok,true);assert.equal(result.text,raw.replace('"seed":[1,2]','"seed":[1,2],"detection_model":"poisson"'));assert.equal(read(result.text,complete).fields.find(field=>field.key==='seed').advancedOnly,true);
});
