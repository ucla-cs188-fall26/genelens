import test from 'node:test';import assert from 'node:assert/strict';import {patchCodonDerivedContext} from '../shared/codon-input-context.js';import {mergeLinkedDraft} from '../shared/analysis-binding.js';
test('codon derived edits retain arbitrary raw originals and remove only explicit retired fields',()=>{
 for(const raw of ['{"codonSourceContext":{"old":true},"unknown":9007199254740993,"duplicate":1,"duplicate":2}','{"unknown":9007199254740993,"codonSourceContext":{"old":true},"duplicate":1,"duplicate":2}','{"unknown":9007199254740993,"duplicate":1,"duplicate":2,"codonSourceContext":{"old":true}}']){
  const next=patchCodonDerivedContext(raw,{codonSourceContext:undefined});assert.equal(Object.hasOwn(JSON.parse(next),'codonSourceContext'),false);assert.ok(next.includes('"unknown":9007199254740993'));assert.ok(next.includes('"duplicate":1,"duplicate":2'));
 }
 assert.deepEqual(JSON.parse(patchCodonDerivedContext(' { "geneticCode":2 } ',{geneticCode:undefined})),{});
 const raw=' {"sequence":"ATG","unknown":9007199254740993,"duplicate":1,"duplicate":2} ';const result=mergeLinkedDraft(raw,{sequence:''},{},{preserveCodonRaw:true});assert.equal(result.text,raw.replace('"sequence":"ATG"','"sequence":""'));assert.equal(result.ownership.sequence,'linked');
});
test('codon derived context cannot edit arbitrary fields or guess duplicate original keys',()=>{
 assert.throws(()=>patchCodonDerivedContext('{"sequence":"A","sequence":"B"}',{sequence:'C'}),/Duplicate/);assert.throws(()=>patchCodonDerivedContext('{"geneticCode":1,"geneticCode":2}',{geneticCode:undefined}),/Duplicate/);assert.throws(()=>patchCodonDerivedContext('{}',{unknown:'changed'}),/Unsupported/);
 const raw='{"sequence":"ATG","unknown":9007199254740993}';assert.equal(mergeLinkedDraft(raw,{sequence:'GCT'},{sequence:'user-supplied'},{preserveCodonRaw:true}).text,raw);assert.equal(mergeLinkedDraft(raw,{sequence:'GCT'},{$dataset:'user-supplied'},{preserveCodonRaw:true}).text,raw);
});
