import { recordFingerprint } from '../shared/evidence.js';

class ProgressDeliveryError extends Error{
 constructor(cause){super(cause?.message??String(cause),{cause});this.name='ProgressDeliveryError';}
}
const abortError=()=>new DOMException('Evidence demand was released.','AbortError');
function awaitOwned(value,signal){
 const observed=Promise.resolve(value);
 if(!signal)return observed;
 if(signal.aborted){observed.catch(()=>{});return Promise.reject(abortError());}
 return new Promise((resolve,reject)=>{
  const abort=()=>{signal.removeEventListener('abort',abort);reject(abortError());};
  signal.addEventListener('abort',abort,{once:true});
  observed.then(result=>{signal.removeEventListener('abort',abort);if(signal.aborted)reject(abortError());else resolve(result);},error=>{signal.removeEventListener('abort',abort);reject(error);});
 });
}
function observerCopy(value){const copy=structuredClone(value);function freeze(node){if(node&&typeof node==='object'){Object.values(node).forEach(freeze);Object.freeze(node);}return node;}return freeze(copy);}

// Bounded subdivision: seven requests maximum, with explicit unresolved coverage.
// Identical rows retain their multiplicity, but overlapping child tiles do not
// multiply a source row merely because it spans a tile boundary.
export async function completeEvidence(start, end, fetchRows, depth = 0, {onProgress,signal} = {}) {
 if(onProgress!==undefined&&typeof onProgress!=='function')throw TypeError('Progress observer must be a function.');
 if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Evidence cancellation requires a native AbortSignal.');
 const current=()=>{if(signal?.aborted)throw abortError();};
 const tracker={requests:0,retrievals:[]};
 const version=value=>value==null||value===''||value==='not supplied'?null:value;
 async function complete(start,end,depth){
  current();const before=tracker.requests,retrievalStart=tracker.retrievals.length;tracker.requests++;
  const raw=await awaitOwned(signal?fetchRows(start,end,{signal}):fetchRows(start,end),signal);current();const sourceVersion=version(raw.sourceVersion??raw.response?.dataTime);
  const observation={start,end,sourceVersion,fetchedAt:raw.fetchedAt??null};tracker.retrievals.push(observation);
  const page={...raw,sourceVersion,fetchedAt:observation.fetchedAt,rowProvenance:raw.rows.map(()=>({...observation,retrievals:[observation]}))};
  const finish=result=>{
   const retrievals=tracker.retrievals.slice(retrievalStart),versions=[...new Set(retrievals.map(item=>item.sourceVersion).filter(value=>value!==null))];
   return {...result,completionRequests:tracker.requests-before,retrievals,sourceVersions:versions,versionStatus:versions.length>1?'conflicting':retrievals.some(item=>item.sourceVersion===null)?'unverified':'consistent'};
  };
  if(onProgress){
   try{await awaitOwned(onProgress(observerCopy(finish(page)),Object.freeze({phase:tracker.requests===1?'initial':'page',start,end,depth,requestIndex:tracker.requests})),signal);current();}
   catch(error){if(signal?.aborted)throw abortError();throw new ProgressDeliveryError(error);}
  }
  if(!page.truncated||depth>=2||end-start<=1)return finish(page);
  try{
   const midpoint=Math.floor((start+end)/2),children=[];
   for(const [a,b] of [[start,midpoint],[midpoint,end]])children.push(await complete(a,b,depth+1));
   const versions=new Set(tracker.retrievals.slice(retrievalStart).map(item=>item.sourceVersion).filter(value=>value!==null));
   if(versions.size>1)return finish({...page,truncated:true,completionError:'Source version changed during completion; retained original partial snapshot.'});
   const union=new Map();
   for(const child of children){
    const occurrences=new Map();
    child.rows.forEach((row,index)=>{
     const key=recordFingerprint(row),occurrence=occurrences.get(key)||0;occurrences.set(key,occurrence+1);
     const group=union.get(key)||[],provenance=child.rowProvenance[index];
     if(group[occurrence])group[occurrence].provenance={...group[occurrence].provenance,retrievals:[...group[occurrence].provenance.retrievals,...provenance.retrievals]};
     else group[occurrence]={row,provenance};
     union.set(key,group);
    });
   }
   const records=[...union.values()].flat(),unknown=tracker.retrievals.slice(retrievalStart).some(item=>item.sourceVersion===null);
   return finish({...page,rows:records.map(item=>item.row),rowProvenance:records.map(item=>item.provenance),sourceVersion:unknown?null:versions.values().next().value??null,truncated:children.some(child=>child.truncated),completionError:children.map(child=>child.completionError).filter(Boolean).join('; ')||null});
  }catch(error){if(error instanceof ProgressDeliveryError||signal?.aborted)throw error;return finish({...page,truncated:true,completionError:error.message});}
 }
 return complete(start,end,depth);
}
