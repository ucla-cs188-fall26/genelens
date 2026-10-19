import {inputHash,canonicalInput} from './analysis-run.js';
import {ARCHIVE_SCHEMA,LEGACY_POOLED_ARCHIVE_SCHEMA,ARCHIVE_SUPPLEMENTS,assertArchiveBounds} from './archive-format.js';
import {archiveAncestorBodyProjection} from './archive-catalog.js';
import {jsonUtf8Size} from './archive-json-size.js';
const clone=value=>structuredClone(value);
const fields=Object.keys(ARCHIVE_SUPPLEMENTS);
function slots(body){
 const result=[];for(const field of fields){
  if(Object.hasOwn(body.sections.document,field))result.push({slot:'document:'+field,field});
  const name=ARCHIVE_SUPPLEMENTS[field];if(Object.hasOwn(body.sections.results,name))result.push({slot:'results:'+field,field});
  if(['alphafoldJobs','proteinSearchJobs'].includes(field)&&Object.hasOwn(body.sections.results.providerJobs||{},field))result.push({slot:'providers:'+field,field});
 }return result;
}
function location(body,slot){
 if(typeof slot!=='string'||!['document','results','providers'].some(type=>fields.some(field=>slot===type+':'+field)))throw Error('Unsupported ancestor snapshot slot.');
 const [type,field]=slot.split(':');if(!fields.includes(field))throw Error('Unsupported ancestor snapshot field.');
 if(type==='document')return [body.sections.document,field];if(type==='results')return [body.sections.results,ARCHIVE_SUPPLEMENTS[field]];
 if(type==='providers'&&['alphafoldJobs','proteinSearchJobs'].includes(field))return [body.sections.results.providerJobs,field];throw Error('Unsupported ancestor snapshot slot.');
}
/** Count the logical tree without allocating reconstructed scientific snapshots. */
export function preflightArchiveAncestor(archive,id){
 assertArchiveBounds(archive);
 const snapshots=new Map((archive.snapshotPool||[]).map(item=>[item.id,item])),ancestors=new Map((archive.ancestorPool||[]).map(item=>[item.id,item])),active=new Set(),tag=Symbol('logical-ancestor');let nodes=0,bytes=0;
 const textSize=jsonUtf8Size;
 function visit(value,depth,patches=new Map()){
  if(value?.[tag]){const identity=value[tag],stored=ancestors.get(identity),entry=stored?{...stored,body:archiveAncestorBodyProjection(archive,stored.body)}:null;if(!entry||active.has(identity))throw Error('Missing or cyclic archive ancestor.');
   if(!entry.hasInherited&&entry.inheritedId!==null||Array.isArray(entry.body?.sections?.document)||Array.isArray(entry.body?.sections?.results))throw Error('Malformed archive ancestor body or inheritance flag.');
   if(Object.keys(entry).sort().join(',')!=='body,hasInherited,id,inheritedId,originalAncestorIds,originalSnapshotIds,replacements'||typeof entry.hasInherited!=='boolean'||entry.inheritedId!==null&&(typeof entry.inheritedId!=='string'||!ancestors.has(entry.inheritedId))||!entry.body?.sections?.document||!entry.body?.sections?.results||!Array.isArray(entry.replacements)||entry.replacements.length>fields.length*3||new Set(entry.replacements.map(item=>item.slot)).size!==entry.replacements.length)throw Error('Malformed archive ancestor record.');
   const added=new Map(),add=(parent,key,item)=>{if(!parent||Object.hasOwn(parent,key))throw Error('Conflicting ancestor slot.');if(!added.has(parent))added.set(parent,new Map());added.get(parent).set(key,item);};
   for(const replacement of entry.replacements){if(Object.keys(replacement).sort().join(',')!=='slot,snapshotId')throw Error('Malformed ancestor replacement.');const [parent,key]=location(entry.body,replacement.slot),snapshot=snapshots.get(replacement.snapshotId);if(snapshot?.field!==replacement.slot.split(':')[1])throw Error('Missing or wrong-kind ancestor snapshot.');add(parent,key,snapshot.value);}
   if(entry.hasInherited)add(entry.body.sections.results,'inheritedArchive',entry.inheritedId?{[tag]:entry.inheritedId}:null);
   for(const [ids,key,pool] of [[entry.originalSnapshotIds,'snapshotPool',snapshots],[entry.originalAncestorIds,'ancestorPool',ancestors]])if(ids!==null){if(!Array.isArray(ids)||ids.length>256||new Set(ids).size!==ids.length||ids.some(identity=>!pool.has(identity)))throw Error('Invalid original pool ordering.');add(entry.body,key,ids.map(identity=>{const row=pool.get(identity);return key==='ancestorPool'&&entry.body.schema!==ARCHIVE_SCHEMA?{...row,body:archiveAncestorBodyProjection(archive,row.body)}:row;}));}
   active.add(identity);visit(entry.body,depth,added);active.delete(identity);return;
  }
  if(++nodes>4_000_000||depth>48)throw Error('Expanded archive ancestor exceeds object budget.');
  if(value&&typeof value==='object'){
   const entries=Array.isArray(value)?value.map((item,index)=>[String(index),item]):[...Object.entries(value),...(patches.get(value)||[])];bytes+=2+Math.max(0,entries.length-1);
   for(const [key,item] of entries){if(!Array.isArray(value))bytes+=textSize(key)+1;visit(item,depth+1,patches);if(bytes>32_000_000)throw Error('Expanded archive ancestor exceeds 32 MB UTF8 budget.');}
  }else bytes+=textSize(value);
  if(bytes>32_000_000)throw Error('Expanded archive ancestor exceeds 32 MB UTF8 budget.');
 }
 visit({[tag]:id},0);return {nodes,bytes};
}
function merge(map,entry){if(!entry||typeof entry.id!=='string'||!/^[a-f0-9]{64}$/.test(entry.id))throw Error('Invalid archive pool identity.');if(map.has(entry.id)&&canonicalInput(map.get(entry.id))!==canonicalInput(entry))throw Error('Conflicting duplicate archive pool identity.');map.set(entry.id,clone(entry));}
export async function createArchivePools(previous,currentSupplements){
 const snapshots=new Map(),ancestors=new Map();
 if([ARCHIVE_SCHEMA,LEGACY_POOLED_ARCHIVE_SCHEMA].includes(previous?.schema)){await verifyArchivePools(previous);for(const entry of previous.snapshotPool||[])merge(snapshots,entry);for(const entry of previous.ancestorPool||[])merge(ancestors,entry);}
 async function snapshot(field,value){const entry={id:await inputHash({field,value}),field,value:clone(value)};merge(snapshots,entry);return entry.id;}
 async function register(original,depth=0){
  if(depth>48||![ARCHIVE_SCHEMA,LEGACY_POOLED_ARCHIVE_SCHEMA,'biolens-coherent-archive/1'].includes(original?.schema))throw Error('Unsupported inherited archive.');assertArchiveBounds(original);
  for(const [key,value] of Object.entries(original.sections||{}))if(await inputHash(value)!==original.checksums?.[key])throw Error('Inherited archive section checksum mismatch.');
  const id=await inputHash(original);if(ancestors.has(id))return id;
  const body=clone(original),inherited=body.sections.results.inheritedArchive,hasInherited=Object.hasOwn(body.sections.results,'inheritedArchive');delete body.sections.results.inheritedArchive;
  const originalSnapshotIds=body.snapshotPool?.map(item=>item.id)??null,originalAncestorIds=body.ancestorPool?.map(item=>item.id)??null;delete body.snapshotPool;delete body.ancestorPool;
  const replacements=[];
  for(const {slot,field} of slots(body)){const [parent,key]=location(body,slot),value=parent[key];if(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).join(',')==='snapshotId')continue;const snapshotId=await snapshot(field,value);delete parent[key];replacements.push({slot,snapshotId});}
  const inheritedId=inherited?await register(inherited,depth+1):null;
  merge(ancestors,{id,body,hasInherited,inheritedId,originalSnapshotIds,originalAncestorIds,replacements});return id;
 }
 const ancestorIds=previous?[await register(previous)]:[];
 const references={};for(const [field,value] of Object.entries(currentSupplements))references[field]={snapshotId:await snapshot(field,value)};
 const result={snapshotPool:[...snapshots.values()],ancestorPool:[...ancestors.values()],ancestorIds,references};assertArchiveBounds(result);return result;
}
export function resolveArchiveSnapshot(archive,reference,field){
 if(!reference||typeof reference!=='object'||Array.isArray(reference)||Object.keys(reference).join(',')!=='snapshotId'||typeof reference.snapshotId!=='string')throw Error('Invalid archive snapshot reference.');
 const entry=archive.snapshotPool?.find(item=>item.id===reference.snapshotId);if(!entry||entry.field!==field)throw Error('Missing or wrong-kind archive snapshot.');return entry.value;
}
export function reconstructArchiveAncestor(archive,id){
 preflightArchiveAncestor(archive,id);
 const snapshots=new Map((archive.snapshotPool||[]).map(item=>[item.id,item])),ancestors=new Map((archive.ancestorPool||[]).map(item=>[item.id,item])),active=new Set();
 function restore(identity,depth=0){
  if(depth>48||active.has(identity))throw Error('Cyclic or oversized ancestor chain.');const entry=ancestors.get(identity);if(!entry)throw Error('Missing archive ancestor.');active.add(identity);
  const body=clone(archiveAncestorBodyProjection(archive,entry.body));
  if(!Array.isArray(entry.replacements)||entry.replacements.length>fields.length*3||new Set(entry.replacements.map(item=>item.slot)).size!==entry.replacements.length)throw Error('Invalid ancestor replacement manifest.');
  for(const item of entry.replacements){const [parent,key]=location(body,item.slot),field=item.slot.split(':')[1],snapshot=snapshots.get(item.snapshotId);if(!parent||Object.hasOwn(parent,key)||snapshot?.field!==field)throw Error('Invalid ancestor replacement.');parent[key]=clone(snapshot.value);}
  if(typeof entry.hasInherited!=='boolean')throw Error('Invalid ancestor inheritance manifest.');if(entry.hasInherited)body.sections.results.inheritedArchive=entry.inheritedId?restore(entry.inheritedId,depth+1):null;
  for(const [ids,key,pool] of [[entry.originalSnapshotIds,'snapshotPool',snapshots],[entry.originalAncestorIds,'ancestorPool',ancestors]])if(ids!==null){if(!Array.isArray(ids)||new Set(ids).size!==ids.length)throw Error('Invalid original pool ordering.');body[key]=ids.map(identity=>{if(!pool.has(identity))throw Error('Missing original pool record.');const row=pool.get(identity);return clone(key==='ancestorPool'&&body.schema!==ARCHIVE_SCHEMA?{...row,body:archiveAncestorBodyProjection(archive,row.body)}:row);});}
  active.delete(identity);assertArchiveBounds(body);return body;
 }return restore(id);
}
export async function verifyArchivePools(archive){
 if(!Array.isArray(archive.snapshotPool)||!Array.isArray(archive.ancestorPool)||!Array.isArray(archive.ancestorIds)||archive.snapshotPool.length>256||archive.ancestorPool.length>64||new Set(archive.snapshotPool.map(item=>item.id)).size!==archive.snapshotPool.length||new Set(archive.ancestorPool.map(item=>item.id)).size!==archive.ancestorPool.length||new Set(archive.ancestorIds).size!==archive.ancestorIds.length)throw Error('Invalid or duplicate archive pools.');
 for(const entry of archive.snapshotPool)if(!fields.includes(entry.field)||Object.keys(entry).sort().join(',')!=='field,id,value'||await inputHash({field:entry.field,value:entry.value})!==entry.id)throw Error('Archive snapshot checksum mismatch.');
 for(const entry of archive.ancestorPool){const original=reconstructArchiveAncestor(archive,entry.id);if(await inputHash(original)!==entry.id)throw Error('Archive ancestor checksum mismatch.');for(const [key,value] of Object.entries(original.sections))if(await inputHash(value)!==original.checksums?.[key])throw Error('Original ancestor section checksum mismatch.');}
 // Every pool entry above has already been reconstructed and independently
 // checksum-verified, including its complete inherited chain. Root references
 // still must exist, but need not allocate and traverse that same tree again.
 const verifiedAncestors=new Set(archive.ancestorPool.map(entry=>entry.id));
 for(const id of archive.ancestorIds)if(!verifiedAncestors.has(id))throw Error('Missing archive ancestor.');
}
