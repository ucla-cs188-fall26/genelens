import {vcfSourceText,verifyVcfSourceDataset} from './vcf-source-dataset.js';
import {parseVcfImport} from './vcf-import.js';
import {CATALOG_ARCHIVE_SCHEMA,createArchiveCatalogResolver,isArchiveVcfReference} from './archive-catalog.js';

function sourceTracks(value,nodeLimit){
 const tracks=[];let nodes=0;
 // Catalog references are meaningful only in these literal archive containers.
 const list=(items,resolve)=>{for(const track of items||[])if(track?.vcfDataset!=null&&isArchiveVcfReference(track.vcfDataset))tracks.push({...track,vcfDataset:resolve(track.vcfDataset)});};
 const state=(item,resolve)=>list(item?.tracks,resolve);
 const work=(item,resolve)=>{state(item?.state,resolve);state(item?.initial,resolve);};
 const sections=(item,resolve)=>{work(item?.document,resolve);list(item?.evidence?.storedTracks,resolve);state(item?.evidence?.displayedSnapshot,resolve);state(item?.applicability?.displayedContext?.state,resolve);};
 function catalog(archive,root){
  const resolve=createArchiveCatalogResolver(archive);work(root?.workspace,resolve);sections(archive.sections,resolve);
  for(const entry of archive.ancestorPool||[])sections(entry.body?.sections,resolve);
 }
 function visit(item,depth,inCatalog=false){
  if(!item||typeof item!=='object')return;
  if(++nodes>nodeLimit||depth>48)throw Error('Compact-source archive exceeds its object budget.');
  if(!inCatalog&&item.archive?.schema===CATALOG_ARCHIVE_SCHEMA){catalog(item.archive,item);inCatalog=true;}
  else if(!inCatalog&&item.schema===CATALOG_ARCHIVE_SCHEMA){catalog(item,null);inCatalog=true;}
  if(Object.hasOwn(item,'vcfDataset')&&item.vcfDataset!=null&&!isArchiveVcfReference(item.vcfDataset))tracks.push(item);
  for(const child of Array.isArray(item)?item:Object.values(item))visit(child,depth+1,inCatalog);
 }
 visit(value,0);
 return tracks;
}

export function validateCompactVcfStructure(value,{nodeLimit=1_000_000}={}){
 const tracks=sourceTracks(value,nodeLimit);
 for(const track of tracks){
  vcfSourceText(track.vcfDataset);
  if(track.assembly!==track.vcfDataset.options.assembly||track.sourceVersion!==track.vcfDataset.sourceSha256)throw Error('Compact VCF track/source identity disagrees.');
 }
 return tracks;
}

/** Local parsing only; never fetch reference data or execute scientific jobs. */
export async function verifyCompactVcfSources(value,options){
 const tracks=validateCompactVcfStructure(value,options),checked=new Set();
 for(const track of tracks){
  const dataset=track.vcfDataset,identity=JSON.stringify(dataset);
  if(checked.has(identity))continue;
  const text=await verifyVcfSourceDataset(dataset);
  const parsed=parseVcfImport(text,dataset.options);
  const records=parsed.recordCount??parsed.records.length,variants=parsed.variantCount??parsed.variants.length;
  const contigs=[...new Set(parsed.vcfDataset?.contigs??parsed.variants.map(item=>item.chrom))];
  if(records!==dataset.recordCount||variants!==dataset.variantCount||JSON.stringify(parsed.samples)!==JSON.stringify(dataset.samples)||JSON.stringify(contigs)!==JSON.stringify(dataset.contigs))throw Error('Compact VCF source records or contigs disagree with stored metadata.');
  checked.add(identity);
 }
 return true;
}
