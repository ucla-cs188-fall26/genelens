import test from 'node:test';import assert from 'node:assert/strict';import {readGuideDatasetFields,patchGuideDatasetField} from '../shared/guide-dataset-fields.js';
for(const kind of ['crispr','minimal-guides','multiplex-crispr','population-crispr'])test(`${kind} updates only original target coverage and preserves full candidate metadata`,()=>{
 const raw=' {"targets":[{"id":"a","coverage":1,"unknown":9007199254740993}, "b"],"coverage":3,"candidates":[{"id":"g","targets":["a","b"],"offTarget":0.1,"metadata":{"x":1,"x":2}}],"unknown":-0} ';
 const result=patchGuideDatasetField(raw,kind,'targets',0,'coverage','2');assert.equal(result.ok,true);assert.equal(result.text,raw.replace('"coverage":1','"coverage":2'));
 const shorthand=patchGuideDatasetField(raw,kind,'targets',1,'coverage','4');assert.equal(shorthand.ok,true);assert.equal(shorthand.text,raw.replace(' "b"',' {"id":"b","coverage":4}'));assert.equal(readGuideDatasetFields(raw,kind,'targets').coverage,3);
});
test('candidate score edit retains original source geometry target links cohort assertions and raw unknowns',()=>{
 const raw='{"targets":["a"],"candidates":[{"id":"g","sequence":"ACTG","position":10,"targets":["a"],"offTarget":0.1,"compatibleIndividuals":["p"],"unknown":9007199254740993}],"individuals":[{"id":"p"}]}';
 const result=patchGuideDatasetField(raw,'population-crispr','candidates',0,'offTarget','0.2');assert.equal(result.ok,true);assert.equal(result.text,raw.replace('"offTarget":0.1','"offTarget":0.2'));
 const added=patchGuideDatasetField(raw,'population-crispr','candidates',0,'efficiency','0.9');assert.equal(added.ok,true);assert.ok(added.text.includes('"unknown":9007199254740993,"efficiency":0.9'));assert.equal(patchGuideDatasetField(raw,'minimal-guides','candidates',0,'efficiency','1').ok,false);
});
test('ambiguous array row identity or edited scalar fails closed without touching original bytes',()=>{
 for(const raw of ['{"targets":["a"],"targets":["a"]}','{"targets":[{"id":"a","id":"a"}]}','{"targets":["a","a"]}','{"targets":[{"id":"a","coverage":1,"\\u0063overage":2}]}']){const result=patchGuideDatasetField(raw,'crispr','targets',0,'coverage','2');assert.equal(result.ok,false);assert.equal(result.text,raw);}
 const raw='{"targets":["a"],"candidates":[{"id":"g"},{"id":"g"}]}';assert.equal(patchGuideDatasetField(raw,'crispr','candidates',0,'offTarget','0.2').ok,false);
 for(const value of ['','-','0','1.5','1e','Infinity','9007199254740992'])assert.equal(patchGuideDatasetField('{"targets":["a"]}','crispr','targets',0,'coverage',value).ok,false);
 assert.equal(patchGuideDatasetField('{"targets":["a"]}','crispr','targets',1,'coverage','2').ok,false);assert.equal(patchGuideDatasetField('{"targets":["a"]}','crispr','targets',0,'id','2').ok,false);
});
test('exact tail candidate remains editable without a dataset truncation or reserialization',()=>{
 const records=Array.from({length:51},(_,index)=>'{"id":"g'+index+'","offTarget":0.1,"unknown":9007199254740993}');const raw='{"targets":["a"],"candidates":['+records.join(',')+']}';
 const read=readGuideDatasetFields(raw,'crispr','candidates');assert.equal(read.rows.length,51);const result=patchGuideDatasetField(raw,'crispr','candidates',50,'offTarget','0.7');assert.equal(result.ok,true);assert.equal(result.text,raw.replace(records[50],records[50].replace('"offTarget":0.1','"offTarget":0.7')));
});
