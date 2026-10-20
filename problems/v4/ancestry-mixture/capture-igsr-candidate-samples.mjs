// Explicit candidate metadata observation only. No CLI, default fetch, retry,
// alias-following, eligibility decision, genotype or scientific execution.
import {mkdir,open,realpath} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {readIgsrCandidateSample} from './read-igsr-exact-sample.mjs';
import {validateIGSRCandidateRequestPlan} from './igsr-candidate-request-plan.mjs';

const ROOT='D:/BioLens-Verification-Archive';
async function publish(file,bytes){const handle=await open(file,'wx',0o600);try{await handle.writeFile(bytes);await handle.sync();}finally{await handle.close();}}
function jsonBytes(value){const bytes=Buffer.from(JSON.stringify(value,null,2)+'\n');if(bytes.length>131072)throw Error('Candidate receipt exceeds its publication bound');return bytes;}

/** Shared actual serial loop; injected publication/clock permit generated tests
 * without real metadata/files/network. The exact plan validator proves content,
 * NOT metadata-byte verification or cryptographic origin of a caller object.
 * Publication failure aborts the batch; it can never authorize another request.
 */
export async function observeIgsrCandidateBatch(plan,{fetchImpl,publishOutcome,now=Date.now}={}){
  const snapshot=validateIGSRCandidateRequestPlan(plan);
  if(typeof fetchImpl!=='function'||typeof publishOutcome!=='function'||typeof now!=='function')throw Error('Explicit candidate transport, publication and clock functions are required');
  const started=now();if(!Number.isSafeInteger(started))throw Error('Invalid candidate batch clock');
  const results=[];let retained=0,stop=null;
  for(const request of snapshot.requests){
    const elapsed=now()-started;
    if(!Number.isSafeInteger(elapsed)||elapsed<0)stop??='BATCH_CLOCK_UNCERTAIN';
    else if(elapsed>=snapshot.limits.batchSoftDeadlineMs)stop??='BATCH_SOFT_DEADLINE';
    if(retained>=snapshot.limits.maxAggregateResponseBytes)stop??='BATCH_RETAINED_CAP';
    let observation=null,error=null,admitted=false;
    if(!stop){
      admitted=true;
      try{observation=await readIgsrCandidateSample(request.sourceSampleId,{fetchImpl,remainingBatchSoftMs:snapshot.limits.batchSoftDeadlineMs-elapsed});}
      catch(failure){observation=failure.observation??null;error=String(failure.message??'Candidate observation failed').slice(0,2000);}
    }
    const rawBytes=observation?.rawBytes??new Uint8Array();
    if(!(rawBytes instanceof Uint8Array)||rawBytes.byteLength>snapshot.limits.maxResponseBytes||retained+rawBytes.byteLength>snapshot.limits.maxAggregateResponseBytes)throw Error('Candidate raw retention exceeds exact aggregate bound');
    retained+=rawBytes.byteLength;
    const {rawBytes:ignored,...provenance}=observation??{};
    const result={requestedId:request.sourceSampleId,sourcePopulation:request.population,admitted,status:!admitted?'UNADMITTED':observation?.metadata?'UNADJUDICATED_METADATA':'UNRESOLVED',reason:stop??error,retainedBytes:rawBytes.byteLength,sha256:createHash('sha256').update(rawBytes).digest('hex')};
    const receipt={...provenance,...result,metadata:observation?.metadata??null,scientificAcceptance:false,eligibilityAssessed:false,rightsAssessed:false,independenceAssessed:false};
    await publishOutcome(request.sourceSampleId,rawBytes,receipt);
    results.push(result);
  }
  return {schema:'biolens-igsr-candidate-metadata-capture/1',plan:snapshot,planContentValidated:true,metadataByteGatePassedByCapture:false,results,totalRetainedBytes:retained,elapsedSoftWallClockMs:now()-started,allRequestsAdmitted:results.every(result=>result.admitted),scientificAcceptance:false,eligibilityAssessed:false,rightsAssessed:false,independenceAssessed:false,fitApproved:false,actualEntryGO:false,hardKernelDeadline:false,cancellationCompletionCertified:false};
}

export async function captureIgsrCandidateSamples(name,plan,{fetchImpl}={}){
  const snapshot=validateIGSRCandidateRequestPlan(plan); // Before filesystem await.
  if(typeof name!=='string'||!/^igsr-candidates-[a-zA-Z0-9-]{1,80}(?![\s\S])/.test(name))throw Error('An explicit fresh candidate capture name is required');
  if(typeof fetchImpl!=='function')throw Error('Explicit candidate metadata transport is required');
  const archive=await realpath(ROOT),parent=path.join(archive,'metadata');await mkdir(parent,{recursive:true});
  const resolved=await realpath(parent);if(path.relative(archive,resolved)!=='metadata')throw Error('Candidate output parent resolves outside the archive metadata child');
  const directory=path.join(resolved,name);await mkdir(directory);
  await publish(path.join(directory,'request-plan.json'),jsonBytes(snapshot));
  const summary=await observeIgsrCandidateBatch(snapshot,{fetchImpl,publishOutcome:async(id,rawBytes,receipt)=>{
    await publish(path.join(directory,id+'.raw'),rawBytes);
    await publish(path.join(directory,id+'.json'),jsonBytes({...receipt,rawFile:id+'.raw'}));
  }});
  await publish(path.join(directory,'summary.json'),jsonBytes({...summary,directory}));return {...summary,directory};
}
