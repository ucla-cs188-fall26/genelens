export const MAX_EVIDENCE_RETRY_AFTER_MS=30_000;
export function retryAfterMilliseconds(value,now=Date.now()){
  if(typeof value!=='string'||!value.trim())return null;
  const text=value.trim(),seconds=/^\d+(?:\.\d+)?$/.test(text)?Number(text):null;
  const milliseconds=seconds===null?Date.parse(text)-now:seconds*1000;
  return Number.isFinite(milliseconds)?Math.max(0,Math.min(MAX_EVIDENCE_RETRY_AFTER_MS,milliseconds)):null;
}
export function isRetryableEvidenceTransport(error){
  return error?.name!=='AbortError'&&(error?.transportFailure===true||[429,500,502,503,504].includes(error?.status));
}
export function abortableEvidenceDelay(milliseconds,signal){
  return new Promise((resolve,reject)=>{
    const abort=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);reject(new DOMException('Evidence retrieval stopped.','AbortError'));};
    let timer;
    if(signal?.aborted){abort();return;}
    timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},milliseconds);
    signal?.addEventListener('abort',abort,{once:true});
  });
}
// Three attempts total, local to one source/tile lifetime. This never retries
// validation/parsing failures and never authorizes scientific computation.
export async function retryEvidenceTransport(request,{signal,onRetry=()=>{},wait=abortableEvidenceDelay}={}){
  for(let attempt=1;attempt<=3;attempt++){
    if(signal?.aborted)throw new DOMException('Evidence retrieval stopped.','AbortError');
    try{return await request();}
    catch(error){
      if(signal?.aborted||attempt===3||!isRetryableEvidenceTransport(error))throw error;
      const guidance=Number.isFinite(error.retryAfterMs)?Math.max(0,Math.min(MAX_EVIDENCE_RETRY_AFTER_MS,error.retryAfterMs)):0;
      const delay=Math.max(500*2**(attempt-1),guidance);
      onRetry({attempt:attempt+1,maxAttempts:3,delay,error});
      await wait(delay,signal);
    }
  }
}
