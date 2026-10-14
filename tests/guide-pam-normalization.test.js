import test from 'node:test';import assert from 'node:assert/strict';import {eligibleCoverGuide} from '../shared/guide-eligibility.js';
test('all guide tasks accept case-equivalent exact NGG PAM without coercion or altered filters',()=>{
 for(const kind of ['crispr','minimal-guides','multiplex-crispr','population-crispr']){
  const guide={gc:.5,offTarget:0,efficiency:.8,pam:'aGg'},before=JSON.stringify(guide);assert.equal(eligibleCoverGuide(guide,{},kind),true);assert.equal(JSON.stringify(guide),before);
  for(const pam of [undefined,null,''])assert.equal(eligibleCoverGuide({...guide,pam},{},kind),true);
  for(const pam of ['TGA','NGG','AGG ',' AGG','UGG',{},['AGG'],42,0,false])assert.equal(eligibleCoverGuide({...guide,pam},{},kind),false);
  for(const override of [{gc:.2},{offTarget:.8},{unique:false},{localUnique:false},{localMatches:2},{motifs:['declared-avoid']}])assert.equal(eligibleCoverGuide({...guide,...override},{avoidMotifs:['declared-avoid']},kind),false);
  assert.equal(eligibleCoverGuide(guide,{requireGenomeWideUnique:true},kind),false);
 }
 assert.equal(eligibleCoverGuide({gc:.5,offTarget:0,efficiency:.1,pam:'agg'},{},'population-crispr'),false);
 let coercions=0;assert.equal(eligibleCoverGuide({gc:.5,pam:{toString(){coercions++;return 'AGG';}}},{},'crispr'),false);assert.equal(coercions,0);
});
