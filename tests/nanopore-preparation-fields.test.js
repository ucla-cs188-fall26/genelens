import test from 'node:test';
import assert from 'node:assert/strict';
import {readNanoporePreparation,patchNanoporeConfigField,patchNanoporePolicy,patchNanoporeTruth,patchNanoporeHypothesisField,patchNanoporeHypothesisTarget,buildNanoporeHypothesis,patchNanoporePreparationField,nanoporeHumanTarget,appendNanoporeHypothesis,prepareNanoporeDeletion} from '../shared/nanopore-preparation-fields.js';

test('nanopore omissions remain omissions and default truth does not manufacture a dataset',()=>{
 const result=readNanoporePreparation('{"vendor":900719925474099312345}');assert.equal(result.ok,true);assert.ok(result.fields.every(f=>!f.provided));assert.equal(result.hypotheses.provided,false);assert.equal(result.hypotheses.count,null);assert.equal(result.hypotheses.rows,null);assert.equal(result.truth.provided,false);assert.equal(result.truth.effectiveIndex,1);
});
test('nanopore human interval/boundary conversion occurs once and advanced original targets remain unchanged',()=>{
 const raw='{"config":{"genome_size":100},"hypotheses":[{"kind":"reference","start":0,"end":0,"unknown":900719925474099312345}],"truth":0}';
 assert.equal(nanoporeHumanTarget({start:0,end:0},100),'boundary:0');
 const interval=patchNanoporeHypothesisTarget(raw,0,'3-5');assert.equal(interval.ok,true);assert.equal(JSON.parse(interval.text).hypotheses[0].start,2);assert.equal(JSON.parse(interval.text).hypotheses[0].end,5);assert.ok(interval.text.includes('"unknown":900719925474099312345'));
 const boundary=patchNanoporeHypothesisTarget(interval.text,0,'boundary:100');assert.equal(boundary.ok,true);assert.equal(JSON.parse(boundary.text).hypotheses[0].start,100);assert.equal(JSON.parse(boundary.text).hypotheses[0].end,100);
 const advanced=raw.replace('"start":0','"start":-0.5');assert.equal(nanoporeHumanTarget(JSON.parse(advanced).hypotheses[0],100),null);assert.equal(patchNanoporeHypothesisTarget(advanced,0,'1-2').text,advanced);
 assert.deepEqual(buildNanoporeHypothesis({kind:'deletion',target:'3-5',prior:'',allele_fraction:''},100),{kind:'deletion',start:2,end:5});assert.equal(patchNanoporePreparationField(raw,'$delete','').ok,false);
});
test('nanopore no-op explicit values keep original lexical spelling and duplicate unknowns',()=>{
 const raw='{"config":{"prefix":8e2},"hypotheses":[{"kind":"reference","start":0,"end":0},{"kind":"deletion","start":1,"end":2,"prior":1e0}],"truth":1e0,"policy":"sv_information","unknown":1,"unknown":2}';
 assert.equal(patchNanoporeConfigField(raw,'prefix','800').text,raw);assert.equal(patchNanoporeTruth(raw,1).text,raw);assert.equal(patchNanoporePolicy(raw,'sv_information').text,raw);assert.equal(patchNanoporeHypothesisField(raw,1,'prior','1').text,raw);
});
test('nanopore array append/delete preserves source separators, escaped strings and original occurrence identity',()=>{
 const raw='{ "hypotheses" : [ {"kind":"reference","start":0,"end":0,"text":"comma, bracket] 😀"},\n {"kind":"deletion","start":1,"end":2}, {"kind":"inversion","start":3,"end":4} ],"truth":0 }';
 for(const index of [1,2]){const result=prepareNanoporeDeletion(raw,index);assert.equal(result.ok,true);assert.equal(JSON.parse(result.text).hypotheses.length,2);assert.equal(JSON.parse(result.text).truth,0);assert.ok(result.text.includes('"text":"comma, bracket] 😀"'));}
 const row={kind:'duplication',start:5,end:5};const appended=appendNanoporeHypothesis(raw,row);assert.equal(appended.ok,true);assert.ok(appended.text.includes(raw.slice(0,raw.indexOf(' ],'))));assert.deepEqual(JSON.parse(appended.text).hypotheses.at(-1),row);assert.equal(JSON.parse(appended.text).truth,0);
 assert.equal(appendNanoporeHypothesis('{"unknown":1}',row).ok,false);const explicit=appendNanoporeHypothesis('{"unknown":1}',row,{explicitTruth:0});assert.equal(explicit.ok,true);assert.deepEqual(JSON.parse(explicit.text),{unknown:1,hypotheses:[row],truth:0});
});
test('nanopore append cannot silently bind previously invalid/default truth to the new row',()=>{
 const row={kind:'deletion',start:1,end:2};
 for(const raw of ['{"hypotheses":[],"truth":0}','{"hypotheses":[{"kind":"reference","start":0,"end":0}]}','{"hypotheses":[{"kind":"reference","start":0,"end":0}],"truth":true}']){
  assert.equal(appendNanoporeHypothesis(raw,row).ok,false);
  const explicit=appendNanoporeHypothesis(raw,row,{explicitTruth:0});assert.equal(explicit.ok,true);assert.equal(JSON.parse(explicit.text).truth,0);
 }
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
