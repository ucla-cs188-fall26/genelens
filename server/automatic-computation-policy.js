import crypto from 'node:crypto';
import {addComputationPolicy,computationInputHash,dispatchComputation} from './computation-policy.js';
import {verifyOptimizationInvocation} from './optimization-invocation.js';
import {optimizationExecutionContext} from '../shared/optimization-source.js';

export const AUTOMATIC_POLICY_MODE='automatic-exact-once';
const allowedActions=new Set(['alphafold3','training','protein-similarity','optimization','research','generation']);
function reject(message,status=409){throw Object.assign(new Error(message),{status});}

/** Explicit arming is a durable command, never inferred from a manual policy.
 * No provider work occurs here. Persist this returned policy before scheduling
 * dispatchAutomaticActivation. Inputs remain pinned, even if the document edits. */
export async function armAutomaticPolicy({workspace,userId,body,persist,now=Date.now(),maxContextBytes=65536}){
  if(body.confirmAutomatic!==true||body.consent!==true)reject('Explicit immediate-execution confirmation and computation/transmission consent are required.',400);
  if(!allowedActions.has(body.action))reject('This action has no registered automatic exact-input workflow.',400);
  if(!body.input||typeof body.input!=='object'||Array.isArray(body.input))reject('A complete prepared input snapshot is required.',400);
  const input=structuredClone(body.input),inputHash=computationInputHash(input);
  if(body.inputHash!==inputHash)reject('Prepared input does not match the explicitly authorized hash.',400);
  if(JSON.stringify(input).length>2_000_000)reject('Automatic prepared input exceeds the 2 MB limit.',400);
  if(Buffer.byteLength(JSON.stringify(body.context||null))>Math.min(maxContextBytes,524288))reject(`Automatic source context exceeds the ${Math.min(maxContextBytes,524288)/1024} KB provenance limit.`,400);
  const invocation=body.action==='optimization'&&body.invocation!=null?verifyOptimizationInvocation(workspace,body.invocation,input):null;
  if(invocation&&Buffer.byteLength(JSON.stringify(invocation))>Math.min(maxContextBytes,524288))reject(`Automatic original invocation exceeds the ${Math.min(maxContextBytes,524288)/1024} KB provenance limit.`,400);
  const policy=addComputationPolicy(workspace,userId,{name:body.name,action:body.action,provider:body.provider,inputHash,maxRuns:1,maxConcurrent:1,expiresAt:body.expiresAt},now);
  policy.mode=AUTOMATIC_POLICY_MODE;
  policy.activation={id:crypto.randomUUID(),requestId:crypto.randomUUID(),status:'armed',armedAt:now,input,context:structuredClone(body.context||null),consent:{granted:true,at:now,userId},interpretation:'One immutable prepared input; no DNA proposal acceptance and no automatic reactivation.'};
  if(invocation)policy.activation.invocation=invocation;
  try{await persist();}catch(error){policy.enabled=false;policy.activation.status='persistence-failed';throw error;}
  return policy;
}

/** execute receives the pinned snapshot, not a newly derived document input.
 * It must call the existing provider adapter and return its saved job/result. */
export async function dispatchAutomaticActivation({workspace,policy,userId=policy?.userId,persist,execute,now=Date.now()}){
  if(policy?.mode!==AUTOMATIC_POLICY_MODE||!policy.activation||policy.userId!==userId)reject('No explicit automatic activation for this user.');
  const activation=policy.activation;
  if(!['armed','dispatching'].includes(activation.status))return {status:activation.status,policyId:policy.id,requestId:activation.requestId,dispatched:false};
  if(!policy.enabled||policy.expiresAt<=now){activation.status=policy.enabled?'expired':'revoked';await persist();return {status:activation.status,dispatched:false};}
  if(activation.consent?.granted!==true||activation.consent.userId!==userId||computationInputHash(activation.input)!==policy.inputHash)reject('Automatic activation consent or immutable input identity is invalid.');
  if(typeof execute!=='function')reject('Automatic provider adapter is unavailable.',503);
  activation.status='dispatching';
  try{
    await persist();
    const output=await dispatchComputation({workspace,userId,action:policy.action,provider:policy.provider,input:activation.input,context:activation.context,invocation:activation.invocation,dispatchContext:policy.action==='optimization'?optimizationExecutionContext(workspace.state):activation.context,authorization:{trigger:'policy',policyId:policy.id,activationId:activation.id,requestId:activation.requestId},persist,
      execute:run=>execute({workspace,policy,run,input:structuredClone(activation.input),context:structuredClone(activation.context),consent:true,userId,persist})});
    activation.status='acknowledged';activation.jobId=output?.id||null;activation.updatedAt=Date.now();await persist();
    return {status:activation.status,policyId:policy.id,requestId:activation.requestId,output,dispatched:true};
  }catch(error){
    const run=workspace.computationRuns?.find(run=>run.id===activation.requestId);
    activation.status=run&&['reserved','running','submitted','unknown'].includes(run.status)?'needs-reconciliation':'failed';activation.error=error.message;activation.updatedAt=Date.now();
    try{await persist();}catch{}throw error;
  }
}

/** Restart/workspace recovery visits only explicitly armed activations. A prior
 * reservation with unknown outcome stays blocked; no fresh identity is created. */
export async function recoverAutomaticPolicies({workspace,persist,execute,now=Date.now()}){
  const outcomes=[];
  for(const policy of workspace.computationPolicies||[])if(policy.mode===AUTOMATIC_POLICY_MODE&&['armed','dispatching'].includes(policy.activation?.status)){
    try{outcomes.push(await dispatchAutomaticActivation({workspace,policy,persist,execute,now}));}catch(error){outcomes.push({policyId:policy.id,status:policy.activation.status,error:error.message});}
  }
  return outcomes;
}
