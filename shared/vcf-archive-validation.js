import {vcfSourceText,verifyVcfSourceDataset} from './vcf-source-dataset.js';
import {parseVcfImport} from './vcf-import.js';

function sourceTracks(value){
 const tracks=[],pending=[[value,0]];let nodes=0;
 while(pending.length){
  const [item,depth]=pending.pop();
  if(++nodes>1_000_000||depth>48)throw Error('Compact-source archive exceeds its object budget.');
  if(!item||typeof item!=='object')continue;
  if(Object.hasOwn(item,'vcfDataset')&&item.vcfDataset!=null)tracks.push(item);
  for(const child of Object.values(item))if(child&&typeof child==='object')pending.push([child,depth+1]);
 }
 return tracks;
}

export function validateCompactVcfStructure(value){
 const tracks=sourceTracks(value);
 for(const track of tracks){
  vcfSourceText(track.vcfDataset);
  if(track.assembly!==track.vcfDataset.options.assembly||track.sourceVersion!==track.vcfDataset.sourceSha256)throw Error('Compact VCF track/source identity disagrees.');
 }
 return tracks;
}

/** Local parsing only; never fetch reference data or execute scientific jobs. */
export async function verifyCompactVcfSources(value){
 const tracks=validateCompactVcfStructure(value),checked=new Set();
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
