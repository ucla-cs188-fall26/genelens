import test from 'node:test';import assert from 'node:assert/strict';
import {readGuideInputFields,patchGuideInputFields} from '../shared/guide-input-fields.js';
for(const kind of ['crispr','minimal-guides','multiplex-crispr','population-crispr'])test(`${kind} exposes only actual applicable scalar controls without adding defaults`,()=>{
 const model=readGuideInputFields('{}',kind);assert.equal(model.ok,true);assert.ok(model.fields.every(field=>!field.provided));
 assert.equal(model.fields.some(field=>field.key==='lambda'),['crispr','multiplex-crispr'].includes(kind));assert.equal(model.fields.some(field=>field.key==='populationCoverage'),kind==='population-crispr');
 const raw=' {"unknown":{"large":9007199254740993,"duplicate":1,"duplicate":2},"targets":["a"],"candidates":[]}\n';const result=patchGuideInputFields(raw,kind,{maxGuides:'9'});assert.equal(result.ok,true);assert.ok(result.text.includes('"large":9007199254740993,"duplicate":1,"duplicate":2'));assert.deepEqual(JSON.parse(result.text).targets,['a']);assert.equal(Object.hasOwn(JSON.parse(result.text),'spacing'),false);
});
test('scalar changes preserve every unrelated byte and same values preserve all bytes',()=>{
 const raw=' {"maxGuides":96, "gcMin":0.4, "gcMax":0.6,"__proto__":{"kept":true},"unknown":"comma, brace} quote\\\""} ';
 assert.equal(patchGuideInputFields(raw,'crispr',{maxGuides:'96.0'}).text,raw);const result=patchGuideInputFields(raw,'crispr',{maxGuides:'7',gcMin:'0.2',gcMax:'0.3'});assert.equal(result.ok,true);assert.equal(result.text,raw.replace('"maxGuides":96','"maxGuides":7').replace('"gcMin":0.4','"gcMin":0.2').replace('"gcMax":0.6','"gcMax":0.3'));assert.equal({}.kept,undefined);
});
test('incomplete or invalid drafts and duplicate edited fields fail atomically without replacing originals',()=>{
 for(const raw of ['{','null','[]','{"maxGuides":1,"\\u006daxGuides":2}'])assert.equal(patchGuideInputFields(raw,'crispr',{maxGuides:'7'}).ok,false);
 for(const draft of ['','-','1e','Infinity','0x10','9007199254740992']){const raw='{"gcMin":0.4,"gcMax":0.6}';const result=patchGuideInputFields(raw,'crispr',{gcMin:'0.2',maxGuides:draft});assert.equal(result.ok,false,draft);assert.equal(result.text,raw);}
 const raw='{"gcMin":0.4,"gcMax":0.6}';assert.equal(patchGuideInputFields(raw,'crispr',{gcMin:'0.8'}).ok,false);assert.equal(patchGuideInputFields(raw,'crispr',{unknown:'1'}).ok,false);assert.equal(patchGuideInputFields(raw,'crispr',{populationCoverage:'0.9'}).ok,false);
});
test('cohort bounds and explicit uniqueness keep original solver value meaning',()=>{
 assert.equal(patchGuideInputFields('{}','population-crispr',{populationCoverage:'0'}).ok,false);assert.equal(patchGuideInputFields('{}','population-crispr',{populationCoverage:'1.1'}).ok,false);
 const result=patchGuideInputFields('{}','population-crispr',{populationCoverage:'0.99',requireGenomeWideUnique:true,minEfficiency:'0.5'});assert.equal(result.ok,true);assert.deepEqual(JSON.parse(result.text),{populationCoverage:0.99,requireGenomeWideUnique:true,minEfficiency:0.5});assert.equal(patchGuideInputFields('{}','crispr',{requireGenomeWideUnique:'false'}).ok,false);
});
