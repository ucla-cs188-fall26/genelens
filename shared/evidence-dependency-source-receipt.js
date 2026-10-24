import {resolveEvidenceSourceIntents} from './evidence-source-intents.js';
import {evidenceSourceIdentity} from './evidence-source-identity.js';
import {evidenceRetrievalIdentity} from './evidence-retrieval-state.js';
import {declaredSourceVersion} from './local-layer-state.js';

const hard=new Set(['edit','batch','load','restore','browse']);
const metadata=['id','assembly','genome','source','catalogId','sourceTrack','hubUrl','sourceVersion','schemaVersion','type','kind','sample','sourceSample','snapshotId','aggregation'];
const catalogSnapshots=new WeakMap();
const primitive=value=>value===null||!['object','function'].includes(typeof value);
function immutableMetadata(row){
 if(!row||!Object.isFrozen(row))return false;
 for(const key of metadata){const descriptor=Object.getOwnPropertyDescriptor(row,key);if(key in row&&!descriptor||descriptor&&(!Object.hasOwn(descriptor,'value')||!primitive(descriptor.value)))return false;}
 const descriptor=Object.getOwnPropertyDescriptor(row,'compatibility');
 if('compatibility' in row&&!descriptor)return false;
 if(descriptor){if(!Object.hasOwn(descriptor,'value'))return false;const value=descriptor.value;if(value!=null){if(typeof value!=='object'||!Object.isFrozen(value))return false;for(const key of ['state','renderer','adapter']){const item=Object.getOwnPropertyDescriptor(value,key);if(key in value&&!item||item&&(!Object.hasOwn(item,'value')||!primitive(item.value)))return false;}}}
 return true;
}
export function freezeEvidenceDependencyCatalog(catalog){
 for(const row of catalog){if(row&&typeof row==='object'){if(row.compatibility&&typeof row.compatibility==='object')Object.freeze(row.compatibility);Object.freeze(row);}}
 return Object.freeze(catalog);
}
function catalogHead(catalog,assembly){
 let snapshot=catalogSnapshots.get(catalog);
 if(!snapshot){const headers=catalog.map(header).filter(Boolean);snapshot={headers,genes:new Map()};if(Object.isFrozen(catalog)&&catalog.every((row,index)=>Object.hasOwn(Object.getOwnPropertyDescriptor(catalog,String(index))||{},'value')&&immutableMetadata(row)))catalogSnapshots.set(catalog,snapshot);}
 if(snapshot.genes.has(assembly))return snapshot.genes.get(assembly);
 const resolved=resolveEvidenceSourceIntents({state:{tracks:[],overlays:{}},assembly,catalog:snapshot.headers}),candidate=resolved.intents.find(intent=>resolved.contextIds.includes(intent.id))??null;
 const gene=candidate&&snapshot.headers.filter(row=>row.id===candidate.id).length===1?candidate:null;snapshot.genes.set(assembly,gene);return gene;
}
const fields=state=>[state?.genome,state?.chrom,state?.start,state?.end,state?.sequence,state?.reference,state?.source,state?.sequenceRevision?.id,state&&declaredSourceVersion(state)];
const equal=(a,b)=>a.length===b.length&&a.every((value,index)=>Object.is(value,b[index]));
function header(track){
 if(!track||typeof track.id!=='string'||!track.id)return null;
 const value=Object.fromEntries(metadata.filter(key=>Object.hasOwn(track,key)).map(key=>[key,track[key]]));
 if(track.compatibility)value.compatibility={state:track.compatibility.state,renderer:track.compatibility.renderer,adapter:track.compatibility.adapter};
 return value;
}
function head(state){
 if(!Array.isArray(state?.tracks)||state.trackIntents!=null&&!Array.isArray(state.trackIntents)||!state.overlays||typeof state.overlays!=='object'||Array.isArray(state.overlays))return null;
 const tracks=state.tracks.map(header),trackIntents=state.trackIntents==null?undefined:state.trackIntents.map(header),overlays={...state.overlays};
 if(tracks.some(value=>!value)||trackIntents?.some(value=>!value)||Object.values(overlays).some(value=>typeof value!=='boolean'))return null;
 return {tracks,trackIntents,overlays};
}
const fingerprint=value=>JSON.stringify([value.tracks,value.trackIntents??null,Object.entries(value.overlays).sort(([a],[b])=>a.localeCompare(b))]);
const clone=value=>({tracks:[...value.tracks],trackIntents:value.trackIntents&&[...value.trackIntents],overlays:{...value.overlays}});
function replay(value,event){
 const payload=event.payload;
 if(event.type==='overlay'){
  if(typeof payload?.key!=='string'||typeof payload.enabled!=='boolean'||!Object.hasOwn(value.overlays,payload.key)&&!value.tracks.some(track=>track.id===payload.key))return false;
  value.overlays[payload.key]=payload.enabled;return true;
 }
 if(event.type==='removeTrack'){
  if(typeof payload?.id!=='string'||!payload.id)return false;
  value.tracks=value.tracks.filter(track=>track.id!==payload.id);value.trackIntents=(value.trackIntents||[]).filter(track=>track.id!==payload.id);delete value.overlays[payload.id];return true;
 }
 const row=header(payload);if(!row)return false;
 const restore=event.importRestore;
 if(restore!==undefined){
  const intents=value.trackIntents||[];
  if(restore?.schema!==1||!Number.isSafeInteger(restore.index)||restore.index<0||restore.index>value.tracks.length||!Number.isSafeInteger(restore.intentIndex)||restore.intentIndex < -1||restore.intentIndex>intents.length||typeof restore.intentsPresent!=='boolean'||typeof restore.overlayPresent!=='boolean'||restore.overlayPresent&&typeof restore.overlayValue!=='boolean'||value.tracks.some(track=>track.id===row.id)||intents.some(track=>track.id===row.id))return false;
  value.tracks.splice(restore.index,0,row);
  if(restore.intentIndex>=0){const restored=header(restore.intent);if(!restored||restored.id!==row.id)return false;value.trackIntents=[...intents];value.trackIntents.splice(restore.intentIndex,0,restored);}
  else if(!restore.intentsPresent&&!intents.length)delete value.trackIntents;
  if(restore.overlayPresent)value.overlays[row.id]=restore.overlayValue;else delete value.overlays[row.id];return true;
 }
 value.tracks=[...value.tracks.filter(track=>track.id!==row.id),row];value.trackIntents=[...(value.trackIntents||value.tracks).filter(track=>track.id!==row.id),row];value.overlays[row.id]=true;return true;
}
export function evidenceDependencyCanonicalKey(intent,assembly,workspaceId){
 const source=evidenceSourceIdentity(intent);return source&&source.assembly===assembly?JSON.stringify([evidenceRetrievalIdentity(intent,assembly,workspaceId),source]):null;
}
function keys(value,assembly,workspaceId,geneSource){
 const direct=resolveEvidenceSourceIntents({state:value,assembly,catalog:[],geneSource:null}).intents;
 const explicit=new Set(direct.map(intent=>evidenceDependencyCanonicalKey(intent,assembly,workspaceId)).filter(Boolean));
 const resolved=resolveEvidenceSourceIntents({state:value,assembly,catalog:[],geneSource}).intents,ids=new Map(),result=new Map();
 for(const intent of resolved)ids.set(intent.id,(ids.get(intent.id)||0)+1);
 for(const intent of resolved){const key=evidenceDependencyCanonicalKey(intent,assembly,workspaceId);if(key&&ids.get(intent.id)===1)result.set(key,{catalog:!explicit.has(key)});}
 return result;
}

