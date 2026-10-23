import {EvidenceCache} from '../shared/evidence-cache.js';
import {isEvidencePayloadOwnership} from './evidence-payload-ownership.js';
const abort=()=>new DOMException('Evidence cache owner retired.','AbortError');
export function createOwnedEvidenceCache({ledger,actorId,sessionToken,isCurrent,maxEntries,maxBytes}={}){
 const scope=Object.freeze({ledger,actorId,sessionToken});
 if(typeof isCurrent!=='function'||!ledger?.owns?.(scope)||!Number.isSafeInteger(maxEntries)||!Number.isSafeInteger(maxBytes))throw TypeError('Explicit owned cache scope and budgets required.');
 const cache=new EvidenceCache({maxEntries,maxBytes}),owners=new Map(),sources=new Map();let disposed=false;
 const current=()=>{try{return !disposed&&ledger.owns(scope)&&isCurrent()===true;}catch{return false;}};
 const assertCurrent=()=>{if(!current())throw abort();};
 function reconcile(){for(const [key,owner] of owners)if(!cache.entries.has(key)){owners.delete(key);sources.delete(key);owner.release();}}
 function clear(){for(const key of [...cache.entries.keys()])cache.delete(key);reconcile();}
 return {
  setOwned(key,value,ownership,sourceKey=null){
   assertCurrent();if(!isEvidencePayloadOwnership(ownership,scope))throw TypeError('Current branded evidence ownership required.');
   if(sourceKey!==null&&(typeof sourceKey!=='string'||!sourceKey))throw TypeError('Exact source identity required.');
   const retained=ownership.retain();let adopted=false;
   try{
    const accepted=cache.set(key,value);reconcile();
    if(accepted){owners.get(key)?.release();owners.set(key,retained);if(sourceKey===null)sources.delete(key);else sources.set(key,sourceKey);adopted=true;}
    return accepted;
   }finally{reconcile();if(!adopted)retained.release();}
  },
  get(key){assertCurrent();return cache.get(key);},
  peek(key){assertCurrent();return cache.peek(key);},
  forkOwnership(key){assertCurrent();return owners.get(key)?.retain()??null;},
  retainSourceKeys(keys){
   assertCurrent();if(!Array.isArray(keys))throw TypeError('Exact current source identity list required.');
   const allowed=new Set();for(let i=0;i<keys.length;i++){const d=Object.getOwnPropertyDescriptor(keys,String(i));if(!d||!Object.hasOwn(d,'value')||typeof d.value!=='string'||!d.value)throw TypeError('Exact current source identity list required.');allowed.add(d.value);}
   for(const [key,source] of sources)if(!allowed.has(source))cache.delete(key);reconcile();
  },
  delete(key){const removed=cache.delete(key);reconcile();return removed;},clear,
  dispose(){if(disposed)return;disposed=true;clear();},diagnostics:()=>cache.diagnostics()
 };
}
