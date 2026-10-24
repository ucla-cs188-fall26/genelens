import test from 'node:test';
import assert from 'node:assert/strict';
import {tools,examples} from '../shared/examples.js';
import {optimizerPreparationPresentation as present} from '../shared/optimizer-preparation-presentation.js';
test('exact18 mode checklists expose bounded presence metadata without copying values or authorizing Run',()=>{
 for(const [kind] of tools){
   const input={...examples[kind],privateUnknown:'never expose this value'},before=JSON.stringify(input),result=present(kind,input);
   assert.equal(result.status,'review',kind);assert.ok(result.rows.length>0&&result.rows.length<=3);
   assert.match(result.scope,/not validation|Presence is not validation/i);assert.ok(result.guidance.length>20);
   assert.ok(!JSON.stringify(result).includes('never expose'));assert.equal(JSON.stringify(input),before);
   assert.ok(!Object.hasOwn(result,'canRun'));assert.ok(!Object.hasOwn(result,'valid'));
 }
});
test('omitted defaults alternate inputs incomplete objects and unknown mode stay advisory',()=>{
 assert.equal(present('codon',{sequence:'ATG'}).rows.find(row=>row.key==='protein').status,'omitted');
 assert.match(present('codon',{sequence:'ATG'}).guidance,/protein or.*coding DNA/i);
 assert.equal(present('primer',{sequence:'ACGT'}).rows.find(row=>row.key==='candidates').status,'omitted');
 assert.match(present('primer',{}).guidance,/or supply candidates/);
 for(const input of [null,[],false,'unfinished'])assert.equal(present('assembly',input).status,'incomplete');
 assert.equal(present('assembly',{reads:[]}).rows[0].status,'empty array');
 assert.equal(present('assembly',{reads:null}).rows[0].status,'null');
 assert.equal(present('unknown',{}).status,'unavailable');
});
