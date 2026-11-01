import {prepareOwnedCanonicalTranscriptParts,readOwnedCanonicalTranscriptParts} from './owned-canonical-transcript-parts.js';

function finish(ticket){if(!ticket)return;const status=ticket.snapshot().status;ticket.release();if(status==='admitted'||status==='retiring')ticket.finish();}
function wait(promise,signal){if(!signal)return promise;if(signal.aborted)return Promise.reject(abort());return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});promise.then(value=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(value);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
const abort=()=>new DOMException('Canonical structural source retired.','AbortError');
/** Full structural allocations belong to the exact catalogue, not its viewport.
 * Eviction drops cache ownership; independently funded consumers keep their
 * original allocation until their own release. Source retirement revokes all. */
export function createCanonicalTranscriptSourceParts({catalogue,scope,isCurrent,schedule,workQuantum}){
 let cache=null,live=null,closed=false,ticket=null,pin=null,initializing=null;
 const cleanup=()=>{if(closed&&(!live||live.size===0)){pin?.release();pin=null;}};
 const valid=()=>!closed&&isCurrent()&&catalogue.isCurrent();
 const close=entry=>{if(entry.closed)return;entry.closed=true;entry.controller.abort();entry.parts?.release();if(!entry.borrowers)live.delete(entry);cleanup();};
 const initialize=()=>initializing??(initializing=(async()=>{
  // Six source demand slots, their map/set entries and refcount wrappers are
  // prepaid independently of the original full structural allocations.
  ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:4096,retainedBytes:4096,rowSlots:256,keySlots:64}});
  try{await ticket.ready;if(!valid())throw abort();pin=ticket.retainPhysical({token:Object.freeze({}),cost:{readers:0,transientBytes:0,retainedBytes:4096,rowSlots:256,keySlots:0}});cache=new Map();live=new Set();}finally{finish(ticket);ticket=null;cleanup();}
 })());
 const drop=entry=>{entry.cached=false;if(!entry.borrowers)close(entry);};
 return Object.freeze({
  async acquire(model,{signal,limit=6}={}){
   if(!valid()||signal?.aborted||![2,6].includes(limit))throw abort();
   await wait(initialize(),signal);if(!valid()||signal?.aborted)throw abort();
   let entry=cache.get(model);
   if(entry){cache.delete(model);cache.set(model,entry);}
   else{
    while(cache.size>=limit){const [key,old]=cache.entries().next().value;cache.delete(key);drop(old);}
    entry={controller:new AbortController(),cached:true,borrowers:0,parts:null,closed:false,promise:null};live.add(entry);cache.set(model,entry);
    entry.promise=prepareOwnedCanonicalTranscriptParts(catalogue,model,{scope,isCurrent:valid,signal:entry.controller.signal,...(schedule?{schedule}:{}),workQuantum}).then(parts=>{if(entry.closed||!valid()){parts.release();throw abort();}entry.parts=parts;return parts;});
    entry.promise.catch(()=>{if(cache.get(model)===entry)cache.delete(model);drop(entry);});
   }
   while(cache.size>limit){const [key,old]=cache.entries().next().value;cache.delete(key);drop(old);}
   entry.borrowers++;
   let support;
   try{
    const parts=await wait(entry.promise,signal);
    if(signal?.aborted||!valid()||entry.closed)throw abort();
    const input=readOwnedCanonicalTranscriptParts(parts,scope);if(!input)throw abort();
    support=await input.acquire({signal});
    if(signal?.aborted||!valid()||entry.closed){support.release();support=null;throw abort();}
    let released=false;
    return Object.freeze({original:parts,model:support.model,parts:support.parts,segments:support.segments,isCurrent:()=>!released&&valid()&&support.isCurrent(),release(){if(released)return;released=true;support.release();entry.borrowers--;if(entry.closed&&!entry.borrowers){live.delete(entry);cleanup();}else if(!entry.cached&&!entry.borrowers)close(entry);}});
   }catch(error){entry.borrowers--;if(entry.closed&&!entry.borrowers){live.delete(entry);cleanup();}else if(!entry.cached&&!entry.borrowers)close(entry);throw error;}
  },
  release(){if(closed)return;closed=true;if(ticket)finish(ticket);cache?.clear();for(const entry of [...(live??[])])close(entry);cleanup();}
 });
}
