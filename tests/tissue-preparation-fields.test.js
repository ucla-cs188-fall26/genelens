import test from 'node:test';
import assert from 'node:assert/strict';
import {readTissuePreparationInputFields,patchTissuePreparationField} from '../shared/tissue-preparation-fields.js';

test('tissue edit changes actual config override and preserves shadowed/raw unknown bytes exactly',()=>{
 const raw=' {"patient":{"budget":1500,"vendor":900719925474099312345},"config":{"budget":2000,"opaque":{"x":1,"x":2}},"extra":true} ';
 const model=readTissuePreparationInputFields(raw);assert.equal(model.ok,true);assert.deepEqual(model.fields.find(f=>f.key==='budget').path,['config','budget']);
 const changed=patchTissuePreparationField(raw,'budget','2000.125');assert.equal(changed.ok,true);assert.equal(changed.text,raw.replace('"budget":2000','"budget":2000.125'));assert.deepEqual(changed.path,['config','budget']);
});
test('tissue legacy and omitted paths add only explicit selected field without materializing defaults',()=>{
 for(const [raw,path]of [[' {"patient":{"vendor":1},"config":{"seed":42}} ',['patient','max_tissues']],[' {"vendor":1,"config":{"seed":42}} ',['max_tissues']]]){
  const model=readTissuePreparationInputFields(raw);assert.equal(model.fields.find(f=>f.key==='max_tissues').provided,false);assert.deepEqual(model.fields.find(f=>f.key==='max_tissues').insertionPath,path);
  const changed=patchTissuePreparationField(raw,'max_tissues','0');assert.equal(changed.ok,true);assert.deepEqual(changed.path,path);
  const value=JSON.parse(changed.text);assert.equal((value.patient||value).max_tissues,0);assert.equal(value.config.max_tissues,undefined);assert.equal((value.patient||value).budget,undefined);assert.ok(changed.text.includes('"vendor":1'));
 }
});
test('tissue numeric controls preserve actual fractional rules and refuse ambiguous active source only',()=>{
 for(const key of ['budget','max_invasiveness','max_turnaround'])assert.equal(patchTissuePreparationField('{"patient":{}}',key,'0.125').ok,true);
 for(const [key,value]of [['max_tissues','1.5'],['budget','-1'],['max_turnaround','1e-']]){const raw='{"patient":{}}',result=patchTissuePreparationField(raw,key,value);assert.equal(result.ok,false);assert.equal(result.text,raw);}
 for(const raw of ['{"config":{"budget":1,"budget":2}}','{"patient":{},"patient":{}}','{"config":null}','{"patient":[]}']){const result=patchTissuePreparationField(raw,'budget','1');assert.equal(result.ok,false);assert.equal(result.text,raw);}
 const shadowed='{"patient":{"budget":1,"budget":2},"config":{"budget":3}}';assert.equal(patchTissuePreparationField(shadowed,'budget','4').text,shadowed.replace('"budget":3','"budget":4'));
});
