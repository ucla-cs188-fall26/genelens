/** Eligibility to project source evidence through this working reference map. */
export function workingEvidenceSource(track,record,state,revision){
 const reference=revision?.reference;
 if(!record||typeof record!=='object'||Array.isArray(record)||!reference||reference.assembly!==state.genome||reference.contig!==state.chrom)return false;
 const sources=[track,track?.scope,track?.sourceScope,record,record?.scope,record?.sourceScope,record?.anchor,record?.details?.transcriptModel];
 const assemblies=sources.flatMap(source=>[source?.genome,source?.assembly]);
 const contigs=sources.flatMap(source=>[source?.chrom,source?.contig]);
 assemblies.push(record?.details?.genome);contigs.push(record?.details?.chrom);
 if(record.details?.variantRecords!==undefined){
  if(!Array.isArray(record.details.variantRecords)||record.details.variantRecords.some(variant=>!variant||typeof variant.genome!=='string'||typeof variant.chrom!=='string'))return false;
  for(const variant of record.details.variantRecords){assemblies.push(variant.genome);contigs.push(variant.chrom);}
 }
 if(assemblies.some(value=>value!==undefined&&value!==reference.assembly)||contigs.some(value=>value!==undefined&&value!==reference.contig))return false;
 if(sources.some(source=>source?.coordinatePolicy==='unresolved'))return false;
 const domains=sources.flatMap(source=>[source?.domain,source?.coordinateDomain]).filter(value=>value!==undefined);
 return domains.every(value=>['reference','project','project-source'].includes(value));
}
