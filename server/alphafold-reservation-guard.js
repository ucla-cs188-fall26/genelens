import {computationInputHash} from './computation-policy.js';

// This is a dispatch-boundary check, not a second reservation/budget charge.
export function af3ReservationPersist({workspace,userId,run,persist,validate=()=>{}}){
  const policyId=run.policyId,inputHash=run.inputHash;
  let first=true;
  return async()=>{
    const reservation=first;first=false;
    await persist();
    if(!reservation)return; // Already-sent outcomes must remain persistable.
    const reject=()=>{throw Object.assign(new Error('AlphaFold authorization changed before dispatch.'),{status:409});};
    if(run.userId!==userId||run.action!=='alphafold3'||run.provider!=='configured-af3'||run.inputHash!==inputHash||computationInputHash(run.input)!==inputHash||run.policyId!==policyId)reject();
    if(!workspace.members?.includes(userId)||(workspace.owner!==userId&&workspace.roles?.[userId]==='viewer'))reject();
    if(policyId){
      const matches=(workspace.computationPolicies||[]).filter(policy=>policy.id===policyId),policy=matches[0];
      if(matches.length!==1||policy.userId!==userId||policy.action!=='alphafold3'||policy.provider!=='configured-af3'||policy.inputHash!==inputHash||policy.enabled!==true||!(policy.expiresAt>Date.now()))reject();
    }
    validate();
  };
}
