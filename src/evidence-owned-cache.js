import {EvidenceCache} from '../shared/evidence-cache.js';
import {isEvidencePayloadOwnership,readEvidenceProjectionInput} from './evidence-payload-ownership.js';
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
  // A lookup only, not a new producer or ownership certificate. Consumers must
  // still borrow the original registered body and fork its original pin.
  coveringKey({sourceKey,assembly,chrom,start,end,kind,sourceVersion=null}){
   assertCurrent();if(kind!=='genes'||typeof assembly!=='string'||!assembly||typeof sourceKey!=='string'||!sourceKey||typeof chrom!=='string'||!chrom||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start)return null;
   const prefix=JSON.stringify([sourceKey,chrom])+':';let candidate=null,version=null;
   for(const [key,entry]of cache.entries){
    if(typeof key!=='string'||!key.startsWith(prefix)||sources.get(key)!==sourceKey)continue;
    const value=entry.value;try{readEvidenceProjectionInput(owners.get(key),value,scope);}catch{continue;}
    // Only full-resolution supported gene bodies can cross tile resolutions.
    // Empty bodies have no original row anchor proving the locus; keep those
    // exact-key only until the original wire owner exposes its envelope binding.
    if(value.kind!=='genes'||typeof value.type!=='string'||!/^(?:genePred|bigGenePred)(?:\s|$)/.test(value.type)||!Array.isArray(value.features)||!value.features.length||value.assembly!==undefined&&value.assembly!==assembly||value.chrom!==undefined&&value.chrom!==chrom||value.start!==undefined&&(!Number.isSafeInteger(value.start)||value.start>start)||value.end!==undefined&&(!Number.isSafeInteger(value.end)||value.end<end))continue;
    if(!['ready','complete','empty'].includes(value.status)||value.truncated!==false||value.partial===true||value.completeness?.complete!==true||value.versionStatus!=='consistent'||typeof value.sourceVersion!=='string'||!value.sourceVersion||value.sourceVersion==='not supplied'||!Array.isArray(value.sourceVersions)||value.sourceVersions.length!==1||value.sourceVersions[0]!==value.sourceVersion||sourceVersion&&sourceVersion!=='not supplied'&&sourceVersion!==value.sourceVersion||!Array.isArray(value.retrievals))continue;
    let covered=start;
    for(let pass=0;pass<value.retrievals.length&&covered<end;pass++){
     const before=covered;
     for(const range of value.retrievals)if(range.sourceVersion===value.sourceVersion&&Number.isSafeInteger(range.start)&&Number.isSafeInteger(range.end)&&range.start<=covered&&range.end>covered)covered=range.end;
     if(covered===before)break;
    }
    if(covered<end)continue;
    if(!value.features.every(row=>row.anchor?.assembly===assembly&&row.anchor.contig===chrom&&row.anchor.coordinateDomain==='reference'&&row.anchor.start0===row.start&&row.anchor.end0===row.end))continue;
    if(version!==null&&version!==value.sourceVersion)return null;
    version=value.sourceVersion;candidate=key;
   }
   return candidate;
  },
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