// Metadata only. Never read source feature arrays or clone biological data.
// Epochs certify routing request ownership, not scientific measurement validity.
export function advanceEvidenceDependencySourceReceipt(previous,work,{assembly,catalog=[],historyIndex=null}={}){
 try{
  const revision=work?.revision,events=work?.events;
  if(typeof work?.id!=='string'||!work.id||typeof assembly!=='string'||!assembly||historyIndex!==null||!Number.isSafeInteger(revision)||revision<0||!Array.isArray(events)||events.length<revision||!Array.isArray(catalog)||catalog.length>20000)return null;
  const prefix=[],seen=new Set();for(let index=0;index<revision;index++){const event=events[index];if(typeof event?.id!=='string'||!event.id||seen.has(event.id)||typeof event.type!=='string'||!event.type)return null;seen.add(event.id);prefix.push(event.id);}
  const actual=head(work.state);if(!actual)return null;
  const currentFields=fields(work.state),initialFields=fields(work.initial),gene=catalogHead(catalog,assembly);
  let dnaEpoch=previous?.dnaEpoch??Object.freeze({}),epochs=new Map(previous?.epochs),sourceHead=previous?clone(previous.head):clone(actual),sourceRoles=new Map(previous?.roles);
  const advanceKeys=()=>{const next=keys(sourceHead,assembly,work.id,gene),updated=new Map();for(const [key,role]of next)updated.set(key,epochs.get(key)&&!(role.catalog&&previous?.catalog!==catalog)?epochs.get(key):Object.freeze({}));epochs=updated;sourceRoles=next;};
  if(previous){
   if(previous.workspaceId!==work.id||previous.assembly!==assembly||revision<previous.revision||!previous.prefix.every((id,index)=>prefix[index]===id))return null;
   const changed=!equal(previous.fields,currentFields)||!equal(previous.initialFields,initialFields)||events.slice(previous.revision,revision).some(event=>hard.has(event.type));
   if(changed){dnaEpoch=Object.freeze({});sourceHead=clone(actual);epochs.clear();advanceKeys();}
   else{
    advanceKeys();
    for(const event of events.slice(previous.revision,revision))if(['track','removeTrack','overlay'].includes(event.type)){if(!replay(sourceHead,event))return null;advanceKeys();}
    if(fingerprint(sourceHead)!==fingerprint(actual))return null;
   }
  }else advanceKeys();
  return {workspaceId:work.id,assembly,revision,prefix,fields:currentFields,initialFields,head:actual,catalog,epochs,roles:sourceRoles,dnaEpoch};
 }catch{return null;}
}
