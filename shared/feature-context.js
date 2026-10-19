// Ordinary source records are not saved annotations. Preserve their supplied
// locus, and use the displayed locus only when no identity was supplied.
export function resolveFeatureContext(feature,current){
 if(!feature)return {status:'unavailable',reason:'No feature is selected.'};
 const reference=feature.anchor?.domain==='reference'?feature.anchor:null;
 const declared=(keys,fallback)=>{const key=keys.find(key=>Object.hasOwn(feature,key));return key?feature[key]:fallback;};
 const genome=reference?reference.assembly:declared(['genome','assembly'],current?.genome);
 const chrom=reference?reference.contig:declared(['chrom','contig'],current?.chrom);
 const start=reference?reference.start:feature.start,end=reference?reference.end:feature.end;
 if(![genome,chrom].every(value=>typeof value==='string'&&value.length>0))return {status:'unavailable',reason:'This feature has no usable reference identity.'};
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>5e9)return {status:'unavailable',reason:'This feature has no usable genomic interval.'};
 const domain=feature.domain??feature.anchor?.domain??(genome==='custom'||['Selection','Base pair'].includes(feature.kind)?'project':'reference');
 if(!['project','reference'].includes(domain))return {status:'unavailable',reason:'This feature has no supported coordinate mapping. Inspect its original source rather than opening an inferred interval.'};
 const external=domain==='reference'&&genome!=='custom';
 // Project/source names come from supported custom loads and may contain FASTA
 // separators or exceed browser-navigation identifiers. Only genuine reference
 // navigation uses that policy; local opening separately verifies the actual
 // working document's identity and bounds.
 if(external&&![genome,chrom].every(value=>/^[\w.-]{1,80}$/.test(value)))return {status:'unavailable',reason:'This feature has no usable reference identity.'};
 return {status:'available',genome,chrom,start,end,domain,external,
  ucscURL:external?(feature.url||`https://genome.ucsc.edu/cgi-bin/hgTracks?db=${encodeURIComponent(genome)}&position=${encodeURIComponent(chrom)}:${start+1}-${end}`):null};
}
