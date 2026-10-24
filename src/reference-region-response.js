import {parseBoundedFiniteJSON,awaitEvidenceOwnership} from '../shared/evidence-progress-wire.js';
import {retryAfterMilliseconds} from '../shared/evidence-transport-retry.js';
import {observeReferenceTiming} from '../shared/reference-timing-observer.js';
const MAX_BYTES=1024*1024,abort=()=>new DOMException('Reference response owner retired.','AbortError');
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;};
const field=(value,key)=>{const d=value&&Object.getOwnPropertyDescriptor(value,key);if(!d||!Object.hasOwn(d,'value'))throw TypeError('Explicit reference authority required.');return d.value;};
export function captureReferenceRegionAuthority(input){
 const raw=field(input,'source'),source={provider:field(raw,'provider'),assembly:field(raw,'assembly'),hubUrl:field(raw,'hubUrl'),version:field(raw,'version')};
 const chrom=field(input,'chrom'),start=field(input,'start'),end=field(input,'end');
 if(source.provider!=='UCSC'||typeof source.assembly!=='string'||!source.assembly||source.assembly.length>80||source.hubUrl!==null||!(source.version===null||typeof source.version==='string'&&source.version.length>0&&source.version.length<=256)||typeof chrom!=='string'||!chrom||chrom.length>256||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>5e9||end-start>100000)throw TypeError('Bounded standard reference query required.');
 return freeze({source,chrom,start,end});
}
function validate(value,expected){
 if(!value||typeof value!=='object'||Array.isArray(value)||value.genome!==expected.source.assembly||value.chrom!==expected.chrom||value.start!==expected.start||value.end!==expected.end||value.source!=='UCSC'||(value.hubUrl??null)!==null||typeof value.sequence!=='string'||value.sequence.length!==expected.end-expected.start||!/^[ACGTRYSWKMBDHVN]+$/i.test(value.sequence))throw Error('Reference response source, locus or exact DNA is invalid.');
 if(value.sourceVersion!==undefined&&value.sourceVersion!==null&&(typeof value.sourceVersion!=='string'||!value.sourceVersion||value.sourceVersion.length>256))throw Error('Invalid reference provider version.');
 if(expected.source.version!==null&&value.sourceVersion!==expected.source.version)throw Error('Reference response does not verify the requested source version.');
 return value;
}

// Scoped exact reference transport used by governed acquisition; api() is separate.
// Allocation cleanup is independent of readiness and never inferred from abort.
export async function readReferenceRegionResponse(response,{expected,signal,isCurrent=()=>true,onValidatedResult,onReaderCleanup,onCleanupObserverFailure,onTiming}={}){
 let body,bodyInspected=false,reader,cleanEOF=false;
 const observerFailure=()=>{try{Promise.resolve(onCleanupObserverFailure?.(Object.freeze({code:'CLEANUP_OBSERVER_FAILED'}))).catch(()=>{});}catch{}};
 const notify=(status,reason)=>{try{Promise.resolve(onReaderCleanup?.(Object.freeze({status,reason}))).catch(observerFailure);}catch{observerFailure();}};
 const current=()=>{let live=false;try{live=isCurrent()===true;}catch{}if(signal?.aborted||!live)throw abort();};
 try{
  body=response?.body;bodyInspected=true;
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native reference AbortSignal required.');
  expected=captureReferenceRegionAuthority(expected);current();
  if(!response?.ok){const error=Error('Reference request failed.');error.status=response?.status;error.retryAfterMs=retryAfterMilliseconds(response?.headers?.get?.('retry-after'));throw error;}
  if(!/^application\/json(?:\s*;.*)?$/i.test(response.headers?.get?.('content-type')||'')||!body)throw Error('Reference JSON response header/body unavailable.');
  reader=body.getReader();const bytes=new Uint8Array(MAX_BYTES);let used=0;
  for(;;){current();let next;try{next=await awaitEvidenceOwnership(reader.read(),signal);}catch(error){if(error&&typeof error==='object'&&error.name!=='AbortError')error.transportFailure=true;throw error;}current();if(next.done){cleanEOF=true;break;}
   if(!(next.value instanceof Uint8Array))throw Error('Reference reader returned non-byte data.');
   if(next.value.byteLength>MAX_BYTES-used){const error=Error('Reference response exceeds the explicit body resource capacity.');error.name='ResourceLimitError';throw error;}
   bytes.set(next.value,used);used+=next.value.byteLength;
  }
  observeReferenceTiming(onTiming,'network-end');current();
  observeReferenceTiming(onTiming,'decode-start');current();
  let parsed;try{parsed=parseBoundedFiniteJSON(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,used)));}catch{throw Error('Reference response JSON is invalid or exceeds its structural limits.');}
  const value=freeze(validate(parsed,expected));current();
  observeReferenceTiming(onTiming,'decode-end');current();
  if(onValidatedResult){await awaitEvidenceOwnership(onValidatedResult(value,Object.freeze({frameBytes:used,rows:0,bases:expected.end-expected.start})),signal);current();}
  return value;
 }catch(error){if(signal?.aborted||error?.name==='AbortError')throw abort();throw error;}
 finally{
  let cancellation,cancelThrew=false,lockReleased=!reader;
  if(!cleanEOF){try{
   if(reader)cancellation=Promise.resolve(reader.cancel());
   else if(!bodyInspected)notify('unconfirmed','body-unavailable');
   else if(!body)notify('confirmed','no-body');
   else if(typeof body.cancel==='function')cancellation=Promise.resolve(body.cancel());
   else notify('unconfirmed','cancel-unavailable');
  }catch{cancelThrew=true;}}
  if(reader){try{reader.releaseLock();lockReleased=true;}catch{lockReleased=false;notify('unconfirmed','release-lock-failed');}}
  if(cleanEOF){if(lockReleased)notify('confirmed','clean-eof');}
  else if(cancelThrew)notify('unconfirmed','cancel-threw');
  else cancellation?.then(()=>{if(lockReleased)notify('confirmed','cancel-fulfilled');},()=>{if(lockReleased)notify('unconfirmed','cancel-rejected');});
 }
}
