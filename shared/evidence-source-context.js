/** Eligibility to project source evidence through this working reference map. */
export function workingEvidenceSource(track,record,state,revision){
 const reference=revision?.reference;
 if(!record||typeof record!=='object'||Array.isArray(record)||!reference||reference.assembly!==state.genome||reference.contig!==state.chrom)return false;
 const sources=[track,track?.scope,track?.sourceScope,record,record?.scope,record?.sourceScope,record?.anchor,record?.details?.transcriptModel];
 // Preserve eager field-read order and all eligibility checks, without a
 // temporary two-element array for every source/flatMap callback.
 const assemblies=[];for(const source of sources)assemblies.push(source?.genome,source?.assembly);
 const contigs=[];for(const source of sources)contigs.push(source?.chrom,source?.contig);
 assemblies.push(record?.details?.genome);contigs.push(record?.details?.chrom);
 if(record.details?.variantRecords!==undefined){
  if(!Array.isArray(record.details.variantRecords)||record.details.variantRecords.some(variant=>!variant||typeof variant.genome!=='string'||typeof variant.chrom!=='string'))return false;
  for(const variant of record.details.variantRecords){assemblies.push(variant.genome);contigs.push(variant.chrom);}
 }
 if(assemblies.some(value=>value!==undefined&&value!==reference.assembly)||contigs.some(value=>value!==undefined&&value!==reference.contig))return false;
 if(sources.some(source=>source?.coordinatePolicy==='unresolved'))return false;
 const domains=[];
 for(const source of sources){
  const domain=source?.domain,coordinateDomain=source?.coordinateDomain;
  if(domain!==undefined)domains.push(domain);
  if(coordinateDomain!==undefined)domains.push(coordinateDomain);
 }
 return domains.every(value=>value==='reference'||value==='project'||value==='project-source');
}
