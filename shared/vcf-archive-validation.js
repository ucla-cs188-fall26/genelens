import {vcfSourceText,verifyVcfSourceDataset} from './vcf-source-dataset.js';
import {parseVcfImport} from './vcf-import.js';

function sourceTracks(value,nodeLimit){
 const tracks=[];let nodes=0;
 function visit(item,depth){
  if(!item||typeof item!=='object')return;
  if(++nodes>nodeLimit||depth>48)throw Error('Compact-source archive exceeds its object budget.');
  if(Object.hasOwn(item,'vcfDataset')&&item.vcfDataset!=null)tracks.push(item);
  for(const child of Array.isArray(item)?item:Object.values(item))visit(child,depth+1);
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
