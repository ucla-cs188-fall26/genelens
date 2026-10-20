import {createHash} from 'node:crypto';
import {IGSR_EXACT_CANDIDATES,IGSR_CANDIDATE_REQUEST_LIMITS} from './igsr-candidate-request-plan.mjs';
const candidateIds=Object.freeze(IGSR_EXACT_CANDIDATES.map(row=>row.sourceSampleId));

export const IGSR_EXACT_IDS=Object.freeze(['HGDP00855','HGDP01012']);
export const IGSR_RECORD_LIMITS=Object.freeze({bytes:65536,deadlineMs:20000});
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const text=value=>typeof value==='string'&&value.length>0;
const responseHeaderNames=Object.freeze(['content-type','content-length','content-encoding','content-range','etag','last-modified','x-igsr-api','x-igsr-api-version']);

export function parseIgsrExactSample(rawBytes,requestedId){
 if(!IGSR_EXACT_IDS.includes(requestedId))throw Error('Sample ID is outside the exact metadata allowlist');
 return parseSample(rawBytes,requestedId);
}
function parseSample(rawBytes,requestedId){
 if(!(rawBytes instanceof Uint8Array)||rawBytes.byteLength>IGSR_RECORD_LIMITS.bytes)throw Error('Invalid bounded raw metadata bytes');
 const record=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(rawBytes));
 const source=record?._source;
 if(!plain(source)||source.name!==requestedId)throw Error('Exact requested _source.name is required');
 if(!Object.hasOwn(source,'biosampleId')||source.biosampleId!==null&&!text(source.biosampleId))throw Error('biosampleId must be a string or explicit null');
 if(!Array.isArray(source.synonyms)||source.synonyms.some(item=>!text(item)))throw Error('synonyms must be an explicit string array');
 if(!Array.isArray(source.relatedSample)||source.relatedSample.some(item=>!plain(item)||!text(item.relatedSampleName)||!text(item.relationship)))throw Error('relatedSample must be an explicit typed metadata array');
 return {status:'UNADJUDICATED_METADATA',requestedId,name:source.name,biosampleId:source.biosampleId,synonyms:[...source.synonyms],relatedSample:source.relatedSample.map(item=>({relatedSampleName:item.relatedSampleName,relationship:item.relationship})),nullAndEmptyMeaning:'Missing or empty metadata is not evidence of no alias, no relationship, or biological independence.',scientificAcceptance:false,eligibilityAssessed:false,rightsAssessed:false};
}

/** Inert until explicitly called with an injected fetch. Returns original bytes
 * for a later exclusive artifact writer; performs no filesystem publication.
 * Abort/race is a soft JS I/O clock, not certified native cancellation. */
export async function readIgsrExactSample(requestedId,{fetchImpl}={}){
 if(!IGSR_EXACT_IDS.includes(requestedId))throw Error('Sample ID is outside the exact metadata allowlist');
 return readSample(requestedId,fetchImpl,IGSR_RECORD_LIMITS.deadlineMs,false);
}

/** Candidate-only finite inventory; caller must supply the remaining batch
 * budget. HTTP failures retain bounded raw bodies as UNRESOLVED evidence.
 * No default fetch or alias/canonical-name substitution is permitted. */
