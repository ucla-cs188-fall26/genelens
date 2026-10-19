import {canonicalInput,inputHash} from './analysis-run.js';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
import {vcfSourceText,verifyVcfSourceDataset} from './vcf-source-dataset.js';
import {assertArchiveBounds} from './archive-format.js';
import {jsonUtf8Size} from './archive-json-size.js';

export const CATALOG_ARCHIVE_SCHEMA='biolens-coherent-archive/3';
const REF='biolens-archive-vcf-source-ref/1',KIND='vcf-source-dataset';
const hash=value=>bytesToHex(sha256(new TextEncoder().encode(canonicalInput(value))));
export const isArchiveVcfReference=value=>value?.schema===REF;
/** Count logical serialized cost before any scientific deep clone/parse.
 * Memoization saves traversal, never discounts repeated reference expansion. */
export function assertArchiveLogicalBounds(value){
 const memo=new WeakMap(),active=new Set(),size=jsonUtf8Size;
 function cost(v){
  if(v===null||typeof v==='boolean')return {bytes:size(v),nodes:1,height:0};
  if(typeof v==='number'){if(!Number.isFinite(v))throw Error('Archive numbers must be finite.');return {bytes:size(v),nodes:1,height:0};}
  if(typeof v==='string'){if(v.length>1_000_000)throw Error('Archive text field exceeds its supported size.');return {bytes:size(v),nodes:1,height:0};}
  if(!v||typeof v!=='object'||!Array.isArray(v)&&![Object.prototype,null].includes(Object.getPrototypeOf(v))||active.has(v))throw Error('Archive must contain finite acyclic JSON data.');
  if(memo.has(v))return memo.get(v);active.add(v);let bytes=2,nodes=1,height=0;
  const keys=Array.isArray(v)?Array.from({length:v.length},(_,i)=>String(i)):Object.keys(v);
  for(const [index,key] of keys.entries()){
   if(['__proto__','constructor','prototype'].includes(key))throw Error('Unsafe archive object key.');const descriptor=Object.getOwnPropertyDescriptor(v,key);if(!descriptor||!('value'in descriptor))throw Error('Archive accessors are unsupported.');
   const child=cost(descriptor.value);bytes+=child.bytes+(index?1:0)+(Array.isArray(v)?0:size(key)+1);nodes+=child.nodes;height=Math.max(height,child.height+1);
   if(bytes>32_000_000||nodes>4_000_000||height>48)throw Error('Expanded archive projection exceeds its 32 MB / 4M node / depth48 budget.');
  }
  active.delete(v);const result={bytes,nodes,height};memo.set(v,result);return result;
 }
 return cost(value);
}
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};

/** References are interpreted only in the fixed archive containers below. */
const tracks=(value,map)=>Array.isArray(value)?value.map(track=>track&&Object.hasOwn(track,'vcfDataset')&&track.vcfDataset!=null?{...track,vcfDataset:map(track.vcfDataset)}:track):value;
const state=(value,map)=>value&&typeof value==='object'?{...value,...(Object.hasOwn(value,'tracks')?{tracks:tracks(value.tracks,map)}:{})}:value;
const work=(value,map)=>value&&typeof value==='object'?{...value,...(value.state?{state:state(value.state,map)}:{}),...(value.initial?{initial:state(value.initial,map)}:{})}:value;
function sections(value,map){
 if(!value)return value;const out={...value};
 if(value.document)out.document=work(value.document,map);
 if(value.evidence){out.evidence={...value.evidence,storedTracks:tracks(value.evidence.storedTracks,map)};if(value.evidence.displayedSnapshot)out.evidence.displayedSnapshot=state(value.evidence.displayedSnapshot,map);}
 if(value.applicability?.displayedContext)out.applicability={...value.applicability,displayedContext:{...value.applicability.displayedContext,state:state(value.applicability.displayedContext.state,map)}};
 return out;
}
export function createArchiveCatalogResolver(archive){
 const rows=archive?.valueCatalog;
 if(!Array.isArray(rows)||rows.length>256||new Set(rows.map(row=>row?.id)).size!==rows.length)throw Error('Invalid or duplicate archive value catalog.');
 assertArchiveBounds(rows);const byId=new Map();
 for(const row of rows){
  if(!row||Object.keys(row).sort().join(',')!=='id,kind,value'||row.kind!==KIND||typeof row.id!=='string'||!/^[a-f0-9]{64}$/.test(row.id)||isArchiveVcfReference(row.value))throw Error('Unsupported archive catalog kind or cyclic literal.');
  if(row.value?.schema!=='biolens-vcf-source-dataset/1')throw Error('Unsupported archive catalog literal type.');
  if(hash({kind:row.kind,value:row.value})!==row.id)throw Error('Archive catalog value checksum mismatch.');byId.set(row.id,freeze(row.value));
 }
 return value=>{
  if(!isArchiveVcfReference(value))return value;
  if(Object.keys(value).sort().join(',')!=='id,kind,schema'||value.kind!==KIND||!byId.has(value.id))throw Error('Missing or wrong-kind archive VCF catalog reference.');
  return byId.get(value.id);
 };
}
/** Restore only current document/source projections, not every archived history. */
export function archiveWorkspaceProjection(bundle){
 if(bundle?.archive?.schema!==CATALOG_ARCHIVE_SCHEMA)return bundle.workspace||bundle;
 assertArchiveBounds(bundle);const projected=work(bundle.workspace,createArchiveCatalogResolver(bundle.archive));assertArchiveLogicalBounds(projected);return projected;
}
export function archiveCurrentSectionsProjection(archive){const projected=sections(archive.sections,createArchiveCatalogResolver(archive));assertArchiveLogicalBounds(projected);return projected;}
/** An ancestor schema3 originally contained references: preserve those bytes.
 * Only its catalog literal rows were newly pooled by the enclosing archive. */
