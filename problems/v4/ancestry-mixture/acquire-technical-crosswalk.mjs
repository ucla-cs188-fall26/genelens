import * as fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {win32} from 'node:path';

export const REF_URL='https://api.github.com/repos/igsr/1000Genomes_data_indexes/git/ref/heads/master';
export const OUTPUT_DIRECTORY='D:\\BioLens-Verification-Archive\\technical-crosswalk-acquisition-v1';
export const ACQUISITION_LIMITS=Object.freeze({refBytes:65536,indexBytes:1048576,totalRawBytes:1114112,outputBytes:4194304,deadlineMs:20000});
const indexPath='data_collections/simons_diversity_data/simons_diversity_wgs.sequence.index';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=value=>Buffer.from(JSON.stringify(value,null,2)+'\n');
export function parsePinnedRef(bytes){
 const record=JSON.parse(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes));
 if(record.ref!=='refs/heads/master'||record.object?.type!=='commit'||!/^[0-9a-f]{40}$/.test(record.object.sha||''))throw Error('Unexpected GitHub ref/commit schema');
 return record.object.sha;
}
export async function acquireTechnicalCrosswalk({rootGo=false,outputDirectory=OUTPUT_DIRECTORY,fetchImpl=globalThis.fetch,io=fs}={}){
 const sourceUrls=[new URL('./acquire-technical-crosswalk.mjs',import.meta.url),new URL('./inspect-technical-crosswalk.mjs',import.meta.url)];
 if(rootGo!==true)throw Error('Separate root metadata-acquisition GO required');
 if(typeof outputDirectory!=='string'||win32.resolve(outputDirectory).toLowerCase()!==OUTPUT_DIRECTORY.toLowerCase())throw Error('Only fixed fresh capture leaf permitted');
 // The controlled archive parent must not be changed concurrently. These are
 // preflight checks, not a claim of handle-relative Windows path isolation.
 for(const path of ['D:\\','D:\\BioLens-Verification-Archive']){
  const stat=await io.lstat(path);if(!stat.isDirectory()||stat.isSymbolicLink()||win32.resolve(await io.realpath(path)).toLowerCase()!==win32.resolve(path).toLowerCase())throw Error('Noncanonical/linked output ancestor');
 }
 await io.mkdir(OUTPUT_DIRECTORY); // EEXIST is fatal, never reuse/overwrite.
 let attemptedBytes=0,committedBytes=0,requests=0,totalRaw=0;const artifacts=[],attempts=[];
 const write=async(name,bytes,reserve=8192)=>{
  if(attemptedBytes+bytes.length>ACQUISITION_LIMITS.outputBytes-reserve)throw Error('Aggregate output cap failed');
  attemptedBytes+=bytes.length;const attempt={name,requestedBytes:bytes.length,status:'ATTEMPTED'};attempts.push(attempt);
  const handle=await io.open(win32.join(OUTPUT_DIRECTORY,name),'wx');
  try{await handle.writeFile(bytes);await handle.sync();}finally{await handle.close();}
  committedBytes+=bytes.length;attempt.status='COMPLETED';artifacts.push({name,bytes:bytes.length,sha256:digest(bytes)});
 };
 const controller=new AbortController(),deadline=new Error('Combined20s metadata deadline exceeded');
 let rejectDeadline;const expired=new Promise((_,reject)=>{rejectDeadline=reject;});
 expired.catch(()=>{}); // local source/output I/O may still be pending on expiry
 let timer,networkStartedAt=null,networkBodiesCompletedWithinDeadline=false;
 const fetchBytes=async(url,cap)=>{
  if(++requests>2||controller.signal.aborted)throw Error('Request/deadline bound failed');
  const parsed=new URL(url);if(parsed.protocol!=='https:'||!['api.github.com','raw.githubusercontent.com'].includes(parsed.hostname)||parsed.port||parsed.username||parsed.password)throw Error('URL authority rejected');
  const response=await Promise.race([fetchImpl(url,{redirect:'error',signal:controller.signal,headers:{Accept:url===REF_URL?'application/vnd.github+json':'text/plain','Accept-Encoding':'identity','User-Agent':'BioLens-bounded-metadata-proposal'}}),expired]);
  const contentRange=response.headers?.get('content-range');
  if(response.status!==200||!response.ok||contentRange!==null&&contentRange!==undefined||response.redirected||response.url&&response.url!==url)throw Error('Nonexact metadata response');
  const encoding=response.headers?.get('content-encoding');if(encoding&&encoding!=='identity')throw Error('Encoded response outside exact raw byte policy');
  const declared=response.headers?.get('content-length');if(declared!==null&&declared!==undefined&&(!/^\d+$/.test(declared)||Number(declared)>cap))throw Error('Declared body cap failed');
  if(!response.body?.getReader)throw Error('Bounded stream required');
  const reader=response.body.getReader(),chunks=[];let size=0,finished=false;
  try{while(true){const next=await Promise.race([reader.read(),expired]);if(next.done){finished=true;break;}if(!(next.value instanceof Uint8Array))throw Error('Nonbyte metadata chunk');const length=next.value.byteLength;size+=length;totalRaw+=length;if(size>cap||totalRaw>ACQUISITION_LIMITS.totalRawBytes)throw Error('Body byte cap failed');chunks.push(Buffer.from(next.value));}if(declared!==null&&declared!==undefined&&size!==Number(declared))throw Error('Declared body length mismatch');return Buffer.concat(chunks,size);}
  finally{if(!finished)reader.cancel().catch(()=>{});reader.releaseLock();}
 };
 try{
  await write('INCOMPLETE.json',json({status:'INCOMPLETE',scientificAcceptance:false}));
  const sourcePins=[];if(!Array.isArray(sourceUrls)||sourceUrls.length!==2)throw Error('Exact two source pins required');
  for(const url of sourceUrls){const handle=await io.open(url,'r');try{const stat=await handle.stat();if(stat.isFile?.()!==true||!Number.isSafeInteger(stat.size)||stat.size<0||stat.size>65536)throw Error('Source pin cap/type failed');const buffer=Buffer.alloc(65537);let length=0;while(length<buffer.length){const result=await handle.read(buffer,length,buffer.length-length,null);if(!Number.isInteger(result.bytesRead)||result.bytesRead<0||result.bytesRead>buffer.length-length)throw Error('Invalid source read count');if(result.bytesRead===0)break;length+=result.bytesRead;}if(length!==stat.size||length>65536)throw Error('Source changed/oversize');const bytes=buffer.subarray(0,length);sourcePins.push({url:String(url),bytes:bytes.length,sha256:digest(bytes)});}finally{await handle.close();}}
  await write('source-pins.json',json(sourcePins));
  networkStartedAt=Date.now();timer=setTimeout(()=>{controller.abort(deadline);rejectDeadline(deadline);},ACQUISITION_LIMITS.deadlineMs);
  const ref=await fetchBytes(REF_URL,ACQUISITION_LIMITS.refBytes),commit=parsePinnedRef(ref);
  const rawUrl=`https://raw.githubusercontent.com/igsr/1000Genomes_data_indexes/${commit}/${indexPath}`,raw=await fetchBytes(rawUrl,ACQUISITION_LIMITS.indexBytes);
  if(controller.signal.aborted||Date.now()-networkStartedAt>=ACQUISITION_LIMITS.deadlineMs)throw deadline;
  networkBodiesCompletedWithinDeadline=true;clearTimeout(timer);timer=undefined;
  await write('github-ref.json',ref);await write('sequence.index.tsv',raw);
  const headerEnd=raw.indexOf(10),headerBytes=headerEnd<0?raw:raw.subarray(0,headerEnd);if(headerBytes.length>16384)throw Error('Header proposal cap failed');
  const header=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(headerBytes).replace(/\r$/,'').split('\t');
  const proposal={status:'UNREVIEWED_PIN_HEADER_PROPOSAL',evidenceMode:'UNREVIEWED',repository:'igsr/1000Genomes_data_indexes',path:indexPath,commit,url:rawUrl,byteLength:raw.length,sha256:digest(raw),header,ref:{url:REF_URL,bytes:ref.length,sha256:digest(ref)},limitations:['No inspector execution or source-row acceptance','No donor/independence/identical-read/eligibility/permission decision','No FASTQ/genotype/kinship/cohort/model work']};
  await write('UNREVIEWED-proposal.json',json(proposal));
  if(controller.signal.aborted)throw deadline;
  await write('COMPLETED.json',json({status:'COMPLETED_UNREVIEWED',requests,totalRaw,attemptedBytes,committedBytes,artifacts:[...artifacts],networkDeadlineMs:ACQUISITION_LIMITS.deadlineMs,networkBodiesCompletedWithinDeadline,localIOBound:false,cancellationCompletionCertified:false,scientificAcceptance:false}));
  return proposal;
 }catch(error){controller.abort(error);try{let diagnostic=String(error.message).slice(0,2048),failure;while(true){failure=json({status:'FAILED',error:diagnostic,requests,totalRaw,attemptedBytes,committedBytes,attempts,artifacts:[...artifacts],networkBodiesCompletedWithinDeadline,localIOBound:false,cancellationCompletionCertified:false,scientificAcceptance:false});if(failure.length<=8192)break;if(!diagnostic.length)throw Error('Failure metadata exceeds reserved8KiB');diagnostic=diagnostic.slice(0,Math.floor(diagnostic.length/2));}await write('FAILED.json',failure,0);}catch(markerError){throw new AggregateError([error,markerError],'Acquisition and failure-marker write failed');}throw error;}
 finally{clearTimeout(timer);}
}
