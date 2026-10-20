import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { alphaFoldConfig, submitAlphaFoldJob, pollAlphaFoldJob, cancelAlphaFoldJob } from '../server/alphafold.js';
import { jobInputHash } from '../server/job-history.js';
import { createAutomaticPolicyService } from '../server/automatic-policy-service.js';
import { computationInputHash, dispatchComputation, addComputationPolicy } from '../server/computation-policy.js';
import { installStructureRoutes } from '../server/structure-routes.js';

function manifest() { return {schema:'biolens-af3-provider-capabilities/1',provider:{id:'fixture',name:'Generated fixture only'},model:{name:'Fixture model',version:null},modelVersionStatus:'unknown',adapterVersion:'biolens-af3-http-jobs/1',input:{dialect:'alphafold3',versions:[1]},entities:['dna'],limits:{maxChains:1,maxTotalResidues:4,maxResiduesPerChain:{dna:4}},cancellation:{supported:true},declaration:{source:'Generated test, not an actual provider',reviewedAt:'2026-10-20T00:00:00.000Z',accessAndLicense:'operator-confirmed'}}; }
async function configured(fn) {
  const keys=['BIOLENS_AF3_URL','BIOLENS_AF3_CAPABILITIES','BIOLENS_AF3_TOKEN','BIOLENS_AF3_CANCEL_SUPPORTED'];
  const old=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
  process.env.BIOLENS_AF3_URL='http://127.0.0.1:9909/af3';process.env.BIOLENS_AF3_CAPABILITIES=JSON.stringify(manifest());
  delete process.env.BIOLENS_AF3_TOKEN;delete process.env.BIOLENS_AF3_CANCEL_SUPPORTED;
  try { await fn(); } finally { for(const key of keys)if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key]; }
}
function body() { const config=alphaFoldConfig();return {consent:true,providerIdentity:config.providerIdentity,providerContractHash:config.providerContractHash,input:{sequence:'>fixture\nac gt'}}; }
test('new admission snapshots before persistence and sends only original native scientific body',async()=>configured(async()=>{
  const workspace={id:crypto.randomUUID()};let saves=0,calls=0,snapshot;
  const job=await submitAlphaFoldJob(workspace,body(),'u',async()=>{saves++;if(saves===1){snapshot=JSON.stringify(workspace.alphafoldJobs[0].providerContract);assert.ok(Object.isFrozen(workspace.alphafoldJobs[0].providerContract.manifest));}},async(url,options)=>{
    calls++;assert.equal(saves,1);assert.deepEqual(Object.keys(JSON.parse(options.body)),['input']);assert.equal(JSON.parse(options.body).input.sequences[0].dna.sequence,'ACGT');
    assert.equal(JSON.stringify(workspace.alphafoldJobs[0].providerContract),snapshot);return Response.json({id:'fixture_job',status:'queued'});
  });
  assert.equal(calls,1);assert.equal(job.inputHash,jobInputHash(job.input));assert.equal(job.providerContract.manifest.model.version,null);assert.equal(JSON.stringify(job.providerContract),snapshot);
}));
test('missing, invalid, unverified, stale and over-limit new submissions dispatch zero requests',async()=>configured(async()=>{
  const expected=body();let calls=0;const fetcher=async()=>{calls++;throw Error('Must not dispatch');};
  for(const text of [undefined,'{"token":"private"}',JSON.stringify({...manifest(),declaration:{...manifest().declaration,accessAndLicense:'unverified'}})]){
    if(text===undefined)delete process.env.BIOLENS_AF3_CAPABILITIES;else process.env.BIOLENS_AF3_CAPABILITIES=text;
    assert.equal(alphaFoldConfig().submissionReady,false);
    await assert.rejects(submitAlphaFoldJob({},expected,'u',async()=>{},fetcher),error=>error.status===503);
  }
  process.env.BIOLENS_AF3_CAPABILITIES=JSON.stringify(manifest());
  await assert.rejects(submitAlphaFoldJob({}, {...body(),providerContractHash:'b'.repeat(64)},'u',async()=>{},fetcher),error=>error.status===409);
  await assert.rejects(submitAlphaFoldJob({}, {...body(),input:{sequence:'ACGTA'}},'u',async()=>{},fetcher),error=>error.status===400);
  assert.equal(calls,0);
}));
test('post-persistence model or endpoint changes refuse before HTTP and preserve original snapshot',async()=>configured(async()=>{
  for(const change of [()=>{const value=manifest();value.model.version='different';value.modelVersionStatus='declared';process.env.BIOLENS_AF3_CAPABILITIES=JSON.stringify(value);},()=>{process.env.BIOLENS_AF3_URL='http://127.0.0.1:9910/af3';}]){
    process.env.BIOLENS_AF3_URL='http://127.0.0.1:9909/af3';process.env.BIOLENS_AF3_CAPABILITIES=JSON.stringify(manifest());
    const workspace={id:crypto.randomUUID()};let calls=0,snapshot;
    await assert.rejects(submitAlphaFoldJob(workspace,body(),'u',async()=>{snapshot=JSON.stringify(workspace.alphafoldJobs[0].providerContract);change();},async()=>{calls++;}),error=>error.status===409);
    assert.equal(calls,0);assert.equal(workspace.alphafoldJobs[0].submissionState,'not-dispatched');assert.equal(JSON.stringify(workspace.alphafoldJobs[0].providerContract),snapshot);
  }
}));
test('legacy poll and explicit legacy cancellation survive absent or invalid declarations',async()=>configured(async()=>{
  const backendKey=alphaFoldConfig().providerIdentity;delete process.env.BIOLENS_AF3_CAPABILITIES;
  const workspace={id:crypto.randomUUID(),alphafoldJobs:[{id:'legacy',status:'queued',remoteId:'original',backendKey,input:{},createdAt:0}]};let calls=0;
  await pollAlphaFoldJob(workspace,'legacy',async()=>{},async()=>{calls++;return Response.json({status:'running'});});
  process.env.BIOLENS_AF3_CAPABILITIES='invalid';process.env.BIOLENS_AF3_CANCEL_SUPPORTED='true';
  assert.equal(alphaFoldConfig().legacyCancellationSupported,true);assert.equal(alphaFoldConfig().cancellationSupported,false);
  delete process.env.BIOLENS_AF3_CAPABILITIES;
  assert.equal(alphaFoldConfig().legacyCancellationSupported,true);assert.equal(alphaFoldConfig().submissionReady,false);assert.equal(alphaFoldConfig().cancellationSupported,false);
  await cancelAlphaFoldJob(workspace,'legacy',async()=>{},async()=>{calls++;return Response.json({id:'original',status:'cancelled'});});
  assert.equal(calls,2);assert.equal(workspace.alphafoldJobs[0].status,'cancelled');assert.equal(workspace.alphafoldJobs[0].providerContract,undefined);
}));
test('new cancellation requires captured AND current support, not unchanged model identity',async()=>configured(async()=>{
  const original=alphaFoldConfig();const workspace={id:crypto.randomUUID(),alphafoldJobs:[{id:'new',status:'running',remoteId:'original',backendKey:original.providerIdentity,providerContract:original.providerContract,input:{},createdAt:0}]};let calls=0;
  const changed=manifest();changed.cancellation.supported=false;process.env.BIOLENS_AF3_CAPABILITIES=JSON.stringify(changed);
  await assert.rejects(cancelAlphaFoldJob(workspace,'new',async()=>{},async()=>{calls++;}),error=>error.status===409);
  changed.cancellation.supported=true;changed.model.version='new-release';changed.modelVersionStatus='declared';process.env.BIOLENS_AF3_CAPABILITIES=JSON.stringify(changed);
  await cancelAlphaFoldJob(workspace,'new',async()=>{},async()=>{calls++;return Response.json({status:'cancelled'});});assert.equal(calls,1);
  workspace.alphafoldJobs.push({id:'unsupported-original',status:'running',remoteId:'other',backendKey:original.providerIdentity,providerContract:{...original.providerContract,manifest:{...original.manifest,cancellation:{supported:false}}}});
  await assert.rejects(cancelAlphaFoldJob(workspace,'unsupported-original',async()=>{},async()=>{calls++;}),error=>error.status===409);assert.equal(calls,1);
}));
test('post-persistence cancellation refusal is durably not-dispatched and reload can retry exactly once',async()=>configured(async()=>{
  const original=alphaFoldConfig();let durable,calls=0,saves=0;
  const workspace={id:crypto.randomUUID(),alphafoldJobs:[{id:'cancel-recheck',status:'running',remoteId:'original',backendKey:original.providerIdentity,providerContract:original.providerContract,input:{},createdAt:0}]};
  const changed=manifest();changed.cancellation.supported=false;
  await assert.rejects(cancelAlphaFoldJob(workspace,'cancel-recheck',async()=>{
    saves++;durable=structuredClone(workspace);
    if(saves===1){assert.equal(durable.alphafoldJobs[0].cancellation.status,'requested');process.env.BIOLENS_AF3_CAPABILITIES=JSON.stringify(changed);}
  },async()=>{calls++;throw Error('Must not send cancellation');}),error=>error.status===409);
  assert.equal(calls,0);assert.equal(saves,2);assert.equal(durable.alphafoldJobs[0].cancellation.status,'not-dispatched');
  const reloaded=structuredClone(durable);process.env.BIOLENS_AF3_CAPABILITIES=JSON.stringify(manifest());
  await cancelAlphaFoldJob(reloaded,'cancel-recheck',async()=>{durable=structuredClone(reloaded);},async()=>{calls++;return Response.json({status:'cancelled'});});
  assert.equal(calls,1);assert.equal(durable.alphafoldJobs[0].status,'cancelled');assert.equal(durable.alphafoldJobs[0].cancellation.status,'confirmed');
}));
test('failed refusal persistence preserves primary rejection and reports uncertain durable cancellation state',async()=>configured(async()=>{
  const original=alphaFoldConfig();let saves=0,calls=0,durable;
  const workspace={id:crypto.randomUUID(),alphafoldJobs:[{id:'cancel-persist-failure',status:'running',remoteId:'original',backendKey:original.providerIdentity,providerContract:original.providerContract,input:{},createdAt:0}]};
  await assert.rejects(cancelAlphaFoldJob(workspace,'cancel-persist-failure',async()=>{
    saves++;if(saves===1){durable=structuredClone(workspace);delete process.env.BIOLENS_AF3_CAPABILITIES;}else throw Error('Fixture refusal-save failure');
  },async()=>{calls++;}),error=>error.status===409&&/Cancellation support changed/.test(error.message));
  assert.equal(calls,0);assert.equal(saves,2);assert.equal(durable.alphafoldJobs[0].cancellation.status,'requested');
  assert.equal(workspace.alphafoldJobs[0].cancellation.status,'not-dispatched');assert.equal(workspace.alphafoldJobs[0].cancellation.persistenceError.status,'unconfirmed');
}));
test('initial cancellation persistence failure never claims a durable refusal repair or sends HTTP',async()=>configured(async()=>{
  const original=alphaFoldConfig(),primary=Error('Fixture initial-save failure');let saves=0,calls=0;
  const workspace={id:crypto.randomUUID(),alphafoldJobs:[{id:'cancel-initial-failure',status:'running',remoteId:'original',backendKey:original.providerIdentity,providerContract:original.providerContract,input:{},createdAt:0}]};
  await assert.rejects(cancelAlphaFoldJob(workspace,'cancel-initial-failure',async()=>{saves++;throw primary;},async()=>{calls++;}),error=>error===primary);
  assert.equal(saves,1);assert.equal(calls,0);assert.equal(workspace.alphafoldJobs[0].cancellation.status,'not-dispatched');assert.equal(workspace.alphafoldJobs[0].cancellation.persistenceError,undefined);
}));

