import test from 'node:test';import assert from 'node:assert/strict';import express from 'express';import {once} from 'node:events';
import {createAutomaticPolicyService} from '../server/automatic-policy-service.js';
import {installComputationPolicyRoutes,computationInputHash} from '../server/computation-policy.js';
import {armAutomaticPolicy} from '../server/automatic-computation-policy.js';
function fixture(){
  const workspace={id:crypto.randomUUID(),owner:'u',members:['u'],state:{sequence:'ATG'}},calls=[];let backend='original',saved;
  const service=createAutomaticPolicyService({getUser:id=>id==='u'?{id}:null,config:()=>({configured:true,providerIdentity:backend}),submitAlphaFold:async(w,body,userId)=>{calls.push({body,userId});return {id:'af-job',status:'queued'};},train:async(w,user,input)=>{calls.push({input,user});return {id:'training-job',status:'loading'};},validateTraining:input=>{if(!input.pairs?.length)throw new Error('pairs missing');},persist:async()=>{saved=structuredClone(workspace);}});
  const input={input:{name:'Prepared',type:'protein',sequence:'MKL',seed:1,partners:[]},providerIdentity:'original'};
  const body={mode:'automatic-exact-once',action:'alphafold3',provider:'configured-af3',name:'Pinned one shot',input,inputHash:computationInputHash(input),consent:true,confirmAutomatic:true,expiresAt:Date.now()+60000};
  return {workspace,service,calls,body,setBackend:value=>backend=value,get saved(){return saved;}};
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
    const f=fixture();await armAutomaticPolicy({workspace:f.workspace,userId:'u',body:f.body,persist:async()=>{}});
    if(reason==='membership')f.workspace.members=[];else f.setBackend('different');
    await f.service.recover(f.workspace);assert.equal(f.calls.length,0);assert.equal(f.workspace.computationPolicies[0].activation.status,'failed');await f.service.recover(f.workspace);assert.equal(f.calls.length,0);
  }
});
test('armed training recovers immutable prepared examples independent of current document',async()=>{
  const f=fixture(),input={pairs:[{function:'example',dna:'ATG'}]};
  await armAutomaticPolicy({workspace:f.workspace,userId:'u',body:{...f.body,action:'training',provider:'local-training',input,inputHash:computationInputHash(input)},persist:async()=>{}});
  f.workspace.state.sequence='CCC';await f.service.recover(f.workspace);assert.deepEqual(f.calls[0].input,input);assert.equal(f.workspace.state.sequence,'CCC');await f.service.recover(f.workspace);assert.equal(f.calls.length,1);
});
