import {readReferenceRegionResponse,captureReferenceRegionAuthority} from './reference-region-response.js';
import {observeReferenceTiming} from '../shared/reference-timing-observer.js';
const purposes=new Set(['visible-sequence','motif-halo','transcript-flank','prefetch']);
const abort=()=>new DOMException('Reference request owner retired.','AbortError');
// Scoped exact reference reads only. Generic/durable api() and App unchanged.
export async function fetchReferenceRegion({source,chrom,start,end,purpose,signal,isCurrent,onValidatedResult,onReaderCleanup,onCleanupObserverFailure,onTiming}={}){
 let reported=false;
 const observerFailure=()=>{try{Promise.resolve(onCleanupObserverFailure?.(Object.freeze({code:'CLEANUP_OBSERVER_FAILED'}))).catch(()=>{});}catch{}};
 const cleanup=value=>{if(reported)return;reported=true;try{Promise.resolve(onReaderCleanup?.(value)).catch(observerFailure);}catch{observerFailure();}};
 const current=()=>{let live=true;try{live=!isCurrent||isCurrent()===true;}catch{live=false;}if(signal?.aborted||!live)throw abort();return true;};
 let expected;
 try{current();expected=captureReferenceRegionAuthority({source,chrom,start,end});if(!purposes.has(purpose)||signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Finite reference purpose and native signal required.');}
 catch(error){cleanup(Object.freeze({status:'confirmed',reason:'no-body'}));throw error;}
 let response;
 try{observeReferenceTiming(onTiming,'network-start');current();response=await fetch('/api/region?'+new URLSearchParams({genome:expected.source.assembly,chrom:expected.chrom,start:expected.start,end:expected.end,tracks:'false',purpose}),{signal});}
 catch(error){cleanup(Object.freeze({status:'confirmed',reason:'no-body'}));if(error&&typeof error==='object'&&error.name!=='AbortError')error.transportFailure=true;throw error;}
 const value=await readReferenceRegionResponse(response,{expected,signal,isCurrent:current,onValidatedResult,onReaderCleanup:cleanup,onCleanupObserverFailure,onTiming});current();return value;
}
