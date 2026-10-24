import test from 'node:test';
import assert from 'node:assert/strict';
import * as candidate from '../shared/tissue-candidate-preparation.js';
const raw='{ "patient":{"candidate_genes":[{"gene":"shadow","prior":1}]},"config":{"candidate_genes":[{"gene":"A","prior":0.4,"vendor":900719925474099312345},{"gene":"B","prior":0.3}]},"expression":[{"gene":"A","tissue":"blood","median_TPM":5}],"unknown":{"x":1,"x":2} }';
test('effective whole config override and original field defaults stay explicit and unchanged',()=>{
 const result=candidate.readTissueCandidatePreparation(raw);assert.equal(result.ok,true);assert.deepEqual(result.path,['config','candidate_genes']);assert.deepEqual(result.shadowedPaths,[['patient','candidate_genes']]);assert.equal(result.count,2);assert.equal(result.rows[0].gene,'A');assert.equal(result.expressionSource,'supplied');
 const omitted=candidate.readTissueCandidatePreparation('{}');assert.equal(omitted.status,'omitted');assert.equal(omitted.rows,null);assert.equal(omitted.count,null);
});
test('exact selected field edits preserve all opaque source bytes and actual fractional threshold',()=>{
 const result=candidate.patchTissueCandidateField(raw,0,'min_reads','1.5');assert.equal(result.ok,true);assert.ok(result.text.includes('"gene":"shadow","prior":1'));assert.ok(result.text.includes('"vendor":900719925474099312345'));assert.ok(result.text.includes('"unknown":{"x":1,"x":2}'));assert.deepEqual(JSON.parse(result.text).expression,JSON.parse(raw).expression);assert.equal(JSON.parse(result.text).config.candidate_genes[0].min_reads,1.5);
 for(const [key,value] of [['prior','1.01'],['clinical_weight','-1'],['min_reads','0.99'],['transcript_abundance','-1'],['abnormality','invented']])assert.equal(candidate.patchTissueCandidateField(raw,0,key,value).ok,false,key);
});
test('aggregate prior includes omitted producer defaults and exact1e-8 tolerance without renormalizing',()=>{
 const text='{"candidate_genes":[{"gene":"A","prior":0.9},{"gene":"B"}]}';
 assert.equal(candidate.patchTissueCandidateField(text,0,'prior','0.900000001').ok,true);
 assert.equal(candidate.patchTissueCandidateField(text,0,'prior','0.9000001').ok,false);
 const lexical='{"candidate_genes":[{"gene":"","prior":4e-1},{"gene":"B","prior":0.3}]}';assert.equal(candidate.patchTissueCandidateField(lexical,0,'prior','0.4').text,lexical);
});
test('rename is reviewed expression dependency and deletion preserves chosen original survivor bytes',()=>{
 const renamed=candidate.prepareTissueCandidateRename(raw,0,'C');assert.equal(renamed.ok,true);assert.match(renamed.review.message,/expression/i);assert.equal(JSON.parse(renamed.text).config.candidate_genes[0].gene,'C');assert.deepEqual(JSON.parse(renamed.text).expression,JSON.parse(raw).expression);
 assert.equal(candidate.prepareTissueCandidateRename(raw,0,'B').ok,false);
 const deleted=candidate.prepareTissueCandidateDeletion(raw,1);assert.equal(deleted.ok,true);assert.ok(deleted.text.includes('"vendor":900719925474099312345'));assert.deepEqual(JSON.parse(deleted.text).expression,JSON.parse(raw).expression);
 assert.equal(candidate.prepareTissueCandidateDeletion('{"candidate_genes":[{"gene":""}]}',0).ok,false);
});
test('append is explicit no default rows and ambiguous paths or selected keys refuse',()=>{
 const result=candidate.appendTissueCandidate('{}',{gene:'',prior:0.2});assert.equal(result.ok,true);assert.deepEqual(JSON.parse(result.text).candidate_genes,[{gene:'',prior:0.2}]);
 assert.equal(candidate.appendTissueCandidate('{"candidate_genes":[{"gene":"A","prior":1}]}',{gene:'B'}).ok,false);
 assert.equal(candidate.patchTissueCandidateField('{"candidate_genes":[{"gene":"A","prior":0.1,"prior":0.2}]}',0,'prior','0.3').ok,false);
 assert.equal(candidate.patchTissueCandidateField('{"patient":{},"config":{"candidate_genes":[],"candidate_genes":[]}}',0,'prior','0.2').ok,false);
});
