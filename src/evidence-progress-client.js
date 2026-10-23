import {readEvidenceProgress} from '../shared/evidence-progress-wire.js';
import {evidenceProviderId,evidenceSourceIdentity} from '../shared/evidence-source-identity.js';
import {retryAfterMilliseconds} from '../shared/evidence-transport-retry.js';

// Only the remote viewport acquisition path opts in. JSON/document APIs retain
// their existing contract. Caller owns retry, cancellation and dormant caching.
export async function fetchEvidenceProgress({intent,assembly,chrom,tile,signal,isCurrent,onRoot,onPage,onValidatedTerminal,onReaderCleanup,onCleanupObserverFailure}){
 const current=()=>!signal?.aborted&&(!isCurrent||isCurrent());
 const assertCurrent=()=>{if(!current())throw new DOMException('Evidence owner retired.','AbortError');};
 assertCurrent();
 const source=evidenceSourceIdentity({...intent,assembly});
 if(!source)throw Error('Evidence source authority is unavailable.');
 const requestedSourceVersion=intent.sourceVersion&&intent.sourceVersion!=='not supplied'?intent.sourceVersion:null;
 // Current server declares no provider-side snapshot pin; enforce the caller's
 // requested version independently on every admitted observation and terminal.
 const expected={source,chrom,start:tile.start,end:tile.end,requestedSourceVersion:null};
 let response;
 try{response=await fetch('/api/track?'+new URLSearchParams({genome:assembly,chrom,...tile,id:evidenceProviderId(intent),kind:intent.kind||'custom',...(intent.hubUrl?{hubUrl:intent.hubUrl}:{}),delivery:'progressive'}),{signal});}
 catch(error){if(error&&typeof error==='object'&&error.name!=='AbortError')error.transportFailure=true;throw error;}
 const cancelBody=()=>{try{Promise.resolve(response.body?.cancel?.()).catch(()=>{});}catch{}};
 if(!current()){cancelBody();assertCurrent();}
 if(!response.ok){const error=Error('Evidence request failed.');error.status=response.status;error.retryAfterMs=retryAfterMilliseconds(response.headers?.get?.('retry-after'));cancelBody();throw error;}
 // Mark only a rejection from the native body reader as transport failure;
 // malformed framing/JSON/authority refusals must never consume retry budget.
 let bodyFailure=null;
 const wrapped={ok:response.ok,headers:response.headers,body:{getReader(){const reader=response.body.getReader();return {async read(){try{return await reader.read();}catch(error){if(error&&typeof error==='object'&&error.name!=='AbortError'){error.transportFailure=true;bodyFailure=error;}throw error;}},cancel:reason=>reader.cancel(reason),releaseLock:()=>reader.releaseLock()};}}};
 let pinFailure=null,rootPublished=false,rootProjection=null;
 const validatePin=value=>{if(requestedSourceVersion&&(value.sourceVersion!==requestedSourceVersion||value.versionStatus==='conflicting'||value.sourceVersions?.some(version=>version!==requestedSourceVersion))){pinFailure=Error('Evidence source version differs from the requested source.');throw pinFailure;}};
 const result=await readEvidenceProgress(wrapped,{expected,signal,isCurrent:current,onReaderCleanup,onCleanupObserverFailure,
 onValidatedTerminal:async(value,allocation)=>{assertCurrent();validatePin(value);await onValidatedTerminal?.(value,allocation);assertCurrent();},
 onPage:async(page,allocation)=>{
  assertCurrent();validatePin(page);
  await onPage?.(page,allocation);assertCurrent();
  if(rootPublished)return;
  rootPublished=true;
  const origin={start:page.start,end:page.end,sourceVersion:page.sourceVersion,fetchedAt:page.fetchedAt};
  rootProjection={...page,id:intent.id,status:'partial',truncated:true,sourceVersions:page.sourceVersion?[page.sourceVersion]:[],versionStatus:page.sourceVersion?'consistent':'unverified',retrievals:[origin],completeness:{complete:false,returned:page.returnedRows,mappingIncomplete:page.mappingIncomplete===true,invalidRows:Math.max(0,page.returnedRows-page.features.length)}};
  await onRoot?.(rootProjection);
  assertCurrent();
 }});
 assertCurrent();if(pinFailure)throw pinFailure;
 if(bodyFailure)throw bodyFailure;
 validatePin(result.snapshot);
 if(result.status==='complete')return {...result.snapshot,id:intent.id};
 return {...rootProjection,...result.snapshot,id:intent.id,status:'partial',truncated:true,completionError:result.error?.message,completeness:{...result.snapshot.completeness,...rootProjection.completeness,complete:false}};
}
