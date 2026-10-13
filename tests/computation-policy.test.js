import {test} from 'node:test';
import assert from 'node:assert/strict';
import {addComputationPolicy,reserveComputation,dispatchComputation,reconcileComputationJob,computationInputHash} from '../server/computation-policy.js';

const input={sequence:'ACGT',provider:'test'}, action='alphafold3',provider='configured-af3';
function setup({maxRuns=2,maxConcurrent=1}={}){const workspace={id:crypto.randomUUID()};const policy=addComputationPolicy(workspace,'u',{name:'Test bounded input',action,provider,inputHash:computationInputHash(input),maxRuns,maxConcurrent,expiresAt:Date.now()+10000});return {workspace,policy};}
function request(policy,id='request_001'){return {action,provider,input,authorization:{trigger:'policy',policyId:policy.id,requestId:id}};}
test('explicit indeterminate or unrecognized adapter status retains unknown outcome budget',async()=>{for(const status of ['unknown','indeterminate','unsupported','NEW_PROVIDER_STATE']){const {workspace,policy}=setup();await dispatchComputation({workspace,userId:'u',...request(policy),persist:async()=>{},execute:async()=>({status})});assert.equal(workspace.computationRuns[0].status,'unknown');assert.throws(()=>reserveComputation(workspace,'u',request(policy,'different_request')),/unknown outcome/);}});
test('revocation during durable reservation prevents provider dispatch',async()=>{
  const {workspace,policy}=setup();let executions=0,persists=0;
  await assert.rejects(dispatchComputation({workspace,userId:'u',...request(policy),persist:async()=>{if(++persists===1)policy.enabled=false;},execute:async()=>{executions++;return {status:'completed'};}}),/revoked before execution/);
  assert.equal(executions,0);assert.equal(workspace.computationRuns[0].status,'failed');assert.equal(workspace.computationRuns.length,1);
});
test('expiry during second persistence prevents provider dispatch and does not create replacement identity',async()=>{
  const {workspace,policy}=setup();let executions=0,persists=0;
  const args={workspace,userId:'u',...request(policy),persist:async()=>{if(++persists===2)policy.expiresAt=Date.now()-1;},execute:async()=>{executions++;return {status:'completed'};}};
  await assert.rejects(dispatchComputation(args),/expired/);await assert.rejects(dispatchComputation(args),/already has/);assert.equal(executions,0);assert.equal(workspace.computationRuns.length,1);
});
test('no automatic computation without a matching policy; incompatible/expired/revoked scopes reject',()=>{
  const {workspace,policy}=setup();
  assert.throws(()=>reserveComputation(workspace,'u',{...request(policy),authorization:{trigger:'navigation'}}),/requires/);
  assert.throws(()=>reserveComputation(workspace,'u',{...request(policy),input:{sequence:'TTTT'}}),/does not match/);
  assert.throws(()=>reserveComputation(workspace,'other',request(policy)),/missing/);
  policy.expiresAt=Date.now()-1;assert.throws(()=>reserveComputation(workspace,'u',request(policy)),/expired/);
  policy.expiresAt=Date.now()+10000;policy.enabled=false;assert.throws(()=>reserveComputation(workspace,'u',request(policy)),/revoked/);
  assert.equal(workspace.computationRuns,undefined,'Rejected authorization does not initialize or mutate the ledger.');
});
test('reservation atomically enforces concurrency, budgets and stable idempotency identities',()=>{
  const {workspace,policy}=setup();
  const first=reserveComputation(workspace,'u',request(policy));
  assert.equal(reserveComputation(workspace,'u',request(policy)).existing,true);
  assert.throws(()=>reserveComputation(workspace,'u',request(policy,'request_002')),/outstanding/);
  first.run.status='completed';reserveComputation(workspace,'u',request(policy,'request_002')).run.status='completed';
  assert.throws(()=>reserveComputation(workspace,'u',request(policy,'request_003')),/exhausted/);
});
test('duplicate subscribers dispatch once and durable unknown outcomes never resubmit',async()=>{
  const {workspace,policy}=setup();let executions=0,persists=0,release;
  const gate=new Promise(resolve=>release=resolve);
  const args={workspace,userId:'u',...request(policy),persist:async()=>{persists++;},execute:async()=>{executions++;await gate;return {id:'provider1',status:'running'};}};
  const one=dispatchComputation(args),two=dispatchComputation(args);release();
  assert.deepEqual(await one,await two);assert.equal(executions,1);assert.ok(persists>=2);
  assert.equal(workspace.computationRuns[0].status,'submitted');
  reconcileComputationJob(workspace,{id:'provider1',status:'completed'});
  assert.equal(workspace.computationRuns[0].status,'completed');
  const broken={...args,...request(policy,'request_002'),execute:async()=>{executions++;throw new Error('ambiguous timeout');}};
  await assert.rejects(()=>dispatchComputation(broken),/ambiguous timeout/);
  await assert.rejects(()=>dispatchComputation(broken),/unknown outcome/);
  await assert.rejects(()=>dispatchComputation({...broken,authorization:{trigger:'user',requestId:'request_new'}}),/unknown outcome/);
  assert.equal(executions,2);assert.equal(workspace.computationRuns[1].status,'unknown');
});
test('immutable input snapshot is captured before dispatch and save failure never submits',async()=>{
  const workspace={id:'a'},original={sequence:'AAAA'};let executes=0;
  await assert.rejects(()=>dispatchComputation({workspace,userId:'u',action,provider,input:original,authorization:{requestId:'request_001',trigger:'user'},persist:async()=>{throw new Error('disk full');},execute:async()=>{executes++;}}),/disk full/);
  original.sequence='TTTT';assert.equal(workspace.computationRuns[0].input.sequence,'AAAA');assert.equal(executes,0);
});
test('failed and cancelled provider outcomes stay distinct from completed runs',async()=>{
  for(const status of ['failed','cancelled']){
    const workspace={id:crypto.randomUUID()};
    await dispatchComputation({workspace,userId:'u',action,provider,input,authorization:{requestId:'request_001'},persist:async()=>{},execute:async()=>({id:'job',status,error:status==='failed'?'Provider rejected input':null})});
    assert.equal(workspace.computationRuns[0].status,status);
    reconcileComputationJob(workspace,{id:'job',status});assert.equal(workspace.computationRuns[0].status,status);
  }
  const workspace={id:crypto.randomUUID()};
  await dispatchComputation({workspace,userId:'u',action,provider,input,authorization:{requestId:'request_001'},persist:async()=>{},execute:async()=>({id:'job',status:'failed',error:'Submission may have reached the backend; check it before retrying.'})});
  assert.equal(workspace.computationRuns[0].status,'unknown');
});
test('an HTTP status thrown inside an adapter is not proof that execution never began',async()=>{
  const workspace={id:crypto.randomUUID()},args={workspace,userId:'u',action,provider,input,persist:async()=>{}};
  await assert.rejects(()=>dispatchComputation({...args,authorization:{requestId:'request_no_consent'},execute:async()=>{throw Object.assign(new Error('Consent required'),{status:400});}}),/Consent/);
  assert.equal(workspace.computationRuns[0].status,'unknown');
  await assert.rejects(()=>dispatchComputation({...args,authorization:{requestId:'request_consented'},execute:async()=>({id:'remote1',status:'queued'})}),/outstanding/);
});
