import test from 'node:test';
import assert from 'node:assert/strict';
import {selectAF3SubmissionEnvelope} from '../server/alphafold-submission-envelope.js';
import {computationInputHash,dispatchComputation} from '../server/computation-policy.js';

const providerIdentity='a'.repeat(64),providerContractHash='b'.repeat(64);
const input={name:'test',type:'protein',sequence:'ACDE',seed:1};
function fixture({legacy=false,status='completed'}={}){
 const envelope={input:structuredClone(input),providerIdentity,...legacy?{}:{providerContractHash}};
 const run={id:'request-original',workspaceId:'w',userId:'u',action:'alphafold3',provider:'configured-af3',input:envelope,inputHash:computationInputHash(envelope),status,...status==='completed'?{output:{id:'job-original',status:'completed'}}:{}};
 return {workspace:{id:'w',computationRuns:[run]},run,args:{userId:'u',input:structuredClone(input),requestId:run.id,...legacy?{}:{providerIdentity,providerContractHash}}};
}
function select(f,patch={}){return selectAF3SubmissionEnvelope({workspace:f.workspace,...f.args,...patch});}

test('fresh submissions use the caller contract, clone input and do not read server configuration',()=>{
 const workspace={id:'w'},args={workspace,userId:'u',input,providerIdentity,providerContractHash,requestId:'request-new'};
 const result=selectAF3SubmissionEnvelope(args);
 assert.equal(result.existing,false);assert.deepEqual(result.envelope,{input,providerIdentity,providerContractHash});assert.notEqual(result.envelope.input,input);
 result.envelope.input.sequence='TT';assert.equal(input.sequence,'ACDE');assert.equal(workspace.computationRuns,undefined);
 for(const field of ['providerIdentity','providerContractHash'])for(const invalid of [undefined,args[field]+'\n',args[field]+'\r\n'])assert.throws(()=>selectAF3SubmissionEnvelope({...args,[field]:invalid}),error=>error.status===409);
});

test('new-format original duplicate requires its exact original contract and raw input',()=>{
 const f=fixture(),before=structuredClone(f.run),result=select(f);
 assert.equal(result.existing,true);assert.deepEqual(result.envelope,f.run.input);assert.notEqual(result.envelope,f.run.input);assert.deepEqual(f.run,before);
 for(const patch of [{providerIdentity:'c'.repeat(64)},{providerContractHash:'d'.repeat(64)},{providerContractHash:undefined},{input:{...input,sequence:'AAAA'}}])assert.throws(()=>select(f,patch),error=>error.status===409);
});

test('legacy original duplicate keeps legacy format and cannot be promoted using current configuration',()=>{
 const f=fixture({legacy:true}),before=structuredClone(f.run);
 assert.deepEqual(select(f).envelope,f.run.input);assert.equal(Object.hasOwn(select(f).envelope,'providerContractHash'),false);
 assert.deepEqual(select(f,{providerIdentity}).envelope,f.run.input);
 assert.throws(()=>select(f,{providerContractHash}),error=>error.status===409);
 assert.throws(()=>select(f,{providerIdentity:'c'.repeat(64)}),error=>error.status===409);
 assert.deepEqual(f.run,before);
});

test('original identity never crosses actor workspace action or provider ownership',()=>{
 for(const patch of [{userId:'other'},{workspaceId:'other'},{action:'training'},{provider:'local-training'}]){
  const f=fixture();Object.assign(f.run,patch);assert.throws(()=>select(f),error=>error.status===409);
 }
 const f=fixture();f.workspace.computationRuns.push(structuredClone(f.run));assert.throws(()=>select(f),/ambiguous/);
});

test('tampered or unsupported original envelopes refuse without rewriting the saved run',()=>{
 for(const change of [run=>{run.input.input.sequence='TT';},run=>{run.inputHash='0'.repeat(64);},run=>{run.input.extra=true;run.inputHash=computationInputHash(run.input);},run=>{run.input.providerContractHash=null;run.inputHash=computationInputHash(run.input);}]){
  const f=fixture();change(f.run);const before=structuredClone(f.run);assert.throws(()=>select(f),error=>error.status===409);assert.deepEqual(f.run,before);
 }
});

test('actual reservation owner returns original terminal outputs without provider readiness or another dispatch',async()=>{
 for(const legacy of [false,true]){
  const f=fixture({legacy}),selected=select(f);let sideEffects=0;
  const result=await dispatchComputation({workspace:f.workspace,userId:'u',action:'alphafold3',provider:'configured-af3',input:selected.envelope,authorization:{requestId:f.run.id},persist:async()=>{sideEffects++;throw new Error('Unexpected persistence');},execute:async()=>{sideEffects++;throw new Error('Unexpected provider dispatch');}});
  assert.deepEqual(result,f.run.output);assert.equal(sideEffects,0);assert.equal(f.workspace.computationRuns.length,1);
 }
});

test('actual reservation owner keeps reserved and unknown original requests reconciliation-only',async()=>{
 for(const legacy of [false,true])for(const status of ['reserved','unknown']){
  const f=fixture({legacy,status}),selected=select(f);let sideEffects=0;
  await assert.rejects(dispatchComputation({workspace:f.workspace,userId:'u',action:'alphafold3',provider:'configured-af3',input:selected.envelope,authorization:{requestId:f.run.id},persist:async()=>{sideEffects++;},execute:async()=>{sideEffects++;}}),/Reconcile/);
  assert.equal(sideEffects,0);assert.equal(f.workspace.computationRuns.length,1);assert.equal(f.run.status,status);
 }
});

test('malformed request identities and non-object inputs reject before envelope admission',()=>{
 const f=fixture();for(const requestId of [null,'short','bad/slashes',123,f.run.id+'\n',f.run.id+'\r\n'])assert.throws(()=>select(f,{requestId}),error=>error.status===400);
 for(const value of [null,undefined,[],true,'ACDE'])assert.throws(()=>select(f,{input:value}),error=>error.status===400);
});
