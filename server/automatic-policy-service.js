import {armAutomaticPolicy,dispatchAutomaticActivation,recoverAutomaticPolicies} from './automatic-computation-policy.js';
import {buildAlphaFold3} from '../shared/alphafold.js';
const reject=(message,status=409)=>{throw Object.assign(new Error(message),{status});};
/** Server-owned execution: no panel lifecycle or mutable draft participates. */
export function createAutomaticPolicyService({getUser,config,submitAlphaFold,train,validateTraining,persist}) {
  function validate(workspace,userId,action,provider,input){
    if(!getUser(userId)||!workspace.members.includes(userId)||(workspace.owner!==userId&&workspace.roles?.[userId]==='viewer'))reject('Automatic policy owner is no longer authorized to compute in this workspace.');
    if(action==='alphafold3'){
      const current=config();
      if(provider!=='configured-af3'||!current.configured||input?.providerIdentity!==current.providerIdentity)reject('The explicitly authorized AlphaFold backend is unavailable or has changed.',503);
      try{buildAlphaFold3(input.input);}catch(error){reject(error.message,400);}
    }else if(action==='training'){
      if(provider!=='local-training')reject('Automatic training requires the local-training provider.',400);
      try{validateTraining(input);}catch(error){reject(error.message,400);}
    }else reject('No automatic adapter is registered for this action.',400);
  }
  async function execute({workspace,policy,input,userId,consent}){
    validate(workspace,userId,policy.action,policy.provider,input);
    if(consent!==true)reject('Automatic execution consent is absent.',400);
    if(policy.action==='alphafold3')return submitAlphaFold(workspace,{input:input.input,consent:true},userId,()=>persist(workspace.id));
    return train(workspace,getUser(userId),input);
  }
  const pending=new Map();
  function schedule(workspace,policy){
    const key=workspace.id+':'+policy.id;if(pending.has(key))return pending.get(key);
    const task=new Promise(resolve=>setImmediate(resolve)).then(()=>dispatchAutomaticActivation({workspace,policy,persist:()=>persist(workspace.id),execute})).catch(error=>({status:policy.activation.status,error:error.message})).finally(()=>pending.delete(key));pending.set(key,task);return task;
  }
  return {
    async arm(workspace,userId,body){validate(workspace,userId,body.action,body.provider,body.input);const policy=await armAutomaticPolicy({workspace,userId,body,persist:()=>persist(workspace.id)});schedule(workspace,policy);return policy;},
    recover:workspace=>recoverAutomaticPolicies({workspace,persist:()=>persist(workspace.id),execute}),
    wait:()=>Promise.all([...pending.values()]),
  };
}
