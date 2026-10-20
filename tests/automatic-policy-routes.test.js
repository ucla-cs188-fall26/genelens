import test from 'node:test';import assert from 'node:assert/strict';import express from 'express';import {once} from 'node:events';
import {createAutomaticPolicyService} from '../server/automatic-policy-service.js';
import {installComputationPolicyRoutes,computationInputHash} from '../server/computation-policy.js';
import {armAutomaticPolicy} from '../server/automatic-computation-policy.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
import {initialState,applyAction} from '../shared/model.js';
import {optimizationExecutionContext} from '../shared/optimization-source.js';
import {readFileSync} from 'node:fs';
import {testAF3Capabilities,testAF3ProviderConfiguration} from './helpers/alphafold-provider-fixture.js';
import {prepareAF3ProviderSubmission} from '../server/alphafold-submission-preparation.js';
function fixture({providerError=null}={}){
  const workspace={id:crypto.randomUUID(),owner:'u',members:['u'],state:{sequence:'ATG'}},calls=[];let backend='original',declaration=testAF3Capabilities(),saved;
  const service=createAutomaticPolicyService({getUser:id=>id==='u'?{id}:null,config:()=>testAF3ProviderConfiguration(backend,declaration),submitAlphaFold:async(w,body,userId)=>{calls.push({body,userId});if(providerError)throw providerError;return {id:'af-job',status:'queued'};},train:async(w,user,input)=>{calls.push({input,user});return {id:'training-job',status:'loading'};},validateTraining:input=>{if(!input.pairs?.length)throw new Error('pairs missing');},
    submitProtein:async(w,body,userId)=>{calls.push({body,userId});return {id:'blast-job',status:'queued'};},solve:async(kind,input)=>{calls.push({kind,input});return {candidate:'ATG'};},research:async(kind,input,context)=>{calls.push({kind,input,context});return {status:'completed',report:'saved'};},generate:async(w,user,model,input)=>{calls.push({model,input});return {sequence:'AAA'};},validateGeneration:(model,input)=>{if(model.status!=='complete'||!input.function)throw new Error('Invalid generation input');},persist:async()=>{saved=structuredClone(workspace);}});
  const configured=testAF3ProviderConfiguration(backend,declaration),input={input:{name:'Prepared',type:'protein',sequence:'MKL',seed:1,partners:[]},providerIdentity:configured.providerIdentity,providerContractHash:configured.providerContractHash};
  const providerSnapshot=prepareAF3ProviderSubmission(input.input,configured,input,Date.now()).providerContract;
  const body={mode:'automatic-exact-once',action:'alphafold3',provider:'configured-af3',name:'Pinned one shot',input,inputHash:computationInputHash(input),consent:true,confirmAutomatic:true,expiresAt:Date.now()+60000};
  return {workspace,service,calls,body,providerSnapshot,setBackend:value=>backend=value,setCapabilities:value=>declaration=value,get saved(){return saved;}};
}
test('automatic route requires explicit consent, executes once off-panel, lists bounded summaries and preserves DNA',async()=>{
  const f=fixture(),app=express();app.use(express.json());
  const authorize=(req,res,next)=>{req.auth={userId:req.headers['x-user']||'u'};next();};
  const workspace=req=>{if(!f.workspace.members.includes(req.auth.userId))throw Object.assign(new Error('not found'),{status:404});return f.workspace;};
  installComputationPolicyRoutes(app,{authorize,workspace,persist:async()=>{},createAutomatic:(w,id,body)=>f.service.arm(w,id,body)});
  app.use((error,req,res,next)=>res.status(error.status||400).json({error:error.message}));
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');const url=`http://127.0.0.1:${server.address().port}/api/workspaces/${f.workspace.id}/computation-policies`;
  const post=(body,user='u')=>fetch(url,{method:'POST',headers:{'content-type':'application/json','x-user':user},body:JSON.stringify(body)});
  try{
    assert.equal((await post(f.body,'outsider')).status,404);assert.equal((await post({...f.body,consent:false})).status,400);assert.equal(f.calls.length,0);
    const response=await post(f.body);assert.equal(response.status,201);await f.service.wait();assert.equal(f.calls.length,1);assert.equal(f.calls[0].body.consent,true);assert.equal(f.calls[0].body.input.sequence,'MKL');assert.equal(f.workspace.state.sequence,'ATG');
    const list=await (await fetch(url)).json();assert.equal(list.policies[0].activation.status,'acknowledged');assert.equal(list.policies[0].activation.input,undefined);
    await f.service.recover(f.workspace);assert.equal(f.calls.length,1);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
test('recovery checks current membership and original provider before dispatch, never retries rejected work',async()=>{
  for(const reason of ['membership','provider']){
    const f=fixture();await armAutomaticPolicy({workspace:f.workspace,userId:'u',body:{...f.body,context:{automaticProviderContract:f.providerSnapshot}},persist:async()=>{}});
    if(reason==='membership')f.workspace.members=[];else f.setBackend('different');
    await f.service.recover(f.workspace);assert.equal(f.calls.length,0);assert.equal(f.workspace.computationPolicies[0].activation.status,'failed');await f.service.recover(f.workspace);assert.equal(f.calls.length,0);
  }
});

test('provider-called 503 is not marked as a pre-dispatch validation failure',async()=>{
  const f=fixture({providerError:Object.assign(new Error('proxy lost response'),{status:503})});
  await f.service.arm(f.workspace,'u',f.body);await f.service.wait();
  assert.equal(f.calls.length,1);
  assert.equal(f.workspace.computationRuns[0].status,'unknown');
  assert.equal(f.workspace.computationPolicies[0].activation.status,'needs-reconciliation');
  await f.service.recover(f.workspace);assert.equal(f.calls.length,1);
});

test('AF3 automatic activations snapshot server declaration and forward the exact original provider contract',async()=>{
 const f=fixture();const policy=await f.service.arm(f.workspace,'u',{...f.body,context:{automaticProviderContract:{manifest:'untrusted client context'}}});
 const captured=structuredClone(policy.activation.context.automaticProviderContract);
 assert.equal(captured.providerContractHash,f.body.input.providerContractHash);assert.equal(captured.manifest.model.version,null);assert.equal(captured.manifest.modelVersionStatus,'unknown');
 await f.service.wait();assert.equal(f.calls.length,1);assert.equal(f.calls[0].body.providerIdentity,f.body.input.providerIdentity);assert.equal(f.calls[0].body.providerContractHash,f.body.input.providerContractHash);
 assert.deepEqual(f.workspace.computationRuns[0].context.automaticProviderContract,captured);
});

test('changed same-endpoint declarations and malformed original provider provenance never dispatch automatic AF3',async()=>{
 for(const kind of ['model','limits','unverified','recorded-manifest','missing-record']){
  const f=fixture(),policy=await f.service.arm(f.workspace,'u',f.body);
  if(kind==='recorded-manifest')policy.activation.context.automaticProviderContract.manifest.model.name='tampered';
  else if(kind==='missing-record')delete policy.activation.context.automaticProviderContract;
  else{const changed=testAF3Capabilities();if(kind==='model'){changed.model.version='next';changed.modelVersionStatus='declared';}if(kind==='limits')changed.limits.maxChains=1;if(kind==='unverified')changed.declaration.accessAndLicense='unverified';f.setCapabilities(changed);}
  await f.service.wait();assert.equal(f.calls.length,0);assert.equal(policy.activation.status,'failed');assert.equal(f.workspace.computationRuns[0].status,'failed');
  await f.service.recover(f.workspace);assert.equal(f.calls.length,0);
 }
});

test('unversioned legacy AF3 activation inputs are rejected before arming or provider submission',async()=>{
 const f=fixture(),input={input:f.body.input.input,providerIdentity:f.body.input.providerIdentity};
 await assert.rejects(f.service.arm(f.workspace,'u',{...f.body,input,inputHash:computationInputHash(input)}),error=>error.status===409);
 assert.equal(f.workspace.computationPolicies,undefined);assert.equal(f.calls.length,0);
});
test('armed training recovers immutable prepared examples independent of current document',async()=>{
  const f=fixture(),input={pairs:[{function:'example',dna:'ATG'}]};
  await armAutomaticPolicy({workspace:f.workspace,userId:'u',body:{...f.body,action:'training',provider:'local-training',input,inputHash:computationInputHash(input)},persist:async()=>{}});
  f.workspace.state.sequence='CCC';await f.service.recover(f.workspace);assert.deepEqual(f.calls[0].input,input);assert.equal(f.workspace.state.sequence,'CCC');await f.service.recover(f.workspace);assert.equal(f.calls.length,1);
});
test('remaining registered workflows use exact prepared inputs once and never accept DNA proposals',async()=>{
  for(const [action,provider,input] of [
    ['protein-similarity','embl-ebi-blastp',{sequence:'MPEPTIDEMPEPTIDE',email:'explicit@example.org'}],
    ['optimization','local-optimizer',{kind:'codon',input:{protein:'MK'}}],
    ['research','local-research',{kind:'tissue',input:{scenario:'explicit'}}],
    ['generation','local-generation',{modelId:'owned-model',function:'user research goal'}],
  ]){
    const f=fixture();f.workspace.state.models=[{id:'owned-model',status:'complete',inputHash:'original'}];
    const body={...f.body,action,provider,input,inputHash:computationInputHash(input)};
    const policy=await f.service.arm(f.workspace,'u',body);assert.equal(f.calls.length,0);input.changed='mutable user draft';await f.service.wait();assert.equal(f.calls.length,1);assert.equal(f.workspace.computationRuns[0].input.changed,undefined);assert.equal(f.workspace.state.sequence,'ATG');
    if(action==='protein-similarity')assert.equal(f.calls[0].body.consent,true);
    if(action==='research')assert.equal(f.calls[0].context.runId,policy.activation.requestId);
    await f.service.recover(f.workspace);assert.equal(f.calls.length,1);assert.ok(f.saved.computationRuns[0].output);
  }
});
test('unknown tool, missing dataset/email, foreign model and changed pinned checkpoint never execute',async()=>{
  for(const [action,provider,input] of [['optimization','local-optimizer',{kind:'made-up',input:{}}],['research','local-research',{kind:'tissue'}],['protein-similarity','embl-ebi-blastp',{sequence:'MPEPTIDEMPEPTIDE'}],['generation','local-generation',{modelId:'foreign',function:'goal'}]]){
    const f=fixture();await assert.rejects(f.service.arm(f.workspace,'u',{...f.body,action,provider,input,inputHash:computationInputHash(input)}));assert.equal(f.calls.length,0);assert.equal(f.workspace.computationPolicies,undefined);
  }
  const f=fixture();f.workspace.state.models=[{id:'owned',status:'complete',inputHash:'original'}];const input={modelId:'owned',function:'goal'};
  await f.service.arm(f.workspace,'u',{...f.body,action:'generation',provider:'local-generation',input,inputHash:computationInputHash(input)});f.workspace.state.models[0].inputHash='changed';await f.service.wait();assert.equal(f.calls.length,0);assert.equal(f.workspace.computationPolicies[0].activation.status,'failed');
});
test('declared optimization source captures authoritative 100kb context and stays pinned through edits',async()=>{
  const f=fixture();Object.assign(f.workspace.state,{genome:'hg38',chrom:'chr11',start:20,sequence:'A'.repeat(100000),reference:'C'.repeat(100000)});
  const input={kind:'motif',input:{sequence:'AAAA',motif:'AAA'}},source={genome:'hg38',chrom:'chr11',start:20,sequenceRevision:sequenceRevision(f.workspace.state).id,ownership:{sequence:'linked'}};
  const body={...f.body,action:'optimization',provider:'local-optimizer',input,inputHash:computationInputHash(input),context:{workspaceId:f.workspace.id,source}};
  const policy=await f.service.arm(f.workspace,'u',body);assert.equal(f.calls.length,0);assert.equal(policy.activation.context.sequence.length,100000);assert.equal(policy.activation.context.reference,'C'.repeat(100000));assert.equal(policy.activation.context.sequenceRevision,null,'legacy absence stays absent rather than manufacturing a partial map');
  f.workspace.state.sequence='TTT';f.workspace.state.chrom='chr2';await f.service.wait();assert.equal(f.workspace.computationRuns[0].context.sequence,'A'.repeat(100000));assert.equal(f.workspace.computationRuns[0].context.chrom,'chr11');assert.deepEqual(f.workspace.computationRuns[0].context.ownership,{sequence:'linked'});
});

test('optimization ledger contexts preserve full edited base maps, reference and canonical release aliases',async()=>{
 const source=readFileSync(new URL('../server/design-tool-routes.js',import.meta.url),'utf8');assert.match(source,/const context=optimizationExecutionContext\(w.state\);/);
 const f=fixture();f.workspace.state=applyAction(initialState(),{id:'source',type:'load',payload:{genome:'custom',chrom:'synthetic',start:100,sequence:'ATGAAACCC',tracks:[]}});
 f.workspace.state=applyAction(f.workspace.state,{id:'insertion',type:'edit',payload:{start:3,end:3,sequence:'GGG'}});f.workspace.state.sourceManifest={release:'declared-release'};
 const captured=optimizationExecutionContext(f.workspace.state);assert.equal(captured.reference,'ATGAAACCC');assert.equal(captured.sequence,'ATGGGGAAACCC');assert.equal(captured.sourceVersion,'declared-release');assert.deepEqual(captured.sequenceRevision,f.workspace.state.sequenceRevision);assert.notEqual(captured.sequenceRevision,f.workspace.state.sequenceRevision);
 const input={kind:'motif',input:{sequence:captured.sequence,pattern:'ATG'}},declared={genome:captured.genome,chrom:captured.chrom,start:captured.start,sequenceRevision:captured.sequenceRevision.id};
 const policy=await f.service.arm(f.workspace,'u',{...f.body,action:'optimization',provider:'local-optimizer',input,inputHash:computationInputHash(input),context:{workspaceId:f.workspace.id,source:declared}});
 assert.deepEqual(policy.activation.context.sequenceRevision,captured.sequenceRevision);assert.equal(policy.activation.context.sourceVersion,'declared-release');
 f.workspace.state.sequenceRevision.segments[0].id='later-map';f.workspace.state.sourceManifest.release='later-release';await f.service.wait();assert.equal(f.calls.length,1);
 assert.deepEqual(f.workspace.computationRuns[0].context.sequenceRevision,captured.sequenceRevision);assert.equal(f.workspace.computationRuns[0].context.reference,captured.reference);assert.equal(f.workspace.computationRuns[0].context.sourceVersion,'declared-release');
});
test('mismatched declared sources reject without scheduling; absent sources remain unanchored',async()=>{
  for(const changed of [{genome:'wrong'},{chrom:'wrong'},{start:12},{sequenceRevision:'old'}]){
    const f=fixture();Object.assign(f.workspace.state,{genome:'hg38',chrom:'chr1',start:10});const input={kind:'motif',input:{sequence:'ATG'}};
    const source={genome:'hg38',chrom:'chr1',start:10,sequenceRevision:sequenceRevision(f.workspace.state).id,...changed};
    await assert.rejects(f.service.arm(f.workspace,'u',{...f.body,action:'optimization',provider:'local-optimizer',input,inputHash:computationInputHash(input),context:{workspaceId:f.workspace.id,source}}),/no longer matches/);assert.equal(f.calls.length,0);assert.equal(f.workspace.computationPolicies,undefined);
  }
  const f=fixture(),input={kind:'motif',input:{sequence:'ATG'}};const policy=await f.service.arm(f.workspace,'u',{...f.body,action:'optimization',provider:'local-optimizer',input,inputHash:computationInputHash(input)});assert.equal(policy.activation.context,null);await f.service.wait();
  const large=fixture();Object.assign(large.workspace.state,{genome:'hg38',chrom:'chr1',start:0,sequence:'A'.repeat(300000),reference:'A'.repeat(300000)});const source={genome:'hg38',chrom:'chr1',start:0,sequenceRevision:sequenceRevision(large.workspace.state).id};await assert.rejects(large.service.arm(large.workspace,'u',{...large.body,action:'optimization',provider:'local-optimizer',input,inputHash:computationInputHash(input),context:{workspaceId:large.workspace.id,source}}),/512 KB/);assert.equal(large.calls.length,0);
});