for(const reason of ['revocation','expiry','owner','shutdown','activation','input','consent'])test(`automatic AF3 rechecks ${reason} after deferred adapter reservation persistence`,{timeout:5000},async()=>configured(async()=>{
  let enter,release,stopping=false,calls=0,held=false;
  const entered=new Promise(resolve=>enter=resolve),gate=new Promise(resolve=>release=resolve);
  const workspace={id:crypto.randomUUID(),owner:'u',members:['u'],state:{sequence:'ATG'}};
  const service=createAutomaticPolicyService({isStopping:()=>stopping,getUser:id=>({id}),config:alphaFoldConfig,
    submitAlphaFold:(w,b,u,persist)=>submitAlphaFoldJob(w,b,u,persist,async()=>{calls++;return Response.json({id:'remote',status:'queued'});}),
    persist:async()=>{if(workspace.alphafoldJobs?.length&&!held){held=true;enter();await gate;}}});
  const prepared=body(),input={input:prepared.input,providerIdentity:prepared.providerIdentity,providerContractHash:prepared.providerContractHash};
  const policy=await service.arm(workspace,'u',{name:'Deferred authorization',mode:'automatic-exact-once',action:'alphafold3',provider:'configured-af3',input,inputHash:computationInputHash(input),consent:true,confirmAutomatic:true,expiresAt:Date.now()+60000});
  try{
    await entered;
    if(reason==='revocation')policy.enabled=false;
    if(reason==='expiry')policy.expiresAt=0;
    if(reason==='owner')workspace.members=[];
    if(reason==='shutdown')stopping=true;
    if(reason==='activation')policy.activation.id=crypto.randomUUID();
    if(reason==='input')policy.activation.input.input.sequence='AAAA';
    if(reason==='consent')policy.activation.consent.granted=false;
  }finally{release();}
  await service.wait();assert.equal(calls,0);assert.equal(workspace.alphafoldJobs[0].submissionState,'not-dispatched');assert.equal(workspace.computationRuns[0].status,'failed');
}));

