import test from 'node:test';
import assert from 'node:assert/strict';
import {installStructureRoutes} from '../server/structure-routes.js';
import {dispatchComputation,computationInputHash} from '../server/computation-policy.js';
import {testAF3ProviderConfiguration} from './helpers/alphafold-provider-fixture.js';

function fixture(){
 const workspace={id:crypto.randomUUID(),owner:'u',computationRuns:[]},routes=[];
 const configured=testAF3ProviderConfiguration();let current=configured,configReads=0,saves=0,onSave=()=>{};
 const submissions=[];
 installStructureRoutes({get(){},post:(path,...handlers)=>routes.push({path,handlers})},{authorize(){},limited(){},workspace:()=>workspace,
  alphaFoldConfig:()=>{configReads++;if(current instanceof Error)throw current;return current;},dispatchComputation,save:async()=>{saves++;onSave();},
  submitAlphaFoldJob:async(w,body,userId)=>{submissions.push({w,body,userId});return {id:'job-recorded',status:'queued'};},getDatabase:()=>({workspaces:{}})});
 const body={input:{name:'Declared request',sequence:'ACGT'},providerIdentity:configured.providerIdentity,providerContractHash:configured.providerContractHash,consent:true,computation:{requestId:'request-original'}};
 const handler=routes.find(route=>route.path==='/api/workspaces/:id/alphafold/jobs').handlers.at(-1);
 return {workspace,configured,body,submissions,setConfig:value=>current=value,setOnSave:fn=>onSave=fn,get configReads(){return configReads;},get saves(){return saves;},
  async invoke(nextBody=body,userId='u'){const res={code:200,status(value){this.code=value;return this;},json(value){this.body=value;return this;}};await handler({body:nextBody,auth:{userId}},res);return res;}};
}
function original(f,{legacy=false,status='completed'}={}){
 const input={input:structuredClone(f.body.input),providerIdentity:f.body.providerIdentity,...legacy?{}:{providerContractHash:f.body.providerContractHash}};
 const run={id:f.body.computation.requestId,workspaceId:f.workspace.id,userId:'u',action:'alphafold3',provider:'configured-af3',input,inputHash:computationInputHash(input),status,...status==='completed'?{output:{id:'original-job',status:'completed'}}:{}};
 f.workspace.computationRuns.push(run);
 if(legacy){delete f.body.providerIdentity;delete f.body.providerContractHash;}
 return run;
}

test('new route submissions bind exact caller contract and server-owned immutable declaration context',async()=>{
 const f=fixture(),before=structuredClone(f.body),result=await f.invoke();
 assert.equal(result.code,202);assert.equal(f.submissions.length,1);assert.deepEqual(f.submissions[0].body,before);assert.notEqual(f.submissions[0].body.input,f.body.input);
 const run=f.workspace.computationRuns[0];
 assert.deepEqual(run.input,{input:before.input,providerIdentity:before.providerIdentity,providerContractHash:before.providerContractHash});
 assert.equal(run.context.providerContract.providerContractHash,before.providerContractHash);assert.equal(run.context.providerContract.manifest.model.version,null);
 assert.equal(f.submissions[0].userId,'u');assert.equal(f.submissions[0].w,f.workspace);
});

test('new route refusals precede budget reservation persistence or provider execution',async()=>{
 for(const kind of ['missing-contract','wrong-contract','no-consent','invalid-dna','unavailable']){
  const f=fixture();
  if(kind==='missing-contract')delete f.body.providerContractHash;
  if(kind==='wrong-contract')f.body.providerContractHash='0'.repeat(64);
  if(kind==='no-consent')f.body.consent=false;
  if(kind==='invalid-dna')f.body.input.sequence='ACNT';
  if(kind==='unavailable')f.setConfig({...f.configured,submissionReady:false,reason:'Fixture provider unavailable'});
  await assert.rejects(f.invoke(),error=>error.status===(kind==='unavailable'?503:['invalid-dna','no-consent'].includes(kind)?400:409));
  assert.equal(f.workspace.computationRuns.length,0);assert.equal(f.saves,0);assert.equal(f.submissions.length,0);
 }
});

test('legacy and contract-bound terminal duplicates reconcile without current provider configuration or consent renewal',async()=>{
 for(const legacy of [false,true]){
  const f=fixture(),run=original(f,{legacy}),before=structuredClone(run);f.body.consent=false;f.setConfig(new Error('Current provider must not be read on original reconciliation'));
  const result=await f.invoke();assert.equal(result.code,202);assert.deepEqual(result.body,run.output);assert.deepEqual(run,before);
  assert.equal(f.configReads,0);assert.equal(f.saves,0);assert.equal(f.submissions.length,0);assert.equal(f.workspace.computationRuns.length,1);
 }
});

test('original unknown and reserved requests remain reconciliation-only when current provider was removed',async()=>{
 for(const legacy of [false,true])for(const status of ['reserved','unknown']){
  const f=fixture(),run=original(f,{legacy,status}),before=structuredClone(run);f.setConfig(new Error('No provider readiness check on original reconciliation'));
  await assert.rejects(f.invoke(),/Reconcile/);assert.equal(f.configReads,0);assert.equal(f.submissions.length,0);assert.equal(f.saves,0);assert.deepEqual(run,before);
 }
});

test('wrong actor input or contract cannot reuse an original request identity',async()=>{
 for(const kind of ['actor','input','contract']){
  const f=fixture();original(f);if(kind==='input')f.body.input.sequence='TTTT';if(kind==='contract')f.body.providerContractHash='0'.repeat(64);
  await assert.rejects(f.invoke(f.body,kind==='actor'?'other':'u'),error=>error.status===409);assert.equal(f.configReads,0);assert.equal(f.submissions.length,0);assert.equal(f.saves,0);
 }
});

test('durable waits cannot replace the pinned submitted input with later mutable request data',async()=>{
 const f=fixture();f.setOnSave(()=>{f.body.input.sequence='TTTT';});await f.invoke();
 assert.equal(f.body.input.sequence,'TTTT');assert.equal(f.submissions[0].body.input.sequence,'ACGT');assert.equal(f.workspace.computationRuns[0].input.input.sequence,'ACGT');
});
