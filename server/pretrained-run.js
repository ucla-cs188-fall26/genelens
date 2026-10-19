import {dispatchComputation} from './computation-policy.js';
import {generatePretrained} from './training.js';
import {validatePretrained} from '../shared/pretrained-input.js';
import {createAnalysisRun,finishRemoteAnalysisRun,canonicalInput} from '../shared/analysis-run.js';
import {applyAction} from '../shared/model.js';

/** Durable output precedes event recording. Retrying an unacknowledged request
 * records the same stored result, never executes the model again. */
export async function runPretrainedRecorded({workspace,user,body,persist,broadcast=()=>{},execute=generatePretrained}){
  let input;try{input=validatePretrained(body);}catch(error){error.status=400;throw error;}
  if(body.computation?.policyId||body.computation?.trigger&&body.computation.trigger!=='user')throw Object.assign(new Error('Pretrained inference requires an explicit manual request.'),{status:400});
  const requesterApplication=body.requesterApplication&&JSON.stringify(body.requesterApplication).length<=8192?structuredClone(body.requesterApplication):{name:'BioLens',status:'requester-not-recorded'};
  const result=await dispatchComputation({workspace,userId:user.id,action:'pretrained',provider:'local-pretrained',input,authorization:body.computation,persist,execute:async run=>{
    const created=await createAnalysisRun({module:'pretrained',input,workspaceId:workspace.id,scope:'scenario',modelVersion:input.model,outputType:'text',valueKind:'predicted'});
    const manifest={...created,id:run.id,createdAt:new Date(run.createdAt).toISOString(),requesterApplication};
    const output=await execute(workspace.id,structuredClone(input));
    return {...output,input:structuredClone(input),manifest:finishRemoteAnalysisRun(manifest,'completed',output)};
  }});
  const eventId=`pretrained-${result.manifest.id}`;
  let event=workspace.events.find(item=>item.id===eventId);
  const payload={kind:'pretrained',input:result.input,result:result.manifest.output,manifest:result.manifest};
  if(event&&(event.type!=='analysis'||event.userId!==user.id||canonicalInput(event.payload)!==canonicalInput(payload)))throw Object.assign(new Error('Recorded result event identity conflicts with existing history. The durable computation output remains available; no event was overwritten.'),{status:409});
  if(!event){
    event={id:eventId,type:'analysis',payload,userId:user.id,userName:user.name,color:user.color,time:Date.now(),revision:workspace.revision+1};
    workspace.state=applyAction(workspace.state,event);workspace.events.push(event);workspace.revision++;workspace.updatedAt=event.time;
  }
  // Also retry persistence when a previous event save was unacknowledged.
  const packet={type:'event',event:structuredClone(event),revision:event.revision};
  await persist();broadcast(packet);
  return result;
}
