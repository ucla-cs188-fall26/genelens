import test from 'node:test';
import assert from 'node:assert/strict';
import {readTissueExpressionPreparation as read,patchTissueExpressionField as patch,prepareTissueExpressionIdentity as identity,prepareTissueExpressionDeletion as remove,appendTissueExpression as append} from '../shared/tissue-expression-preparation.js';

test('expression is root-only and omitted empty and advanced DataFrame representations remain distinct',()=>{
 assert.equal(read('{}').status,'omitted');assert.equal(read('{}').rows,null);assert.equal(read('{"expression":[]}').count,0);
 assert.equal(read('{"expression":{"gene":["G"],"tissue":["blood"],"median_TPM":[2]}}').status,'unavailable');
 const raw='{"expression":[{"gene":"G","tissue":"blood","median_TPM":2}],"config":{"expression":[{"gene":"shadow"}]}}';const result=read(raw,0);assert.equal(result.ok,true);assert.deepEqual(result.path,['expression']);assert.equal(result.fields.find(field=>field.name==='gene').value,'G');
});

test('TPM and variability edits retain fractions original occurrence and opaque unknown bytes',()=>{
 const raw='{ "expression":[{"gene":"G","tissue":"blood","median_TPM":2e0,"vendor":900719925474099312345}],"unknown":{"x":1,"x":2} }';
 assert.equal(patch(raw,0,'median_TPM','2').text,raw);assert.equal(patch(raw,0,'median_TPM','0.125').text,raw.replace('"median_TPM":2e0','"median_TPM":0.125'));
 for(const field of ['median_TPM','expression_variability'])for(const draft of ['-1','1e999','-'])assert.equal(patch(raw,0,field,draft).ok,false);
 const source=patch(raw,0,'source','USER DECLARED');assert.equal(source.ok,true);assert.ok(source.text.includes('"vendor":900719925474099312345'));assert.equal(JSON.parse(source.text).expression[0].source,'USER DECLARED');
});

test('whole omitted variability column differs from missing cells without materializing a zero',()=>{
 const all='{"expression":[{"gene":"G","tissue":"blood","median_TPM":2}]}';assert.equal(read(all,0).variabilityColumnPresent,false);assert.equal(read(all,0).fields.find(field=>field.name==='expression_variability').provided,false);
 const partial='{"expression":[{"gene":"G","tissue":"blood","median_TPM":2},{"gene":"H","tissue":"blood","median_TPM":3,"expression_variability":0.2}]}';assert.equal(read(partial,0).variabilityColumnPresent,true);assert.match(read(partial,0).fields.find(field=>field.name==='expression_variability').error,/missing/i);
 assert.equal(append(partial,{gene:'I',tissue:'blood',median_TPM:1}).ok,false);assert.equal(append(all,{gene:'I',tissue:'blood',median_TPM:1}).ok,true);
});

test('pair edits are reviewed and reject exact duplicates without altering identifiers or other observations',()=>{
 const raw='{"expression":[{"gene":"G","tissue":"blood","median_TPM":2},{"gene":"H","tissue":"blood","median_TPM":3}]}';assert.equal(patch(raw,0,'gene','H').ok,false);assert.equal(identity(raw,0,'gene','H').ok,false);
 const result=identity(raw,0,'tissue','skin');assert.equal(result.ok,true);assert.equal(result.requiresReview,true);assert.equal(result.text,raw.replace('"tissue":"blood"','"tissue":"skin"'));assert.equal(JSON.parse(result.text).expression[1].tissue,'blood');
});

test('explicit expression add omits undeclared source and defaults while final deletion stays supplied empty',()=>{
 const added=append('{"unknown":900719925474099312345}',{gene:'G',tissue:'blood',median_TPM:0});assert.equal(added.ok,true);assert.deepEqual(JSON.parse(added.text).expression,[{gene:'G',tissue:'blood',median_TPM:0}]);assert.ok(added.text.includes('900719925474099312345'));
 const removed=remove(added.text,0);assert.equal(removed.ok,true);assert.equal(removed.requiresReview,true);assert.deepEqual(JSON.parse(removed.text).expression,[]);
 const raw='{"expression":[{"gene":"G","tissue":"blood","median_TPM":1,"median_TPM":2}]}';assert.equal(patch(raw,0,'median_TPM','3').ok,false);
});
