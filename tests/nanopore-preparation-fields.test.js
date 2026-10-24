import test from 'node:test';
import assert from 'node:assert/strict';
import {readNanoporePreparation,patchNanoporeConfigField,patchNanoporePolicy,patchNanoporeTruth,patchNanoporeHypothesisField,prepareNanoporeDeletion} from '../shared/nanopore-preparation-fields.js';

test('nanopore omissions remain omissions and default truth does not manufacture a dataset',()=>{
 const result=readNanoporePreparation('{"vendor":900719925474099312345}');assert.equal(result.ok,true);assert.ok(result.fields.every(f=>!f.provided));assert.equal(result.hypotheses.provided,false);assert.equal(result.hypotheses.count,null);assert.equal(result.hypotheses.rows,null);assert.equal(result.truth.provided,false);assert.equal(result.truth.effectiveIndex,1);
});
test('nanopore config edits preserve fractional prefix, unknown source and advanced seed without defaults',()=>{
 const raw='{ "config":{"prefix":800,"seed":null,"extra":{"x":1,"x":2}}, "vendor":900719925474099312345 }';
 const changed=patchNanoporeConfigField(raw,'prefix','800.5');assert.equal(changed.ok,true);assert.equal(changed.text,raw.replace('"prefix":800','"prefix":800.5'));
 assert.equal(readNanoporePreparation(raw).fields.find(f=>f.key==='seed').advancedOnly,true);
 for(const [key,value]of [['error','1'],['threshold','0'],['threshold','1'],['mapping_delay','-1'],['pores','1.5']])assert.equal(patchNanoporeConfigField(raw,key,value).ok,false);
});
test('nanopore ordinary config/policy/truth preserve exact other payload source',()=>{
 const raw='{ "hypotheses":[{"kind":"reference","start":0,"end":0},{"kind":"deletion","start":1,"end":2}],"truth":1,"policy":"sv_information","unknown":1 }';
 assert.equal(patchNanoporePolicy(raw,'sequence_all').text,raw.replace('"sv_information"','"sequence_all"'));
 assert.equal(patchNanoporeTruth(raw,0).text,raw.replace('"truth":1','"truth":0'));
 const config=patchNanoporeConfigField(raw,'duration','12.5');assert.equal(config.ok,true);assert.deepEqual(JSON.parse(config.text).config,{duration:12.5});assert.equal(JSON.parse(config.text).hypotheses.length,2);
});
test('nanopore advanced coordinates and zero span survive other row edits without importing Genome bounds',()=>{
 const raw='{"config":{"genome_size":10},"hypotheses":[{"kind":"deletion","start":-1.5,"end":500.5,"prior":1,"unknown":900719925474099312345},{"kind":"reference","start":0,"end":0}],"truth":0}';
 const model=readNanoporePreparation(raw);assert.equal(model.hypotheses.rows[0].start,-1.5);assert.equal(model.hypotheses.rows[1].end,0);
 const changed=patchNanoporeHypothesisField(raw,0,'prior','2');assert.equal(changed.ok,true);assert.equal(changed.text,raw.replace('"prior":1','"prior":2'));
 assert.equal(patchNanoporeHypothesisField(raw,1,'end','0').ok,true);assert.equal(patchNanoporeHypothesisField(raw,0,'allele_fraction','1.5').ok,false);
});
test('nanopore explicit deletion review retains original chosen truth row and refuses selected/omitted truth',()=>{
 const raw='{ "hypotheses":[{"kind":"reference","start":0,"end":0,"id":"repeat"},{"kind":"deletion","start":1,"end":2,"id":"repeat"},{"kind":"inversion","start":3,"end":4,"unknown":900719925474099312345}], "truth":2,"extra":{"x":1,"x":2} }';
 const result=prepareNanoporeDeletion(raw,0);assert.equal(result.ok,true);assert.equal(result.review.originalInput,raw);assert.equal(result.review.truthBefore,2);assert.equal(result.review.truthAfter,1);assert.equal(result.review.deletedOriginalIndex,0);
 assert.deepEqual(JSON.parse(result.text).hypotheses[1],JSON.parse(raw).hypotheses[2]);assert.equal(JSON.parse(result.text).truth,1);assert.ok(result.text.includes('"unknown":900719925474099312345'));assert.ok(result.text.includes('"extra":{"x":1,"x":2}'));
 assert.equal(prepareNanoporeDeletion(raw,2).ok,false);assert.equal(prepareNanoporeDeletion(raw.replace('"truth":2,',''),0).ok,false);
});
