import {verifyVcfSourceDataset} from './vcf-source-dataset.js';
import {parseVcfImport} from './vcf-import.js';
import {prepareClassifierInput,packClassifierInput} from './ancestry-classifier-input.js';
import {prepareAncestryInput} from './ancestry-input.js';
import {collectImportedVariants,prepareVariantRequest} from './variant-consequences.js';
import {COMPACT_QUERY_SCHEMA} from './compact-query-presentation.js';

/** Consequences require whole-chromosome phase membership, not display clipping. */
export async function prepareCompactVariantRequest({tracks,overlays={},state,sample}){
 const records=[...collectImportedVariants(tracks.filter(track=>!track.vcfDataset),overlays).records];
 for(const track of tracks){
  if(!track.vcfDataset||track.enabled===false||track.visible===false||overlays[track.id]===false||overlays[track.kind]===false)continue;
  const text=await verifyVcfSourceDataset(track.vcfDataset);
  // Worker-only full source preserves the original scope counts as well as all
  // chromosome phase members. Only the bounded prepared request reaches UI.
  const parsed=parseVcfImport(text,{...track.vcfDataset.options,vcfStorage:'expanded',vcfVariantsOnly:true});
  records.push(...parsed.variants.map(record=>({...record,sourceTrack:track.id})));
 }
 return prepareVariantRequest(state,records,sample);
}

export async function materializeVcfRegion(track,range){
 const text=await verifyVcfSourceDataset(track.vcfDataset);
 if(track.assembly!==range.genome)return {...track,features:[],status:'unavailable',error:'Compact source assembly differs; no liftover.'};
 const result=parseVcfImport(text,{...track.vcfDataset.options,vcfStorage:'expanded',vcfRange:range});
 const localQuery={schema:COMPACT_QUERY_SCHEMA,sourceSha256:track.vcfDataset.sourceSha256,sourceVersion:track.vcfDataset.sourceVersion,parserVersion:track.vcfDataset.parserVersion,domain:range.genome==='custom'?'project-source':'reference',genome:range.genome,chrom:range.chrom,start:range.start,end:range.end,returnedRecords:result.records.length,partial:result.partial===true||result.completeness?.complete===false,truncated:result.truncated===true,warnings:result.warnings||[]};
 return {...track,features:result.records,status:'ready',sourceRecordCount:track.vcfDataset.recordCount,materializedRange:range,localQuery};
}

export async function prepareImportedGenotypeAnalysis({tracks,overlays={},metadata,panel,sample}){
 const records=[...collectImportedVariants(tracks.filter(track=>!track.vcfDataset),overlays).records];
 for(const track of tracks){
  if(!track.vcfDataset||track.enabled===false||track.visible===false||overlays[track.id]===false||overlays[track.kind]===false||!track.vcfDataset.samples.includes(sample))continue;
  const text=await verifyVcfSourceDataset(track.vcfDataset);
  const result=parseVcfImport(text,{...track.vcfDataset.options,vcfStorage:'expanded',vcfVariantsOnly:true});
  records.push(...result.variants.filter(record=>record.genotype.sample===sample).map(record=>({...record,sourceTrack:track.id})));
 }
 if(metadata){
  const prepared=prepareClassifierInput(records,metadata,sample);
  return {...prepared,input:null,excluded:prepared.excluded.slice(0,10),excludedCount:prepared.excluded.length,compactInput:prepared.input?await packClassifierInput(prepared.input,metadata):null};
 }
 const prepared=prepareAncestryInput(records,panel,sample);
 return {...prepared,excluded:prepared.excluded.slice(0,100),excludedCount:prepared.excluded.length};
}
