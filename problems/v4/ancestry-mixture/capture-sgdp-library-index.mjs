// Explicit metadata observation only. No CLI, default transport, URL traversal,
// parser invocation, FASTQ/genotype reader or scientific acceptance.
import * as fs from 'node:fs/promises';
import {win32} from 'node:path';
import {createHash} from 'node:crypto';
import {SGDP_INDEX_COMMIT,SGDP_INDEX_PATH} from './parse-sgdp-library-index.mjs';
export const SGDP_INDEX_URL=`https://raw.githubusercontent.com/igsr/1000Genomes_data_indexes/${SGDP_INDEX_COMMIT}/${SGDP_INDEX_PATH}`;
export const SGDP_CAPTURE_LIMITS=Object.freeze({bodyBytes:1048576,maxReads:16384,softDeadlineMs:20000,retries:0,receiptBytes:16384,outputBytes:1114112});
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const clip=(value,limit)=>{let text=value.slice(0,limit);while(Buffer.byteLength(text)>limit)text=text.slice(0,-1);return text;};
const boundedError=error=>clip(String(error?.message||'Metadata observation failed'),2000);
export async function readSGDPIndex({fetchImpl,now=()=>performance.now(),wallNow=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}={}){
 if(typeof fetchImpl!=='function'||typeof now!=='function'||typeof wallNow!=='function'||typeof setTimer!=='function'||typeof clearTimer!=='function')throw Error('Explicit metadata transport and clock functions required');
 const startedAt=wallNow(),startedMonotonic=now();if(!Number.isSafeInteger(startedAt)||!Number.isFinite(startedMonotonic))throw Error('Invalid metadata clock');
 const controller=new AbortController(),storage=Buffer.alloc(SGDP_CAPTURE_LIMITS.bodyBytes),headersTruncated=[];let retained=0,receivedBytes=0,readCount=0,reader=null,timer=null,bodyComplete=false,error=null,status=null,finalURL=null,headers={},cancellationRequested=false;
 let expire;const deadline=new Promise((_,reject)=>{expire=()=>{const failure=Error('Metadata20s soft deadline expired');controller.abort(failure);reject(failure);};});deadline.catch(()=>{});
 const checkClock=()=>{const elapsed=now()-startedMonotonic;if(!Number.isFinite(elapsed)||elapsed<0||elapsed>=SGDP_CAPTURE_LIMITS.softDeadlineMs)throw Error('Metadata soft deadline or clock uncertainty');};
 try{
  timer=setTimer(expire,SGDP_CAPTURE_LIMITS.softDeadlineMs);
  const response=await Promise.race([Promise.resolve().then(()=>fetchImpl(SGDP_INDEX_URL,{method:'GET',redirect:'error',signal:controller.signal,headers:{Accept:'text/plain','Accept-Encoding':'identity'}})),deadline]);checkClock();
  status=Number.isInteger(response.status)&&response.status>=100&&response.status<=599?response.status:null;finalURL=typeof response.url==='string'?clip(response.url,2048):null;
  for(const key of ['content-type','content-length','content-encoding','content-range','etag','last-modified','location']){const value=response.headers?.get?.(key);headers[key]=typeof value==='string'?clip(value,512):null;if(typeof value==='string'&&Buffer.byteLength(value)>512)headersTruncated.push(key);}
  if(headersTruncated.length)throw Error('Selected metadata header exceeds bound; retained prefixes are truncated');
  if(status===null||response.redirected||response.url!==SGDP_INDEX_URL)throw Error('Nonexact immutable metadata response');
  if(headers['content-range']!==null||headers['content-encoding']!==null&&headers['content-encoding']!=='identity')throw Error('Partial or encoded response refused');
  const length=headers['content-length'];if(length!==null&&(!/^\d+$/.test(length)||!Number.isSafeInteger(Number(length))||Number(length)>SGDP_CAPTURE_LIMITS.bodyBytes))throw Error('Declared metadata body exceeds bound or has invalid length');
  if(!response.body?.getReader)throw Error('Bounded metadata stream required');reader=response.body.getReader();
  while(true){if(readCount>=SGDP_CAPTURE_LIMITS.maxReads)throw Error('Metadata read count cap exceeded');readCount++;const next=await Promise.race([reader.read(),deadline]);checkClock();if(next.done){bodyComplete=true;break;}if(!(next.value instanceof Uint8Array))throw Error('Nonbyte metadata body chunk');receivedBytes+=next.value.byteLength;const remaining=SGDP_CAPTURE_LIMITS.bodyBytes-retained,kept=next.value.subarray(0,remaining);storage.set(kept,retained);retained+=kept.length;if(next.value.length>remaining)throw Error('Metadata retained body cap exceeded');}
  if(length!==null&&retained!==Number(length))throw Error('Declared metadata body length mismatch');
  if(status!==200)error='HTTP '+status+'; retained response is unresolved metadata, not an accepted index';
 }catch(failure){error=boundedError(failure);}
 finally{
  if(timer!==null)clearTimer(timer);
  if(!bodyComplete){cancellationRequested=true;controller.abort();try{const cancellation=reader?.cancel();Promise.resolve(cancellation).catch(()=>{});}catch{} }
  try{reader?.releaseLock();}catch{} // Pending reads/abort are not certified complete.
 }
 const rawBytes=Buffer.from(storage.subarray(0,retained)),finishedAt=wallNow(),elapsedSoftMonotonicMs=now()-startedMonotonic;
 if(!Number.isSafeInteger(finishedAt)||!Number.isFinite(elapsedSoftMonotonicMs)||elapsedSoftMonotonicMs<0||elapsedSoftMonotonicMs>=SGDP_CAPTURE_LIMITS.softDeadlineMs)error??='Metadata soft deadline or clock uncertainty';
 const transportAccepted=bodyComplete&&status===200&&!error;
 return {rawBytes,schema:'biolens-sgdp-index-metadata-observation/1',requestedURL:SGDP_INDEX_URL,finalURL,status,headers,headersTruncated,startedAt,finishedAt,elapsedSoftMonotonicMs,bodyComplete,transportAccepted,complete:transportAccepted,error,retainedBytes:rawBytes.length,receivedBytes,readCount,sha256:digest(rawBytes),commit:SGDP_INDEX_COMMIT,path:SGDP_INDEX_PATH,cancellationRequested,hardKernelDeadline:false,cancellationCompletionCertified:false,sourceOriginVerified:false,scientificAcceptance:false,parserExecuted:false,rootAuthorityInferred:false,fieldRetention:'finalURL first2048 UTF8bytes; oversized selected headers rejected with512UTF8byte prefix and explicit headersTruncated; errors first2000UTF8bytes',provenanceMeaning:'Bounded transport observation and retained raw-content binding only; caller rootGo/io/clock arguments are not authenticated root authority.'};
}
export async function captureSGDPIndex(name,{rootGo=false,fetchImpl,io=fs,...clock}={}){
 if(rootGo!==true)throw Error('Separate explicit SGDP metadata capture GO required');
 if(typeof fetchImpl!=='function'||typeof name!=='string'||!/^sgdp-index-[A-Za-z0-9-]{1,80}(?![\s\S])/.test(name))throw Error('Explicit transport and fresh fixed metadata capture name required');
 const parent='D:\\BioLens-Verification-Archive\\metadata';
 // Preflight checks only, not handle-relative Windows path-race certification.
 for(const target of ['D:\\','D:\\BioLens-Verification-Archive',parent]){const stat=await io.lstat(target);if(!stat.isDirectory()||stat.isSymbolicLink()||win32.resolve(await io.realpath(target)).toLowerCase()!==win32.resolve(target).toLowerCase())throw Error('Canonical unlinked archive metadata ancestors required');}
 const directory=win32.join(parent,name);await io.mkdir(directory); // EEXIST is terminal.
 let attemptedBytes=0;
 const publish=async(file,bytes)=>{if(attemptedBytes+bytes.length>SGDP_CAPTURE_LIMITS.outputBytes)throw Error('Capture output byte bound');attemptedBytes+=bytes.length;const handle=await io.open(win32.join(directory,file),'wx',0o600);try{await handle.writeFile(bytes);await handle.sync();}finally{await handle.close();}};
 const json=value=>{const bytes=Buffer.from(JSON.stringify(value,null,2)+'\n');if(bytes.length>SGDP_CAPTURE_LIMITS.receiptBytes)throw Error('Metadata receipt bound');return bytes;};
 await publish('STARTED.json',json({requestedURL:SGDP_INDEX_URL,status:'INCOMPLETE',scientificAcceptance:false}));
 try{
  const {rawBytes,...receipt}=await readSGDPIndex({fetchImpl,...clock});await publish('sequence.index.raw',rawBytes);await publish('receipt.json',json({...receipt,rawFile:'sequence.index.raw'}));
  await publish(receipt.complete?'COMPLETED.json':'FAILED.json',json({status:receipt.complete?'COMPLETED_UNADJUDICATED_METADATA':'INCOMPLETE_OR_FAILED',complete:receipt.complete,rawSha256:receipt.sha256,rawBytes:receipt.retainedBytes,scientificAcceptance:false,parserExecuted:false,hardKernelDeadline:false,cancellationCompletionCertified:false}));return {...receipt,directory};
 }catch(error){try{await publish('PUBLICATION_FAILED.json',json({complete:false,error:boundedError(error),scientificAcceptance:false}));}catch(marker){throw new AggregateError([error,marker],'Capture publication and failure receipt failed');}throw error;}
}