export async function readIgsrCandidateSample(requestedId,{fetchImpl,remainingBatchSoftMs}={}){
 if(!candidateIds.includes(requestedId))throw Error('Sample ID is outside the candidate metadata allowlist');
 if(!Number.isSafeInteger(remainingBatchSoftMs)||remainingBatchSoftMs<=0||remainingBatchSoftMs>IGSR_CANDIDATE_REQUEST_LIMITS.batchSoftDeadlineMs)throw Error('Positive bounded remaining batch clock is required');
 return readSample(requestedId,fetchImpl,Math.min(IGSR_RECORD_LIMITS.deadlineMs,remainingBatchSoftMs),true);
}
async function readSample(requestedId,fetchImpl,deadlineMs,candidate){
 if(typeof fetchImpl!=='function')throw Error('An explicitly supplied metadata fetch implementation is required');
 const url=`https://www.internationalgenome.org/api/beta/sample/${encodeURIComponent(requestedId)}`;
 const controller=new AbortController(),startedAt=Date.now(),deadline=Error('IGSR metadata soft I/O deadline exceeded');
 let rejectDeadline,reader,response,complete=false,observedBytes=0,retainedBytes=0,actualHTTPstatus=null,finalURL=null;
 const selectedResponseHeaders={};
 const storage=Buffer.alloc(IGSR_RECORD_LIMITS.bytes),expired=new Promise((_,reject)=>{rejectDeadline=reject;});expired.catch(()=>{});
 const timer=setTimeout(()=>{controller.abort(deadline);rejectDeadline(deadline);},deadlineMs);
 const checkClock=()=>{if(controller.signal.aborted||Date.now()-startedAt>=deadlineMs)throw deadline;};
 const observation=()=>{const rawBytes=Buffer.from(storage.subarray(0,retainedBytes)),observedAt=Date.now();return {requestedId,url,actualHTTPstatus,finalURL,selectedResponseHeaders:{...selectedResponseHeaders},startedAt:new Date(startedAt).toISOString(),observedAt:new Date(observedAt).toISOString(),elapsedWallClockMs:observedAt-startedAt,clock:'JavaScript Date.now wall clock; not monotonic or a physical I/O completion guarantee',observedBytes,rawBytes,retainedBytes,sha256:sha256(rawBytes),bodyComplete:complete,rawIsCompleteBody:complete&&observedBytes===retainedBytes,softIoDeadlineMs:deadlineMs,hardKernelDeadline:false,cancellationCompletionCertified:false,scientificAcceptance:false};};
 try{
  response=await Promise.race([fetchImpl(url,{method:'GET',redirect:'error',signal:controller.signal,headers:{Accept:'application/json','Accept-Encoding':'identity'}}),expired]);checkClock();
  actualHTTPstatus=Number.isInteger(response.status)?response.status:null;
  if(typeof response.url!=='string'||response.url.length>2048)throw Error('Final response URL is missing or exceeds its provenance bound');
  finalURL=response.url;
  for(const name of responseHeaderNames){const value=response.headers?.get(name);if(value!==null&&value!==undefined){if(typeof value!=='string'||value.length>1024)throw Error(`Selected response header ${name} exceeds its provenance bound`);selectedResponseHeaders[name]=value;}}
  if(response.redirected||response.url!==url||(!candidate&&(response.status!==200||response.ok!==true)))throw Error('Only an exact nonredirected HTTP 200 response is accepted');
  if(candidate&&(!Number.isInteger(response.status)||response.status<200||response.status>599))throw Error('Invalid candidate HTTP response status');
  const get=name=>selectedResponseHeaders[name],range=get('content-range'),encoding=get('content-encoding'),type=get('content-type'),declared=get('content-length');
  if(range!==null&&range!==undefined)throw Error('Content-Range is forbidden');
  if(encoding!==null&&encoding!==undefined&&encoding.toLowerCase()!=='identity')throw Error('Only identity Content-Encoding is accepted');
  const jsonType=typeof type==='string'&&/^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i.test(type);
  if(!candidate&&!jsonType)throw Error('An application/json UTF-8 content type is required');
  if(declared!==null&&declared!==undefined&&(!/^\d+(?![\s\S])/.test(declared)||!Number.isSafeInteger(Number(declared))||Number(declared)>IGSR_RECORD_LIMITS.bytes))throw Error('Declared metadata body exceeds its exact byte bound');
  if(typeof response.body?.getReader!=='function')throw Error('A bounded readable byte stream is required');
  reader=response.body.getReader();
  while(true){
   const next=await Promise.race([reader.read(),expired]);checkClock();
   if(next.done){complete=true;break;}
   if(!(next.value instanceof Uint8Array))throw Error('A metadata body chunk must contain bytes');
   observedBytes+=next.value.byteLength;
   const retain=Math.min(next.value.byteLength,IGSR_RECORD_LIMITS.bytes-retainedBytes);
   storage.set(next.value.subarray(0,retain),retainedBytes);retainedBytes+=retain;
   if(observedBytes>IGSR_RECORD_LIMITS.bytes)throw Error('Observed metadata body exceeds its exact byte bound');
  }
  if(declared!==null&&declared!==undefined&&observedBytes!==Number(declared))throw Error('Declared and observed metadata body lengths differ');
  if(candidate&&(response.status!==200||response.ok!==true))throw Error('UNRESOLVED_HTTP_STATUS');
  if(candidate&&!jsonType)throw Error('UNRESOLVED_CONTENT_TYPE');
  const retained=observation();let metadata;
  try{metadata=parseSample(retained.rawBytes,requestedId);}catch(error){if(candidate){const failure=Error('UNRESOLVED_METADATA_IDENTITY_OR_SCHEMA');throw failure;}throw error;}
  checkClock();
  return {...retained,metadata};
 }catch(error){
  const failure=error instanceof Error?error:Error('Metadata transport rejected without an Error object');
  controller.abort(failure);failure.observation={...observation(),...(candidate?{candidateStatus:'UNRESOLVED',metadata:null}:{})};throw failure;
 }finally{
  clearTimeout(timer);
  // Cancellation requests are best effort and deliberately not awaited: a
  // stalled native stream cannot turn this into an unbounded cleanup wait.
  if(!complete){try{Promise.resolve(reader?reader.cancel():response?.body?.cancel?.()).catch(()=>{});}catch{}}
  try{reader?.releaseLock();}catch{}
 }
}
