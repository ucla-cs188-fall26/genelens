import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as actual from '../shared/rare-research-input-fields.js';
test('complete rare schema enumerates actual21 configuration fields and13 original policies without defaults',async()=>{
 const source=await readFile(new URL('../research/src/biolens_research/rare.py',import.meta.url),'utf8');
 const config=source.slice(source.indexOf('class RareConfig:'),source.indexOf('@dataclass\nclass RareData:'));
 const keys=[...config.matchAll(/^    (\w+):/gm)].map(match=>match[1]);assert.equal(keys.length,21);
 const model=actual.readRareResearchPreparationFields('{}');assert.equal(model.ok,true);assert.deepEqual(model.fields.map(field=>field.key).sort(),keys.sort());
 assert.equal(model.fields.every(field=>!field.provided),true);assert.equal(model.policy.provided,false);
 assert.deepEqual(model.policy.choices,JSON.parse(source.match(/^POLICIES=(\[.*\])/m)[1]));assert.equal(model.policy.choices.length,13);
 assert.equal(actual.readRareResearchInputFields('{}').fields.length,4,'legacy common API preserved');
});
test('each additional numeric enum boolean nullable and policy edit preserves opaque original bytes',()=>{
 const raw='{ "config":{"capacity":120,"max_allocation_disparity":null,"vendor":900719925474099312345},"unknown":{"x":1,"x":2} }';
 const edits={discovery_rate:'0.125',uncertainty:'0',calibration_bias:'-0.25',review_log_sigma:'0.2',clinical_weight:'-1.5',cooldown:'1.5',max_reviews:'2.5',planning_horizon:'2.5',time_limit:'0.001',robust_radius:'0.05',fairness_min_share:'0.2',max_allocation_disparity:'0.15',fixed_interval:'1.5',dynamics:'shocks',forecast_mode:'oracle',enforce_urgency:'true',solver_warmstart:'false','$policy':'robust_milp'};
 for(const [key,value] of Object.entries(edits)){
   const result=actual.patchRareResearchPreparationField(raw,key,value);assert.equal(result.ok,true,key);assert.ok(result.text.includes('"vendor":900719925474099312345'));assert.ok(result.text.includes('"unknown":{"x":1,"x":2}'));
   assert.equal(JSON.parse(result.text).config.capacity,120);
 }
 const result=actual.patchRareResearchPreparationField(raw,'max_allocation_disparity','null');assert.equal(result.ok,true);assert.equal(result.text,raw);
});
test('new field bounds follow actual source and advanced original representations stay unmodified',()=>{
 for(const [key,value] of [['fairness_min_share','0.34'],['discovery_rate','1.1'],['time_limit','0'],['uncertainty','-1'],['cooldown','0'],['dynamics','invented'],['forecast_mode','invented'],['enforce_urgency','1'],['$policy','invented']])assert.equal(actual.patchRareResearchPreparationField('{}',key,value).ok,false,key);
 const raw='{"config":{"seed":null,"solver_warmstart":{"custom":1},"dynamics":"future","max_allocation_disparity":null},"policy":"future"}',model=actual.readRareResearchPreparationFields(raw);
 assert.equal(model.fields.find(field=>field.key==='seed').advancedOnly,true);assert.equal(model.fields.find(field=>field.key==='solver_warmstart').advancedOnly,true);assert.equal(model.policy.advancedOnly,true);
 assert.equal(actual.patchRareResearchPreparationField('{"config":{"uncertainty":0.08,"uncertainty":0.1}}','uncertainty','0.2').ok,false);
 assert.equal(actual.patchRareResearchPreparationField('{"policy":"oldest","policy":"greedy"}','$policy','dynamic').ok,false);
});
