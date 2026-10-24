import test from 'node:test';
import assert from 'node:assert/strict';
import {readTissueRowPreparation as read,tissueRowFields,patchTissueRowField as patch,prepareTissueRowRename as rename,prepareTissueRowDeletion as remove,appendTissueRow as append} from '../shared/tissue-row-preparation.js';

test('effective supplied tissues preserve whole config override original ordinal and omitted rows',()=>{
 const raw='{"patient":{"tissues":[{"name":"shadow"}]},"config":{"tissues":[{"name":"blood","preparation_cost":100}]}}';
 const result=read(raw,0);assert.equal(result.ok,true);assert.deepEqual(result.path,['config','tissues']);assert.equal(result.count,1);assert.equal(result.rows[0].name,'blood');assert.deepEqual(result.shadowedPaths,[['patient','tissues']]);
 assert.deepEqual(tissueRowFields.map(field=>field.key),['name','invasiveness','collection_cost','preparation_cost','feasible','clinical_risk','turnaround']);
 assert.equal(read('{}').status,'omitted');assert.equal(read('{}').rows,null);assert.equal(read('{"tissues":[]}').count,0);
});

test('source-span scalar edits preserve shadow data lexical neighbors and actual fractional tissue bounds',()=>{
 const raw='{ "patient":{"tissues":[{"name":"blood","clinical_risk":1e0,"vendor":900719925474099312345}]},"unknown":{"x":1,"x":2} }';
 const result=patch(raw,0,'clinical_risk','0.125');assert.equal(result.ok,true);assert.equal(result.text,raw.replace('"clinical_risk":1e0','"clinical_risk":0.125'));assert.equal(patch(raw,0,'clinical_risk','1').text,raw);
 for(const key of ['invasiveness','collection_cost','preparation_cost','clinical_risk','turnaround']){
  assert.equal(patch(raw,0,key,'0.125').ok,true,key);for(const draft of ['-1','1e999','-'])assert.equal(patch(raw,0,key,draft).ok,false,key+draft);
 }
 assert.equal(patch(raw,0,'feasible',false).ok,true);assert.equal(JSON.parse(patch(raw,0,'feasible',false).text).patient.tissues[0].feasible,false);assert.equal(patch(raw,0,'feasible','false').ok,false,'boolean is not truthy string coercion');
});

test('name changes require explicit dependency review and do not rewrite expression or merge original rows',()=>{
 const raw='{"tissues":[{"name":"blood"},{"name":"muscle"}],"expression":[{"gene":"G","tissue":"blood","median_TPM":2}]}';
 assert.equal(patch(raw,0,'name','skin').ok,false);assert.equal(rename(raw,0,'muscle').ok,false);
 const result=rename(raw,0,'skin');assert.equal(result.ok,true);assert.equal(result.requiresReview,true);assert.equal(result.text,raw.replace('"name":"blood"','"name":"skin"'));assert.deepEqual(JSON.parse(result.text).expression,JSON.parse(raw).expression);assert.match(result.warning,/expression/i);
});

test('explicit deletion permits empty tissue arrays and append materializes only deliberate supplied fields',()=>{
 const raw='{"patient":{"tissues":[{"name":"blood","vendor":900719925474099312345}]},"expression":[]}';
 const removed=remove(raw,0);assert.equal(removed.ok,true);assert.equal(removed.requiresReview,true);assert.deepEqual(JSON.parse(removed.text).patient.tissues,[]);assert.deepEqual(JSON.parse(removed.text).expression,[]);
 const added=append('{"unknown":900719925474099312345}',{name:'skin',feasible:false});assert.equal(added.ok,true);assert.ok(added.text.includes('"unknown":900719925474099312345'));assert.deepEqual(JSON.parse(added.text).tissues,[{name:'skin',feasible:false}]);
 assert.equal(append('{"tissues":[{"name":"skin"}]}',{name:'skin'}).ok,false);
});

test('ambiguous duplicate fields malformed rows and unsupported advanced shapes refuse without replacing original text',()=>{
 for(const raw of ['{"tissues":null}','{"tissues":[null]}','{"tissues":[{"name":"blood","clinical_risk":1,"clinical_risk":2}]}','{"tissues":[],"tissues":[{"name":"blood"}]}']){
  const result=patch(raw,0,'clinical_risk','0.25');assert.equal(result.ok,false);assert.equal(result.text,raw);
 }
 const raw='{"tissues":[{"name":"blood","feasible":"false","vendor":"not silently discarded"}]}';assert.equal(read(raw,0).fields.find(field=>field.name==='feasible').advancedOnly,true);assert.ok(raw.includes('"vendor":"not silently discarded"'));
});
