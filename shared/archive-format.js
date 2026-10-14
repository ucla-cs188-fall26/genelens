export const ARCHIVE_LIMITS=Object.freeze({bytes:32_000_000,nodes:4_000_000,depth:48,string:1_000_000});
export const ARCHIVE_SCHEMA='biolens-coherent-archive/3';
export const LEGACY_POOLED_ARCHIVE_SCHEMA='biolens-coherent-archive/2';
export const ARCHIVE_SUPPLEMENTS=Object.freeze({structureEvidence:'structures',structureCorrespondences:'structureCorrespondences',structureEvidenceFetch:'structureEvidenceFetch',computationRuns:'computations',alphafoldJobs:'alphafoldJobs',proteinSearchJobs:'proteinSearchJobs'});
export function isLargeProjectArchive(bundle){return bundle?.format==='biolens-project'&&(bundle.version===5&&bundle.archive?.schema===ARCHIVE_SCHEMA||bundle.version===4&&bundle.archive?.schema===LEGACY_POOLED_ARCHIVE_SCHEMA);}
export function assertArchiveBounds(value){
 let nodes=0;const ancestors=new Set();
 function visit(item,depth){
  if(++nodes>ARCHIVE_LIMITS.nodes||depth>ARCHIVE_LIMITS.depth)throw Error('Archive exceeds its supported object budget.');
  if(item===null||typeof item==='boolean')return;
  if(typeof item==='number'){if(!Number.isFinite(item))throw Error('Archive numbers must be finite.');return;}
  if(typeof item==='string'){if(item.length>ARCHIVE_LIMITS.string)throw Error('Archive text field exceeds its supported size.');return;}
  if(!item||typeof item!=='object'||!Array.isArray(item)&&![Object.prototype,null].includes(Object.getPrototypeOf(item))||ancestors.has(item))throw Error('Archive must contain finite acyclic JSON data.');
  ancestors.add(item);
  if(Array.isArray(item)){for(let index=0;index<item.length;index++){const descriptor=Object.getOwnPropertyDescriptor(item,index);if(!descriptor||!('value'in descriptor))throw Error('Archive arrays must contain explicit JSON values, not accessors.');visit(descriptor.value,depth+1);}}
  else for(const key of Object.keys(item)){if(['__proto__','constructor','prototype'].includes(key))throw Error('Unsafe archive object key.');const descriptor=Object.getOwnPropertyDescriptor(item,key);if(!descriptor||!('value'in descriptor))throw Error('Archive accessors are unsupported.');visit(descriptor.value,depth+1);}
  ancestors.delete(item);
 }
 visit(value,0);if(new TextEncoder().encode(JSON.stringify(value)).length>ARCHIVE_LIMITS.bytes)throw Error('Archive exceeds the 32 MB UTF8 limit.');
}
export function validateArchiveSupplements(bundle){
 if(!isLargeProjectArchive(bundle))return;
 const manifest=bundle.archive.supplements;
 if(!Array.isArray(manifest)||manifest.length>Object.keys(ARCHIVE_SUPPLEMENTS).length||new Set(manifest.map(item=>item?.field)).size!==manifest.length)throw Error('Invalid or duplicate archive supplement manifest.');
 for(const item of manifest){if(!item||Object.keys(item).sort().join(',')!=='field,result'||ARCHIVE_SUPPLEMENTS[item.field]!==item.result)throw Error('Unsupported archive supplement reference.');if(Object.hasOwn(bundle.workspace,item.field)||Object.hasOwn(bundle.archive.sections.document,item.field))throw Error('Archive supplement is duplicated inside the document.');const ref=bundle.archive.sections.results[item.result],entry=bundle.archive.snapshotPool?.find(entry=>entry.id===ref?.snapshotId);if(!ref||Object.keys(ref).join(',')!=='snapshotId'||entry?.field!==item.field)throw Error('Archive supplement is missing or has the wrong kind.');if(item.field!=='structureEvidenceFetch'&&!Array.isArray(entry.value))throw Error('Archive scientific snapshot collection must be an array.');}
}
export function archiveSupplement(bundle,field){
 if(!Object.hasOwn(ARCHIVE_SUPPLEMENTS,field))throw Error('Unsupported archive supplement name.');
 if(isLargeProjectArchive(bundle)){validateArchiveSupplements(bundle);if(!bundle.archive.supplements.some(item=>item.field===field))return undefined;const ref=bundle.archive.sections.results[ARCHIVE_SUPPLEMENTS[field]];return bundle.archive.snapshotPool.find(item=>item.id===ref.snapshotId).value;}
 const archive=bundle?.archive||bundle;
 if([ARCHIVE_SCHEMA,LEGACY_POOLED_ARCHIVE_SCHEMA].includes(archive?.schema))return archiveSupplement({format:'biolens-project',version:archive.schema===ARCHIVE_SCHEMA?5:4,workspace:archive.sections.document,archive},field);
 if(bundle?.workspace&&Object.hasOwn(bundle.workspace,field))return bundle.workspace[field];
 if(bundle&&Object.hasOwn(bundle,field))return bundle[field];
 const results=archive?.sections?.results;if(['alphafoldJobs','proteinSearchJobs'].includes(field))return results?.providerJobs?.[field];
 return results?.[ARCHIVE_SUPPLEMENTS[field]];
}