test('automatic AF3 persists a dispatched response even when policy is revoked during HTTP',async()=>configured(async()=>{
  const workspace={id:crypto.randomUUID(),owner:'u',members:['u'],state:{sequence:'ATG'}};let calls=0,durable;
  const service=createAutomaticPolicyService({getUser:id=>({id}),config:alphaFoldConfig,
    submitAlphaFold:(w,b,u,persist)=>submitAlphaFoldJob(w,b,u,persist,async()=>{calls++;workspace.computationPolicies[0].enabled=false;return Response.json({id:'remote',status:'queued'});}),
    persist:async()=>{durable=structuredClone(workspace);}});
  const prepared=body(),input={input:prepared.input,providerIdentity:prepared.providerIdentity,providerContractHash:prepared.providerContractHash};
  const policy=await service.arm(workspace,'u',{name:'Post-send revocation',mode:'automatic-exact-once',action:'alphafold3',provider:'configured-af3',input,inputHash:computationInputHash(input),consent:true,confirmAutomatic:true,expiresAt:Date.now()+60000});
  await service.wait();assert.equal(calls,1);assert.equal(policy.activation.status,'acknowledged');assert.equal(durable.alphafoldJobs[0].remoteId,'remote');assert.equal(durable.alphafoldJobs[0].status,'queued');assert.equal(durable.computationPolicies[0].enabled,false);
}));

