import {armAutomaticPolicy,dispatchAutomaticActivation,recoverAutomaticPolicies} from './automatic-computation-policy.js';
import {normalizeSequence} from '../shared/alphafold.js';
import {prepareAF3ProviderSubmission} from './alphafold-submission-preparation.js';
import {af3ProviderContract} from './alphafold-provider-capabilities.js';
import {tools} from '../shared/examples.js';
import {computationInputHash} from './computation-policy.js';
import {sequenceRevision} from '../shared/coordinate-model.js';
import {optimizationExecutionContext,verifiedOptimizationSource} from '../shared/optimization-source.js';
import {captureOptimizationInvocation} from '../shared/optimization-invocation.js';
import {markPreDispatchRejection} from './execution-rejection.js';
import {af3ReservationPersist} from './alphafold-reservation-guard.js';
const reject=(message,status=409)=>{throw Object.assign(new Error(message),{status});};
/** Server-owned execution: no panel lifecycle or mutable draft participates. */
export function createAutomaticPolicyService({isStopping=()=>false,getUser,config,submitAlphaFold,train,validateTraining,submitProtein,solve,research,generate,validateGeneration,persist}) {
  const modelIdentity=model=>computationInputHash({id:model.id,inputHash:model.inputHash??null,manifest:model.manifest??null,baseModel:model.baseModel??null,completedAt:model.completedAt??null});
  function validate(workspace,userId,action,provider,input,context=null){
    if(!getUser(userId)||!workspace.members.includes(userId)||(workspace.owner!==userId&&workspace.roles?.[userId]==='viewer'))reject('Automatic policy owner is no longer authorized to compute in this workspace.');
    if(action==='alphafold3'){
      const current=config();
      if(provider!=='configured-af3')reject('Automatic AlphaFold requires the configured-af3 provider.',400);
      prepareAF3ProviderSubmission(input?.input,current,input,Date.now());
    }else if(action==='training'){
      if(provider!=='local-training')reject('Automatic training requires the local-training provider.',400);
      try{validateTraining(input);}catch(error){reject(error.message,400);}
    }else if(action==='protein-similarity'){
      if(provider!=='embl-ebi-blastp'||typeof submitProtein!=='function')reject('Protein search adapter is unavailable.',503);
      const sequence=normalizeSequence(input?.sequence,'protein');
      if(sequence.length<10||sequence.length>10000||typeof input.email!=='string'||input.email.trim().length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(input.email.trim()))reject('Protein search needs 10–10,000 amino acids and an explicit valid contact email.',400);
    }else if(action==='optimization'||action==='research'){
      if(provider!==(action==='optimization'?'local-optimizer':'local-research')||typeof(action==='optimization'?solve:research)!=='function')reject('Requested automatic computation adapter is unavailable.',503);
      const kinds=action==='optimization'?tools.map(tool=>tool[0]):['rare','tissue','nanopore'];
      if(!kinds.includes(input?.kind)||!input.input||typeof input.input!=='object'||Array.isArray(input.input))reject('Provide a registered tool and its explicit prepared dataset object.',400);
    }else if(action==='generation'){
      if(provider!=='local-generation'||typeof generate!=='function'||typeof validateGeneration!=='function')reject('Generation adapter is unavailable.',503);
      const model=workspace.state.models?.find(model=>model.id===input?.modelId);
      if(!model)reject('The prepared generation model does not belong to this workspace.',404);
      try{validateGeneration(model,input);}catch(error){reject(error.message,400);}
      if(context?.automaticModelIdentity&&context.automaticModelIdentity!==modelIdentity(model))reject('The explicitly prepared generation model identity has changed.');
    }else reject('No automatic adapter is registered for this action.',400);
  }
  async function execute({workspace,policy,run,input,userId,consent,context}){
    // Only synchronous checks before entering any scientific adapter prove no
    // submission occurred. Never include adapter execution in this catch.
    try {
      if(isStopping())reject('Server shutdown prevents a new automatic dispatch.',503);
      if(policy.action==='generation'&&!context?.automaticModelIdentity)reject('Prepared generation model provenance is missing.');
      if(policy.action==='alphafold3'){
        const recorded=context?.automaticProviderContract;
        if(!recorded||recorded.providerIdentity!==input?.providerIdentity||recorded.providerContractHash!==input?.providerContractHash)reject('Prepared AlphaFold provider provenance is missing or does not match the original input.');
        try{
          const verified=af3ProviderContract(recorded.providerIdentity,recorded.manifest);
          if(verified.providerContractHash!==recorded.providerContractHash||verified.capabilityHash!==recorded.capabilityHash)reject('Recorded AlphaFold provider declaration is inconsistent.');
        }catch{reject('Recorded AlphaFold provider declaration cannot be verified.');}
      }
      validate(workspace,userId,policy.action,policy.provider,input,context);
      if(consent!==true)reject('Automatic execution consent is absent.',400);
    } catch(error) { throw markPreDispatchRejection(error); }
    if(policy.action==='alphafold3'){
      const policyId=policy.id,activationId=policy.activation?.id,requestId=policy.activation?.requestId,inputHash=computationInputHash(input);
      return submitAlphaFold(workspace,{input:input.input,providerIdentity:input.providerIdentity,providerContractHash:input.providerContractHash,consent:true},userId,af3ReservationPersist({workspace,userId,run,persist:()=>persist(workspace.id),validate:()=>{
        if(isStopping())reject('Server shutdown prevents a new automatic dispatch.',503);
        const matches=(workspace.computationPolicies||[]).filter(current=>current.id===policyId),current=matches[0],activation=current?.activation;
        if(matches.length!==1||current.userId!==userId||current.action!=='alphafold3'||current.provider!=='configured-af3'||current.enabled!==true||!(current.expiresAt>Date.now())||activation?.id!==activationId||activation?.requestId!==requestId||current.inputHash!==inputHash||computationInputHash(activation.input)!==inputHash||activation.consent?.granted!==true||activation.consent.userId!==userId)reject('Automatic AlphaFold authorization changed before dispatch.');
        validate(workspace,userId,'alphafold3','configured-af3',input,context);
      }}));
    }
    if(policy.action==='protein-similarity')return submitProtein(workspace,{...input,consent:true},userId,()=>persist(workspace.id));
    if(policy.action==='optimization')return solve(input.kind,input.input);
    if(policy.action==='research')return research(input.kind,input.input,{workspaceId:workspace.id,runId:policy.activation.requestId});
    if(policy.action==='generation')return generate(workspace,getUser(userId),workspace.state.models.find(model=>model.id===input.modelId),input);
    return train(workspace,getUser(userId),input);
  }
  const pending=new Map();
  function preparedBody(workspace,body){
    if(body.action==='alphafold3'){
      const prepared=prepareAF3ProviderSubmission(body.input?.input,config(),body.input,Date.now());
      return {body:{...body,context:{...body.context,automaticProviderContract:prepared.providerContract}}};
    }
    if(body.action==='generation')return {body:{...body,context:{...body.context,automaticModelIdentity:modelIdentity(workspace.state.models.find(model=>model.id===body.input.modelId))}}};
    const source=body.context?.source;
    if(body.action!=='optimization')return {body};
    const state=workspace.state,revision=sequenceRevision(state);
    if(source&&(body.context.workspaceId!==workspace.id||source.genome!==state.genome||source.chrom!==state.chrom||source.start!==state.start||source.sequenceRevision!==revision.id))reject('Declared optimization source no longer matches the workspace identity and sequence revision. Relink the prepared input.',409);
    const context=source?{workspaceId:workspace.id,...optimizationExecutionContext(state),ownership:structuredClone(source.ownership??body.context.ownership??null)}:body.context;
    const invocation=Array.isArray(workspace.events)&&workspace.initial&&Number.isSafeInteger(workspace.revision)?captureOptimizationInvocation({workspaceId:workspace.id,workspaceRevision:workspace.revision,state,historyToken:{eventCount:workspace.events.length,headEventId:workspace.events.at(-1)?.id??null},sourceLinked:!!source&&verifiedOptimizationSource(body.input.kind,body.input.input,state)}):body.invocation;
    return {maxContextBytes:source?524288:65536,body:{...body,context,invocation}};
  }
  function schedule(workspace,policy){
    const key=workspace.id+':'+policy.id;if(pending.has(key))return pending.get(key);
    const task=new Promise(resolve=>setImmediate(resolve)).then(()=>dispatchAutomaticActivation({workspace,policy,persist:()=>persist(workspace.id),execute})).catch(error=>({status:policy.activation.status,error:error.message})).finally(()=>pending.delete(key));pending.set(key,task);return task;
  }
  return {
    async arm(workspace,userId,body){validate(workspace,userId,body.action,body.provider,body.input);const prepared=preparedBody(workspace,body);const policy=await armAutomaticPolicy({workspace,userId,...prepared,persist:()=>persist(workspace.id)});schedule(workspace,policy);return policy;},
    recover:workspace=>recoverAutomaticPolicies({workspace,persist:()=>persist(workspace.id),execute}),
    wait:()=>Promise.all([...pending.values()]),
  };
}
