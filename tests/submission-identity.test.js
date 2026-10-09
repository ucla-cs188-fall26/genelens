import {test} from 'node:test';
import assert from 'node:assert/strict';
import {submissionDefinitelyRejected} from '../shared/submission-identity.js';
import {submitAlphaFoldJob} from '../server/alphafold.js';

test('only known pre-dispatch rejections allow a new client request identity',()=>{
  for(const status of [400,429,503])assert.equal(submissionDefinitelyRejected({status}),true);
  for(const status of [409,502,500,undefined])assert.equal(submissionDefinitelyRejected({status}),false);
  assert.equal(submissionDefinitelyRejected(new TypeError('Failed to fetch')),false);
});
test('AF3 input validation is HTTP400 and occurs before provider dispatch or job persistence',async()=>{
  const previous=process.env.BIOLENS_AF3_URL;process.env.BIOLENS_AF3_URL='http://127.0.0.1:9';
  let dispatched=0,persisted=0;const workspace={id:'invalid-input'};
  try{
    await assert.rejects(()=>submitAlphaFoldJob(workspace,{consent:true,input:{name:'invalid',type:'dna',sequence:'XXX'}},'u',async()=>{persisted++;},async()=>{dispatched++;}),error=>error.status===400);
    assert.equal(dispatched,0);assert.equal(persisted,0);assert.equal(workspace.alphafoldJobs,undefined);
  }finally{if(previous===undefined)delete process.env.BIOLENS_AF3_URL;else process.env.BIOLENS_AF3_URL=previous;}
});
