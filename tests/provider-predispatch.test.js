import {test} from 'node:test';
import assert from 'node:assert/strict';
import {submitAlphaFoldJob} from '../server/alphafold.js';
import {submitProteinSearch} from '../server/protein-similarity.js';
import {dispatchComputation} from '../server/computation-policy.js';

test('provider reservation save failures prove no dispatch and release local job slots',async()=>{
  const previous=process.env.BIOLENS_AF3_URL;process.env.BIOLENS_AF3_URL='https://adapter.example';
  try {
    for(const [action,provider,submit,body,key] of [
      ['alphafold3','configured-af3',submitAlphaFoldJob,{consent:true,input:{name:'test',type:'protein',sequence:'MKL',seed:1,partners:[]}},'alphafoldJobs'],
      ['protein-similarity','embl-ebi-blastp',submitProteinSearch,{consent:true,sequence:'MKLMKLMKLMKL',email:'test@example.com'},'proteinSearchJobs'],
    ]) {
      const workspace={id:crypto.randomUUID()};let fetches=0;
      await assert.rejects(dispatchComputation({workspace,userId:'u',action,provider,input:body,authorization:{requestId:crypto.randomUUID()},persist:async()=>{},execute:()=>submit(workspace,body,'u',async()=>{throw new Error('disk full');},async()=>{fetches++;throw new Error('must not fetch');})}),/disk full/);
      assert.equal(fetches,0);assert.equal(workspace.computationRuns[0].status,'failed');
      assert.equal(workspace[key][0].status,'failed');assert.equal(workspace[key][0].submissionState,'not-dispatched');assert.equal(workspace[key][0].error,'disk full');
      assert.ok(workspace[key][0].id);assert.ok(workspace[key][0].inputHash);
    }
  } finally {if(previous===undefined)delete process.env.BIOLENS_AF3_URL;else process.env.BIOLENS_AF3_URL=previous;}
});

test('provider transport failures stay unknown after the same trusted validation passes',async()=>{
  const previous=process.env.BIOLENS_AF3_URL;process.env.BIOLENS_AF3_URL='https://adapter.example';
  try {
    for(const [action,provider,submit,body] of [
      ['alphafold3','configured-af3',submitAlphaFoldJob,{consent:true,input:{name:'test',type:'protein',sequence:'MKL',seed:1,partners:[]}}],
      ['protein-similarity','embl-ebi-blastp',submitProteinSearch,{consent:true,sequence:'MKLMKLMKLMKL',email:'test@example.com'}],
    ]) {
      const workspace={id:crypto.randomUUID()};let fetches=0;
      await dispatchComputation({workspace,userId:'u',action,provider,input:body,authorization:{requestId:crypto.randomUUID()},persist:async()=>{},execute:()=>submit(workspace,body,'u',async()=>{},async()=>{fetches++;throw Object.assign(new Error('proxy failure'),{status:503});})});
      assert.equal(fetches,1);assert.equal(workspace.computationRuns[0].status,'unknown');
    }
  } finally {if(previous===undefined)delete process.env.BIOLENS_AF3_URL;else process.env.BIOLENS_AF3_URL=previous;}
});