export function archiveAncestorBodyProjection(archive,body){
 if(archive?.schema!==CATALOG_ARCHIVE_SCHEMA)return body;
 const resolve=createArchiveCatalogResolver(archive);
 if(body.schema===CATALOG_ARCHIVE_SCHEMA){const original={...body,valueCatalog:body.valueCatalog.map(row=>({...row,value:resolve(row.value)}))};archiveCurrentSectionsProjection(original);return original;}
 return {...body,sections:sections(body.sections,resolve)};
}
export async function verifyArchiveValueCatalog(archive){
 createArchiveCatalogResolver(archive);
 for(const row of archive.valueCatalog)await verifyVcfSourceDataset(row.value);
}
export async function encodeArchiveValueCatalog(bundle,previous=null){
 const catalog=new Map(),identities=new Map();
 if(previous?.schema===CATALOG_ARCHIVE_SCHEMA){createArchiveCatalogResolver(previous);for(const row of previous.valueCatalog)catalog.set(row.id,row);}
 async function literal(value){
  if(isArchiveVcfReference(value)){if(Object.keys(value).sort().join(',')!=='id,kind,schema'||value.kind!==KIND||!catalog.has(value.id))throw Error('Unavailable inherited VCF catalog reference.');return value;}
  vcfSourceText(value);const key=canonicalInput({kind:KIND,value});let id=identities.get(key);if(!id){id=await inputHash({kind:KIND,value});identities.set(key,id);catalog.set(id,{kind:KIND,id,value});if(catalog.size>256)throw Error('Archive value catalog exceeds256 literals.');}
  return {schema:REF,kind:KIND,id};
 }
 // Capture a finite set of known literal slots synchronously, then hash them.
 const pending=[];const stage=value=>{const slot={value};pending.push(slot);return slot;};
 const mapped={...bundle,workspace:work(bundle.workspace,stage),archive:{...bundle.archive,sections:sections(bundle.archive.sections,stage),ancestorPool:bundle.archive.ancestorPool.map(entry=>({...entry,body:entry.body.schema===CATALOG_ARCHIVE_SCHEMA?{...entry.body,valueCatalog:entry.body.valueCatalog.map(row=>({...row,value:stage(row.value)}))}:{...entry.body,sections:sections(entry.body.sections,stage)}}))}};
 for(const slot of pending){slot.encoded=await literal(slot.value);}
 const finish=value=>value?.encoded??value;
 mapped.workspace=work(mapped.workspace,finish);mapped.archive.sections=sections(mapped.archive.sections,finish);
 mapped.archive.ancestorPool=mapped.archive.ancestorPool.map(entry=>({...entry,body:entry.body.schema===CATALOG_ARCHIVE_SCHEMA?{...entry.body,valueCatalog:entry.body.valueCatalog.map(row=>({...row,value:finish(row.value)}))}:{...entry.body,sections:sections(entry.body.sections,finish)}}));
 mapped.archive.valueCatalog=[...catalog.values()];assertArchiveBounds(mapped.archive.valueCatalog);return mapped;
}
