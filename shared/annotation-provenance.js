import { inputHash } from './analysis-run.js';

/** Persist only bounded provenance, never an entire DNA snapshot per hit. */
export function normalizeAnnotationProvenance(value) {
  if(value==null)return undefined;
  if(typeof value!=='object'||Array.isArray(value))throw new Error('Annotation provenance must be an object.');
  const result={};
  for(const key of ['engine','collection','version','motifId','type','strand','thresholdPolicy','profileVersion','profileSource','scope'])if(value[key]!=null){
    if(typeof value[key]!=='string'||value[key].length>200)throw new Error('Annotation provenance text is limited to 200 characters per field.');
    result[key]=value[key];
  }
  if(value.score!=null){if(!Number.isFinite(value.score))throw new Error('Annotation provenance score must be finite.');result.score=value.score;}
  for(const key of ['pValue','adjustedPValue'])if(value[key]!=null){if(!Number.isFinite(value[key])||value[key]<0||value[key]>1)throw new Error('Annotation motif probabilities must be finite in [0,1].');result[key]=value[key];}
  if(value.strandScores!=null){
    if(!Array.isArray(value.strandScores)||value.strandScores.length>2||new Set(value.strandScores.map(item=>item?.strand)).size!==value.strandScores.length)throw new Error('Annotation strand scores require at most two distinct strands.');
    result.strandScores=value.strandScores.map(item=>{
      if(!item||!['+','-'].includes(item.strand))throw new Error('Invalid annotation score strand.');
      const entry={strand:item.strand};
      if(item.score!=null){if(!Number.isFinite(item.score))throw new Error('Annotation strand score must be finite.');entry.score=item.score;}
      for(const key of ['pValue','adjustedPValue'])if(item[key]!=null){if(!Number.isFinite(item[key])||item[key]<0||item[key]>1)throw new Error('Invalid annotation strand probability.');entry[key]=item[key];}
      return entry;
    });
  }
  if(value.significance!=null){if(typeof value.significance!=='string'||value.significance.length>600)throw new Error('Annotation significance description exceeds its bound.');result.significance=value.significance;}
  if(value.statisticalScope!=null){
    const scope=value.statisticalScope;
    if(!scope||typeof scope!=='object'||Array.isArray(scope)||!Number.isSafeInteger(scope.profileTests)||scope.profileTests<0||scope.profileTests>2_000_000||typeof scope.outputCapAffectsStatistics!=='boolean')throw new Error('Invalid annotation statistical scope.');
    result.statisticalScope={profileTests:scope.profileTests,outputCapAffectsStatistics:scope.outputCapAffectsStatistics};
    for(const key of ['correction','distribution','qValues'])if(scope[key]!=null){if(typeof scope[key]!=='string'||scope[key].length>200)throw new Error('Annotation statistical scope text exceeds its bound.');result.statisticalScope[key]=scope[key];}
  }
  if(value.background!=null){
    const background=Object.fromEntries(['A','C','G','T'].map(base=>[base,value.background[base]]));
    if(!Object.values(background).every(number=>Number.isFinite(number)&&number>0&&number<1)||Math.abs(Object.values(background).reduce((a,b)=>a+b,0)-1)>1e-6)throw new Error('Annotation background probabilities must be positive and sum to 1.');
    result.background=background;
  }
  if(value.source!=null){
    if(typeof value.source!=='object'||Array.isArray(value.source))throw new Error('Invalid annotation source provenance.');
    const source={};
    for(const key of ['genome','chrom','revision','domain','sourceVersion'])if(value.source[key]!=null){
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
