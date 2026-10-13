import {verifyVcfSourceDataset} from './vcf-source-dataset.js';
import {parseVcfImport} from './vcf-import.js';
import {prepareClassifierInput,packClassifierInput} from './ancestry-classifier-input.js';
import {prepareAncestryInput} from './ancestry-input.js';
import {collectImportedVariants,prepareVariantRequest} from './variant-consequences.js';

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
 return {...track,features:result.records,status:'ready',sourceRecordCount:track.vcfDataset.recordCount,materializedRange:range};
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
