import {evidenceSourceIdentity} from './evidence-source-identity.js';
import {evidenceRetrievalIdentity} from './evidence-retrieval-state.js';
import {readSelectionIntent} from './selection-intent.js';
import {projectionWorkControl} from './projection-work.js';

export const EVIDENCE_DEPENDENCY_SOURCE=Symbol('biolens-evidence-dependency-source');
const sources=new WeakMap();
const dependencies=new WeakMap();
const current=read=>{try{return typeof read==='function'&&read()===true;}catch{return false;}};
const workspace=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);

// Routing only: no sequence, annotation, provenance or mutation authority.
export function createEvidenceDependencySource({intent,assembly,workspaceId,actorId,sessionToken,ledger,isCurrent,readScope,sourceOwner}={}){
 const provider=evidenceSourceIdentity(intent);
 if(!provider||provider.assembly!==assembly||!workspace(workspaceId)||typeof actorId!=='string'||!actorId||!sessionToken||typeof sessionToken!=='object'||typeof ledger?.owns!=='function'||readScope?.workspaceId!==workspaceId||typeof readScope.isCurrent!=='function'||typeof sourceOwner?.isCurrent!=='function'||typeof isCurrent!=='function')throw TypeError('Exact current governed evidence source and workspace READ scope required.');
 const owner={actorId,sessionToken},owns=()=>{try{const verify=()=>current(isCurrent)&&current(readScope.isCurrent)&&current(sourceOwner.isCurrent);return ledger.owns(owner)===true&&verify()&&verify()&&ledger.owns(owner)===true;}catch{return false;}};
 if(!owns())return null;
 const token=Object.freeze({});sources.set(token,{actorId,sessionToken,workspaceId,assembly,requestedSourceVersion:intent.sourceVersion,key:JSON.stringify([evidenceRetrievalIdentity(intent,assembly,workspaceId),provider]),owns});return token;
}

export function bindSelectedEvidenceRecord(record,source){
 const token=source?.[EVIDENCE_DEPENDENCY_SOURCE],entry=token&&sources.get(token);
 return record&&typeof record==='object'&&entry?.owns()&&record[EVIDENCE_DEPENDENCY_SOURCE]!==token?{...record,[EVIDENCE_DEPENDENCY_SOURCE]:token}:record;
}

export function selectedEvidenceSourceCurrent(selected){const token=selected?.[EVIDENCE_DEPENDENCY_SOURCE],source=token&&sources.get(token);return source?.owns()===true;}

export function selectedEvidenceDependencyCurrent(dependency,{sourceKey,workspaceId}={}){
 try{const scope=dependency?.token&&dependencies.get(dependency.token);
 return !!scope&&(sourceKey===undefined||scope.key===sourceKey)&&(workspaceId===undefined||scope.workspaceId===workspaceId)&&scope.owns()&&current(dependency.isCurrent)&&scope.owns();}catch{return false;}
}

// Exact routing registration only; this does not certify biological payloads.
export function selectedEvidenceSourceMatches(record,{actorId,workspaceId,sourceKey}={}){
 const token=record?.[EVIDENCE_DEPENDENCY_SOURCE],source=token&&sources.get(token);
 return !!source&&source.actorId===actorId&&source.workspaceId===workspaceId&&source.key===sourceKey&&source.owns()===true;
}

// Merged headers report an OBSERVED sourceVersion. Routing must retain the
// original requested pin, while every other actual provider/retrieval field
// still matches the private registration. Never substitute a latest ID lookup.
export function readSelectedEvidenceSourceRegistration(track,{workspaceId}={}){
 try{
  const token=track?.[EVIDENCE_DEPENDENCY_SOURCE],source=token&&sources.get(token);
  if(!source||source.workspaceId!==workspaceId)return null;
  const key=()=>{
   // Actual immutable JSON header data only: do not execute metadata accessors
   // after the final external source/READ predicates have run.
   const requested={sourceVersion:source.requestedSourceVersion};
   for(const field of ['id','assembly','genome','source','sourceTrack','hubUrl','catalogId','sourceSample','sample','snapshotId','schemaVersion','type','kind','aggregation']){
    const descriptor=Object.getOwnPropertyDescriptor(track,field);if(!descriptor)continue;
    if(!Object.hasOwn(descriptor,'value')||descriptor.value!==null&&['object','function'].includes(typeof descriptor.value))return null;requested[field]=descriptor.value;
   }
   const compatibility=Object.getOwnPropertyDescriptor(track,'compatibility');
   if(compatibility){if(!Object.hasOwn(compatibility,'value'))return null;const value=compatibility.value;if(value!=null&&typeof value==='object'){const adapter=Object.getOwnPropertyDescriptor(value,'adapter');if(adapter){if(!Object.hasOwn(adapter,'value')||adapter.value!==null&&['object','function'].includes(typeof adapter.value))return null;requested.compatibility={adapter:adapter.value};}}}
   const provider=evidenceSourceIdentity(requested);return provider?JSON.stringify([evidenceRetrievalIdentity(requested,source.assembly,workspaceId),provider]):null;
  };
  if(key()!==source.key||!source.owns()||key()!==source.key)return null;
  return Object.freeze({sourceKey:source.key});
 }catch{return null;}
}

// Publish only after the complete batch passes a second ownership check.
// Row getters may reenter state; no partially branded array escapes.
export function bindSelectedEvidenceRecords(records,source){
 const token=source?.[EVIDENCE_DEPENDENCY_SOURCE],entry=token&&sources.get(token);
 if(!Array.isArray(records)||!entry?.owns())return records;
 const bound=records.map(record=>record&&typeof record==='object'&&record[EVIDENCE_DEPENDENCY_SOURCE]!==token?{...record,[EVIDENCE_DEPENDENCY_SOURCE]:token}:record);
 return entry.owns()?bound:records;
}
export function* bindSelectedEvidenceRecordsWork(records,source,options={}){
 const work=projectionWorkControl(options);work.check();
 const token=source?.[EVIDENCE_DEPENDENCY_SOURCE],entry=token&&sources.get(token);
 if(!Array.isArray(records)||!entry?.owns()){work.check();return records;}
 const length=records.length,bound=new Array(length);
 for(let index=0;index<length;index++){
  const receipt=work.step('gene-source-bind');if(receipt){yield receipt;work.check();}
  if(!(index in records))continue;const record=records[index];
  bound[index]=record&&typeof record==='object'&&record[EVIDENCE_DEPENDENCY_SOURCE]!==token?{...record,[EVIDENCE_DEPENDENCY_SOURCE]:token}:record;
 }
 const current=entry.owns();work.check();return current?bound:records;
}

export function readSelectedEvidenceDependency(selected,{actorId,sessionToken,workspaceId,isCurrent,selectionToken,selectionCurrent}={}){
 const token=selected?.[EVIDENCE_DEPENDENCY_SOURCE],source=token&&sources.get(token);
 if(!source||source.actorId!==actorId||source.sessionToken!==sessionToken||source.workspaceId!==workspaceId||!workspace(workspaceId)||!selectionToken||typeof selectionToken!=='object'||typeof selectionCurrent!=='function'||typeof isCurrent!=='function')return null;
 const owns=()=>readSelectionIntent(selectionToken)&&source.owns()&&current(isCurrent)&&current(()=>selectionCurrent(selectionToken))&&source.owns()&&readSelectionIntent(selectionToken);
 if(!owns())return null;
 const dependencyToken=Object.freeze({});dependencies.set(dependencyToken,{owns,key:source.key,workspaceId});
 return Object.freeze({token:dependencyToken,sourceKeys:Object.freeze([source.key]),isCurrent:owns});
}
