import {readEvidenceProgress,awaitEvidenceOwnership} from '../shared/evidence-progress-wire.js';
import {evidenceProviderId,evidenceSourceIdentity} from '../shared/evidence-source-identity.js';
import {retryAfterMilliseconds} from '../shared/evidence-transport-retry.js';
const ownDescriptor=Object.getOwnPropertyDescriptor;

// Only the remote viewport acquisition path opts in. JSON/document APIs retain
// their existing contract. Caller owns retry, cancellation and dormant caching.
export async function fetchEvidenceProgress(options){
 const {intent,assembly,chrom,tile,signal,isCurrent,onRoot,onPage,onValidatedTerminal,onValidatedIncomplete,onQualifiedResult,onReaderCleanup,onCleanupObserverFailure,dependencyContext}=options;
 const constructionSupport=ownDescriptor(options,'constructionSupport')?.value;
 const current=()=>!signal?.aborted&&(!isCurrent||isCurrent());
 const assertCurrent=()=>{if(!current())throw new DOMException('Evidence owner retired.','AbortError');};
 let cleanupReported=false,readerAcquired=false;
 const observerFailure=()=>{try{Promise.resolve(onCleanupObserverFailure?.(Object.freeze({code:'CLEANUP_OBSERVER_FAILED'}))).catch(()=>{});}catch{}};
 const cleanup=receipt=>{if(cleanupReported)return;cleanupReported=true;try{Promise.resolve(onReaderCleanup?.(receipt)).catch(observerFailure);}catch{observerFailure();}};
 let source,requestedSourceVersion,expected;
 // Only this synchronous pre-fetch region proves that no native body exists.
 // Preserve the original refusal; never classify it as a transport retry.
 try{
  assertCurrent();
  if(dependencyContext!==undefined&&(!dependencyContext||Reflect.ownKeys(dependencyContext).length!==2||dependencyContext.context!=='selected-evidence'||typeof dependencyContext.workspaceId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(dependencyContext.workspaceId)))throw TypeError('Exact finite workspace dependency context required.');
  source=evidenceSourceIdentity({...intent,assembly});
  if(!source)throw Error('Evidence source authority is unavailable.');
  requestedSourceVersion=intent.sourceVersion&&intent.sourceVersion!=='not supplied'?intent.sourceVersion:null;
  // Current server declares no provider-side snapshot pin; enforce each value.
  expected={source,chrom,start:tile.start,end:tile.end,requestedSourceVersion:null};
 }catch(error){cleanup(Object.freeze({status:'confirmed',reason:'no-body'}));throw error;}
 // Before headers the native request follows logical retirement. Once a body
 // is owned, the decoder cancels its reader before the native signal can error
 // that stream. Never turn a rejected/pending cancellation into confirmed ACK.
 const transport=new AbortController(),forwardAbort=()=>transport.abort(signal?.reason);
 const abortRetiredTransport=()=>{if(signal?.aborted)forwardAbort();};
 const observeCancel=value=>{const cancellation=Promise.resolve(value);cancellation.then(abortRetiredTransport,abortRetiredTransport);return cancellation;};
 let response;
 try{signal?.addEventListener('abort',forwardAbort,{once:true});if(signal?.aborted)forwardAbort();response=await fetch('api/track?'+new URLSearchParams({genome:assembly,chrom,...tile,id:evidenceProviderId(intent),kind:intent.kind||'custom',...(intent.hubUrl?{hubUrl:intent.hubUrl}:{}),delivery:'progressive',wire:'compact',...(dependencyContext?{context:dependencyContext.context,workspaceId:dependencyContext.workspaceId}:{})}),{signal:transport.signal});}
 catch(error){cleanup(Object.freeze({status:'confirmed',reason:'no-body'}));if(error&&typeof error==='object'&&error.name!=='AbortError')error.transportFailure=true;throw error;}
 finally{signal?.removeEventListener('abort',forwardAbort);}
 let cancellationStarted=false;
 const cancelBody=()=>{
  if(cancellationStarted||cleanupReported)return;cancellationStarted=true;
  const report=(status,reason)=>cleanup(Object.freeze({status,reason}));
  if(!response.body){report('confirmed','no-body');return;}
  if(typeof response.body.cancel!=='function'){report('unconfirmed','cancel-unavailable');return;}
  try{observeCancel(response.body.cancel()).then(()=>report('confirmed','cancel-fulfilled'),()=>report('unconfirmed','cancel-rejected'));}
  catch{abortRetiredTransport();report('unconfirmed','cancel-threw');}
 };
 if(!current()){cancelBody();assertCurrent();}
 if(!response.ok){const error=Error('Evidence request failed.');error.status=response.status;error.retryAfterMs=retryAfterMilliseconds(response.headers?.get?.('retry-after'));cancelBody();throw error;}
 // Mark only a rejection from the native body reader as transport failure;
 // malformed framing/JSON/authority refusals must never consume retry budget.
 let bodyFailure=null;
 const wrapped={ok:response.ok,headers:response.headers,body:{getReader(){const reader=response.body.getReader();readerAcquired=true;return {async read(){try{return await reader.read();}catch(error){if(error&&typeof error==='object'&&error.name!=='AbortError'){error.transportFailure=true;bodyFailure=error;}throw error;}},cancel:reason=>{try{return observeCancel(reader.cancel(reason));}catch(error){abortRetiredTransport();throw error;}},releaseLock:()=>reader.releaseLock()};}}};
 let pinFailure=null,rootPublished=false,rootProjection=null,validatedIncompleteError=null;
 const validatePin=value=>{if(requestedSourceVersion&&(value.sourceVersion!==requestedSourceVersion||value.versionStatus==='conflicting'||value.sourceVersions?.some(version=>version!==requestedSourceVersion))){pinFailure=Error('Evidence source version differs from the requested source.');throw pinFailure;}};
 let result;
 try{result=await readEvidenceProgress(wrapped,{expected,signal,isCurrent:current,onReaderCleanup:cleanup,onCleanupObserverFailure,...(constructionSupport?{constructionSupport}:{}),
 onValidatedTerminal:async(value,allocation)=>{assertCurrent();validatePin(value);await onValidatedTerminal?.(value,allocation);assertCurrent();},
 onValidatedIncomplete:onValidatedIncomplete||onQualifiedResult?async(error,allocation)=>{assertCurrent();validatedIncompleteError=error;await onValidatedIncomplete?.(error,allocation);assertCurrent();}:undefined,
 onPage:async(page,allocation)=>{
  assertCurrent();validatePin(page);
  await onPage?.(page,allocation);assertCurrent();
  if(rootPublished)return;
  rootPublished=true;
  const origin={start:page.start,end:page.end,sourceVersion:page.sourceVersion,fetchedAt:page.fetchedAt};
  rootProjection={...page,id:intent.id,status:'partial',truncated:true,sourceVersions:page.sourceVersion?[page.sourceVersion]:[],versionStatus:page.sourceVersion?'consistent':'unverified',retrievals:[origin],completeness:{complete:false,returned:page.returnedRows,mappingIncomplete:page.mappingIncomplete===true,invalidRows:Math.max(0,page.returnedRows-page.features.length)}};
  await onRoot?.(rootProjection);
  assertCurrent();
 }});}catch(error){if(!readerAcquired)cancelBody();throw error;}
 assertCurrent();if(pinFailure)throw pinFailure;
 if(bodyFailure)throw bodyFailure;
 validatePin(result.snapshot);
 const value=result.status==='complete'?{...result.snapshot,id:intent.id}:{...rootProjection,...result.snapshot,id:intent.id,status:'partial',truncated:true,completionError:result.error?.message,completeness:{...result.snapshot.completeness,...rootProjection.completeness,complete:false}};
 if(onQualifiedResult&&(result.status==='complete'||result.error===validatedIncompleteError)){assertCurrent();await awaitEvidenceOwnership(onQualifiedResult(value,Object.freeze(result.status==='complete'?{kind:'complete'}:{kind:'validated-incomplete',error:validatedIncompleteError})),signal);assertCurrent();}
 return value;
}
