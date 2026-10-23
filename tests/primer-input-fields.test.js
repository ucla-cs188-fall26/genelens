import test from 'node:test';
import assert from 'node:assert/strict';
import {readPrimerInputFields,patchPrimerInputField} from '../shared/primer-input-fields.js';

test('opening fields reports omissions/actual usage without materializing defaults or losing raw advanced content',()=>{
 const raw=' { "advanced": {"exact":9007199254740993,"duplicate":1,"duplicate":2}, "candidates": [] }\n';
 const read=readPrimerInputFields(raw,'primer');assert.equal(read.ok,true);assert.equal(read.fields.find(field=>field.key==='length').provided,false);assert.equal(read.fields.some(field=>field.key==='pools'),false);
 const result=patchPrimerInputField(raw,'primer','step','7');assert.equal(result.ok,true);assert.ok(result.text.includes('"exact":9007199254740993,"duplicate":1,"duplicate":2'));assert.deepEqual(JSON.parse(result.text).candidates,[]);assert.equal(JSON.parse(result.text).step,7);
 assert.equal('length'in JSON.parse(result.text),false);assert.equal('tmTolerance'in JSON.parse(result.text),false);
});
test('only explicit known value span changes; same value keeps original bytes',()=>{
 const raw='\n { "step" : 5 , "unknown":[{"escaped":"a\\\"b"}], "tmTolerance": 3 } ';
 assert.equal(patchPrimerInputField(raw,'primer','step','5.0').text,raw);
 const next=patchPrimerInputField(raw,'primer','step','2');assert.equal(next.text,raw.replace('"step" : 5','"step" : 2'));
 assert.equal(patchPrimerInputField(raw,'primer','__proto__','1').ok,false);
 assert.equal(patchPrimerInputField('{"step":2,"\\u0073tep":5}','primer','step','7').ok,false);
});
test('invalid JSON and incomplete numeric drafts remain verbatim; no coercion to defaults or zero',()=>{
 for(const raw of ['{','null','[]','"input"']){const result=patchPrimerInputField(raw,'primer','step','5');assert.equal(result.ok,false);assert.equal(result.text,raw);}
 for(const draft of ['', '-', '1e', '0', '-1','1.5','Infinity','9007199254740992','0x10']){const raw='{"step":5,"advanced":true}',result=patchPrimerInputField(raw,'primer','step',draft);assert.equal(result.ok,false,draft);assert.equal(result.text,raw);}
});
test('declared units/ranges and mode-only solver constraints preserve original unknown schema',()=>{
 const raw='{"length":20,"gcMin":0.35,"gcMax":0.65,"advanced":{"keep":true}}';
 for(const [key,draft]of [['length','11'],['gcMin','1.1'],['gcMax','-0.1'],['gcMin','0.8']])assert.equal(patchPrimerInputField(raw,'primer',key,draft).ok,false);
 assert.equal(patchPrimerInputField(raw,'primer','pools','2').ok,false);
 const multiplex=patchPrimerInputField(raw,'multiplex-pcr','pools','2');assert.equal(multiplex.ok,true);assert.equal(JSON.parse(multiplex.text).pools,2);
 const all=patchPrimerInputField(multiplex.text,'multiplex-pcr','requireAll',true);assert.equal(JSON.parse(all.text).requireAll,true);assert.deepEqual(JSON.parse(all.text).advanced,{keep:true});
 assert.equal(patchPrimerInputField(raw,'multiplex-pcr','requireAll','false').ok,false);
});
test('scanner handles nested JSON delimiters/escapes and preserves unknown numeric spelling/prototype keys',()=>{
 const nested=[false,null,100,{text:'comma, close} ] quote" slash\\'},['nested']];
 const raw=' {"unknown":'+JSON.stringify(nested)+', "__proto__":{"preserved":true}, "large":9007199254740993, "negativeZero":-0, "scientific":1e+02, "step":5}\n';
 const changed=patchPrimerInputField(raw,'primer','step','4');assert.equal(changed.ok,true);assert.equal(changed.text,raw.replace('"step":5','"step":4'));
 const model=JSON.parse(changed.text);assert.deepEqual(model.unknown,nested);assert.equal(Object.hasOwn(model,'__proto__'),true);assert.equal({}.preserved,undefined);
 for(const empty of ['{}',' \n{  }\t']){const result=patchPrimerInputField(empty,'primer','length','20');assert.equal(result.ok,true);assert.deepEqual(JSON.parse(result.text),{length:20});}
});
