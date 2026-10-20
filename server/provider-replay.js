import {observeJobStatus,jobInputHash} from './job-history.js';

const clone=value=>JSON.parse(JSON.stringify(value));
const pick=(value,fields)=>Object.fromEntries(fields.filter(key=>value[key]!==undefined).map(key=>[key,value[key]]));
const inputFields=['id','input','inputHash','sequence','database','provider','providerContract','backendKey','createdAt','userId'];
const stateFields=['status','remoteId','results','result','hits','noHits','parsingWarning','resultTruncated','error','pollError','cancellation','submissionState'];
/** Additive observations only. No backdating of legacy outputs, no execution.
 * Immutable input is stored once; output changes within a status are recorded. */
export function observeProviderReplay(workspace,job,options={}){
  const at=options.at??Date.now();observeJobStatus(job,{...options,at});
  if(!Number.isSafeInteger(workspace.revision)||workspace.revision<0)return;
  if(!job.replayInput){
    const input=pick(job,inputFields),serialized=JSON.stringify(input);
    job.replayInput=Buffer.byteLength(serialized)<=512_000?clone(input):{id:job.id,inputHash:job.inputHash,createdAt:job.createdAt,inputUnavailable:'Input exceeds historical snapshot byte budget; use the original immutable run archive.'};
  }
  let state=pick(job,stateFields),serialized=JSON.stringify(state);
  if(Buffer.byteLength(serialized)>256_000){
    const omitted=pick(state,['results','result','hits']);state=pick(state,stateFields.filter(key=>!['results','result','hits'].includes(key)));
    state.outputUnavailable={reason:'Historical output exceeds snapshot byte budget; current output is not substituted.',sha256:jobInputHash(omitted),bytes:Buffer.byteLength(JSON.stringify(omitted))};
  }
  if(Buffer.byteLength(JSON.stringify(state))>256_000){
    state={status:typeof job.status==='string'?job.status.slice(0,128):'unknown',observationUnavailable:{reason:'Historical observation metadata exceeds snapshot byte budget. Only the reported status is retained; errors, cancellation details and outputs are unavailable.',sha256:jobInputHash(pick(job,stateFields)),bytes:Buffer.byteLength(serialized)}};
  }
  const digest=jobInputHash(state),snapshots=(job.replaySnapshots||=[]);
  if(snapshots.at(-1)?.stateHash===digest)return;
  snapshots.push({schema:'biolens-provider-observation/1',observedAt:at,workspaceRevision:workspace.revision,workspaceId:workspace.id,source:options.source||'provider-observation',inputHash:job.inputHash||null,stateHash:digest,state:clone(state)});
  while(snapshots.length>32||Buffer.byteLength(JSON.stringify({input:job.replayInput,snapshots}))>2_000_000){
    if(snapshots.length<=2)break;
    const [removed]=snapshots.splice(1,1);job.replaySnapshotsOmitted=(job.replaySnapshotsOmitted||0)+1;
    job.replayOmittedFrom=Math.min(job.replayOmittedFrom??Infinity,removed.observedAt);job.replayOmittedThrough=Math.max(job.replayOmittedThrough??-Infinity,removed.observedAt);
  }
}
