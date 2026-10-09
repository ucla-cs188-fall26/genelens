import { inputHash } from './analysis-run.js';

/** Persist only bounded provenance, never an entire DNA snapshot per hit. */
export function normalizeAnnotationProvenance(value) {
  if(value==null)return undefined;
  if(typeof value!=='object'||Array.isArray(value))throw new Error('Annotation provenance must be an object.');
  const result={};
  for(const key of ['engine','collection','version','motifId','type','strand','thresholdPolicy'])if(value[key]!=null){
    if(typeof value[key]!=='string'||value[key].length>200)throw new Error('Annotation provenance text is limited to 200 characters per field.');
    result[key]=value[key];
  }
  if(value.score!=null){if(!Number.isFinite(value.score))throw new Error('Annotation provenance score must be finite.');result.score=value.score;}
  if(value.background!=null){
    const background=Object.fromEntries(['A','C','G','T'].map(base=>[base,value.background[base]]));
    if(!Object.values(background).every(number=>Number.isFinite(number)&&number>0&&number<1)||Math.abs(Object.values(background).reduce((a,b)=>a+b,0)-1)>1e-6)throw new Error('Annotation background probabilities must be positive and sum to 1.');
    result.background=background;
  }
  if(value.source!=null){
    if(typeof value.source!=='object'||Array.isArray(value.source))throw new Error('Invalid annotation source provenance.');
    const source={};
    for(const key of ['genome','chrom','revision','domain'])if(value.source[key]!=null){
      if(typeof value.source[key]!=='string'||value.source[key].length>200)throw new Error('Invalid annotation source identity.');
      source[key]=value.source[key];
    }
    for(const key of ['start','sequenceLength'])if(value.source[key]!=null){
      if(!Number.isSafeInteger(value.source[key])||value.source[key]<0||value.source[key]>5e9)throw new Error('Invalid annotation source coordinate or length.');
      source[key]=value.source[key];
    }
    if(value.source.sequenceHash!=null){
      if(typeof value.source.sequenceHash!=='string'||!/^[a-f0-9]{64}$/.test(value.source.sequenceHash))throw new Error('Annotation sequence hash must be SHA-256 hex.');
      source.sequenceHash=value.source.sequenceHash;source.hashEncoding='SHA-256 of JSON string, UTF-8';
    }
    result.source=source;
  }
  if(JSON.stringify(result).length>2400)throw new Error('Annotation provenance exceeds the 2,400-character limit.');
  return result;
}

export async function createAnnotationProvenance(value) {
  const source=value.source||{};
  if(typeof source.sequence!=='string'||source.sequence.length>100000)throw new Error('Annotation source sequence must be a bounded snapshot.');
  return normalizeAnnotationProvenance({...value,source:{...source,sequenceLength:source.sequence.length,sequenceHash:await inputHash(source.sequence)}});
}
