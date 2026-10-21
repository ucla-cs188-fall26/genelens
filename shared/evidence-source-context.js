/** Eligibility to project source evidence through this working reference map. */
export function workingEvidenceSource(track,record,state,revision){
 const reference=revision?.reference;
 if(!record||typeof record!=='object'||Array.isArray(record)||!reference||reference.assembly!==state.genome||reference.contig!==state.chrom)return false;
 const sources=[track,track?.scope,track?.sourceScope,record,record?.scope,record?.sourceScope,record?.anchor,record?.details?.transcriptModel];
 // Collect eagerly before comparing: reference getters must not run between
 // source reads. One buffer retains the original assembly/contig read order.
 const values=[],sourceValues=sources.length*2;
 for(const source of sources)values.push(source?.genome,source?.assembly);
 for(const source of sources)values.push(source?.chrom,source?.contig);
 const detailsIndex=sourceValues*2;
 values.push(record?.details?.genome);values.push(record?.details?.chrom);
 if(record.details?.variantRecords!==undefined){
  if(!Array.isArray(record.details.variantRecords)||record.details.variantRecords.some(variant=>!variant||typeof variant.genome!=='string'||typeof variant.chrom!=='string'))return false;
  for(const variant of record.details.variantRecords){values.push(variant.genome);values.push(variant.chrom);}
 }
 for(let index=0;index<sourceValues;index++)if(values[index]!==undefined&&values[index]!==reference.assembly)return false;
 if(values[detailsIndex]!==undefined&&values[detailsIndex]!==reference.assembly)return false;
 for(let index=detailsIndex+2;index<values.length;index+=2)if(values[index]!==undefined&&values[index]!==reference.assembly)return false;
 for(let index=sourceValues;index<detailsIndex;index++)if(values[index]!==undefined&&values[index]!==reference.contig)return false;
 if(values[detailsIndex+1]!==undefined&&values[detailsIndex+1]!==reference.contig)return false;
 for(let index=detailsIndex+3;index<values.length;index+=2)if(values[index]!==undefined&&values[index]!==reference.contig)return false;
 if(sources.some(source=>source?.coordinatePolicy==='unresolved'))return false;
 let invalidDomain=false;
 for(const source of sources){
  const domain=source?.domain,coordinateDomain=source?.coordinateDomain;
  if(domain!==undefined&&domain!=='reference'&&domain!=='project'&&domain!=='project-source')invalidDomain=true;
  if(coordinateDomain!==undefined&&coordinateDomain!=='reference'&&coordinateDomain!=='project'&&coordinateDomain!=='project-source')invalidDomain=true;
 }
 return !invalidDomain;
}