test('poll rejects another remote ID without changing bound results and accepts omitted ID',async()=>configured(async()=>{
  const original=alphaFoldConfig(),contract=original.providerContract,results={original:true};
  const job={id:'poll-id',remoteId:'original',backendKey:original.providerIdentity,status:'running',results,providerContract:contract,cancellation:{status:'requested'}};
  const workspace={id:crypto.randomUUID(),alphafoldJobs:[job]};let saves=0;
  await assert.rejects(pollAlphaFoldJob(workspace,job.id,async()=>{saves++;},async()=>Response.json({id:'other',status:'completed',results:{foreign:true}})),error=>error.status===502);
  assert.equal(job.status,'running');assert.strictEqual(job.results,results);assert.strictEqual(job.providerContract,contract);assert.equal(job.remoteId,'original');assert.equal(job.cancellation.status,'requested');assert.match(job.pollError,/original remote job/);assert.equal(saves,1);
  job.lastPolledAt=0;
  await pollAlphaFoldJob(workspace,job.id,async()=>{saves++;},async()=>Response.json({status:'completed',results:{accepted:true}}));
  assert.equal(job.status,'completed');assert.deepEqual(job.results,{accepted:true});assert.equal(job.pollError,null);assert.equal(saves,2);
}));

for(const phase of ['revocation','expiry','shutdown','postdispatch'])test(`installed manual AF3 route reservation fence: ${phase}`,{timeout:5000},async()=>configured(async()=>{
  const workspace={id:crypto.randomUUID(),owner:'u',members:['u']},routes=[];
  const prepared=body(),input={input:prepared.input,providerIdentity:prepared.providerIdentity,providerContractHash:prepared.providerContractHash};
  const policy=addComputationPolicy(workspace,'u',{name:'One manual run',action:'alphafold3',provider:'configured-af3',inputHash:computationInputHash(input),maxRuns:1,maxConcurrent:1,expiresAt:Date.now()+60000});
  let enter,release,held=false,calls=0,durable,stopping=false;
  const entered=new Promise(resolve=>enter=resolve),gate=new Promise(resolve=>release=resolve);
  installStructureRoutes({get:()=>{},post:(path,...handlers)=>routes.push({path,handler:handlers.at(-1)})},{authorize:()=>{},limited:()=>{},workspace:()=>workspace,alphaFoldConfig,dispatchComputation,isStopping:()=>stopping,
    submitAlphaFoldJob:(w,b,u,persist)=>submitAlphaFoldJob(w,b,u,persist,async()=>{calls++;policy.enabled=false;return Response.json({id:'manual_remote',status:'queued'});}),
    save:async()=>{if(workspace.alphafoldJobs?.length&&!held){held=true;enter();await gate;}durable=structuredClone(workspace);}});
  const handler=routes.find(route=>route.path==='/api/workspaces/:id/alphafold/jobs').handler;
  const req={auth:{userId:'u'},body:{...prepared,computation:{trigger:'policy',policyId:policy.id,requestId:crypto.randomUUID()}}},res={status(){return this;},json(value){this.body=value;return this;}};
  const flight=handler(req,res);
  // Attach a rejection observer before releasing the deferred save.
  const outcome=flight.then(()=>null,error=>error);
  try{await entered;if(phase==='revocation')policy.enabled=false;if(phase==='expiry')policy.expiresAt=0;if(phase==='shutdown')stopping=true;}finally{release();}
  const error=await outcome;
  if(phase==='postdispatch'){
    assert.equal(error,null);assert.equal(calls,1);assert.equal(durable.alphafoldJobs[0].remoteId,'manual_remote');assert.equal(durable.computationRuns[0].status,'submitted');assert.equal(res.body.remoteId,'manual_remote');
  }else{
    assert.equal(error.status,phase==='shutdown'?503:409);assert.equal(calls,0);assert.equal(workspace.alphafoldJobs[0].submissionState,'not-dispatched');assert.equal(workspace.computationRuns[0].status,'failed');
  }
}));
