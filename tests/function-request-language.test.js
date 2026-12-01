import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {interpretFunctionRequest,describeInterpretation} from '../shared/function-request-language.js';
import {trainingExample} from '../shared/training-example.js';

const kinds=interpretation=>interpretation.constraints.map(constraint=>constraint.kind);

test('a restriction site named in plain English becomes the phrasing the model was taught',()=>{
 const read=interpretFunctionRequest('I need a short piece of DNA with an EcoRI site in it');
 assert.deepEqual(kinds(read),['restriction-site']);
 assert.equal(read.canonicalFunction,'DNA containing the EcoRI recognition site GAATTC');
 assert.ok(trainingExample.pairs.some(pair=>pair.function===read.canonicalFunction),'the submitted text must match a taught phrasing exactly');
 assert.equal(read.ready,true);
 assert.deepEqual(read.questions,[]);
});

test('the recognition sequence alone is recognised as the same site',()=>{
 const read=interpretFunctionRequest('put GAATTC somewhere in it');
 assert.equal(read.canonicalFunction,'DNA containing the EcoRI recognition site GAATTC');
 assert.match(read.constraints[0].detail,/by sequence/);
});

test('a peptide in one-letter codes is read, and several requirements are kept in one request',()=>{
 const read=interpretFunctionRequest('DNA with a BamHI site that encodes the peptide MALA, about 60 bases long, around 45% GC');
 assert.deepEqual(kinds(read),['restriction-site','peptide','length','gc']);
 assert.equal(read.canonicalFunction,'DNA containing the BamHI recognition site GGATCC; Encode the peptide MALA; about 60 bases long; around 45% GC content');
 assert.ok(trainingExample.pairs.some(pair=>pair.function==='Encode the peptide MALA'));
});

test('three-letter amino-acid names are reported as unread instead of guessed',()=>{
 const read=interpretFunctionRequest('a protein starting Met-Ala-Leu-Ala');
 assert.deepEqual(kinds(read),[]);
 assert.equal(read.unread[0].kind,'peptide');
 assert.ok(read.questions.some(question=>question.includes('MALA')));
 assert.equal(read.ready,false);
});

test('nothing recognised is passed on exactly as written, never silently changed',()=>{
 const said='make something that glows in the dark';
 const read=interpretFunctionRequest(said);
 assert.deepEqual(read.constraints,[]);
 assert.equal(read.canonicalFunction,said);
 assert.ok(read.questions.some(question=>question.includes('could not find')));
});

test('an element the model was never taught is named as a limit, not refused',()=>{
 const read=interpretFunctionRequest('a strong promoter upstream of an EcoRI site');
 assert.deepEqual(kinds(read),['restriction-site']);
 assert.equal(read.unread[0].kind,'element');
 assert.ok(read.questions.some(question=>question.includes('not part of what this model was taught')));
});

test('an empty request asks for one instead of inventing a constraint',()=>{
 for(const value of ['','   ',null,undefined,42]){
  const read=interpretFunctionRequest(value);
  assert.equal(read.canonicalFunction,'');
  assert.equal(read.ready,false);
  assert.equal(read.questions.length,1);
 }
});

test('out-of-range numbers are left out rather than clamped into a constraint',()=>{
 assert.deepEqual(kinds(interpretFunctionRequest('EcoRI site, 140% GC')),['restriction-site']);
 assert.deepEqual(kinds(interpretFunctionRequest('EcoRI site, 0 bases')),['restriction-site']);
});

test('what the chat says back counts the requirements it actually read',()=>{
 assert.match(describeInterpretation(interpretFunctionRequest('an EcoRI site')),/^I read one requirement: include the EcoRI site\.$/);
 assert.match(describeInterpretation(interpretFunctionRequest('an EcoRI site encoding peptide MGGG')),/^I read 2 requirements: /);
 assert.match(describeInterpretation(interpretFunctionRequest('a protein called Met-Ala')),/could not read a constraint/);
 assert.match(describeInterpretation(interpretFunctionRequest('')),/Tell me what the DNA should do/);
});

test('the chat only fills the existing request field; it never submits',async()=>{
 const chat=await readFile(new URL('../src/FunctionRequestChat.jsx',import.meta.url),'utf8');
 for(const forbidden of ['api(','fetch(','/generate','prepareGenerationSubmission'])assert.ok(!chat.includes(forbidden),`the chat must not call ${forbidden}`);
 assert.ok(chat.includes('onUse(latest.interpretation.canonicalFunction)'));
 const panel=await readFile(new URL('../src/TrainingPanel.jsx',import.meta.url),'utf8');
 assert.ok(panel.includes('<FunctionRequestChat'));
 assert.ok(panel.includes('aria-label="Desired function"'),'the technical field stays, editable, as the record of what is sent');
});
